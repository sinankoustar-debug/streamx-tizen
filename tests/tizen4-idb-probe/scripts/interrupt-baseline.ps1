#Requires -Version 5.1
<#
.SYNOPSIS
Collect synthetic Baseline transaction evidence; never certify a hard process crash.
.DESCRIPTION
RunId may be omitted: it is adopted only from the verified, explicitly selected page,
then pinned together with its boot ID. An explicitly supplied RunId must match exactly.
DiagnosticOnly checks device/forward/page identity but does not enable Console, bind
the collector, or request app termination. It still reports NICHT NACHGEWIESEN (exit 2).
DiagnosticCommands additionally checks Console.enable, pinned identity reads, nonce
binding and fresh OPEN events, one command at a time. It NEVER requests termination.
It changes only the in-memory collector nonce; no app storage is read or written.
Both diagnostic switches are independently enforced at the termination boundary.
Identity diagnostics contain only seven synthetic identity fields, their CLR types,
expected values and per-condition error codes. Unrecognized strings are redacted.
Neither helper elapsed time nor an open WebSocket proves an open IDB transaction.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._:-]*$')]
    [string]$Device,
    [Parameter(Mandatory = $true)]
    [uri]$InspectorWebSocketUri,
    # Omit RunId to adopt it only from the verified, explicitly selected Baseline page.
    [ValidateScript({ [string]::IsNullOrEmpty($_) -or $_ -cmatch '^R-baseline-[a-z0-9-]{1,100}$' })]
    [string]$RunId,
    [ValidateSet('Sx4bA1dP01.ProbeBaseline')]
    [string]$ApplicationId = 'Sx4bA1dP01.ProbeBaseline',
    [switch]$DiagnosticOnly,
    [switch]$DiagnosticCommands,
    [string]$SdbPath = (Join-Path $env:USERPROFILE 'Tizen\SDK\server\sdktools\data\tools\sdb.exe'),
    [string]$LogPath = (Join-Path ([IO.Path]::GetTempPath()) ('idb-probe-interrupt-' + [guid]::NewGuid().ToString('N') + '.jsonl'))
)

# Only manually execute after separate authorization for a device experiment.
# No installation, app discovery, launch, privilege changes or guessed shell commands.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$probeWatch = [Diagnostics.Stopwatch]::StartNew()
$probeSocket = $null
$probeWriter = $null
$probeNonce = [guid]::NewGuid().ToString('N')
$probeBoot = ''
$probeLastSequence = 0L
$probeTerminal = $false
$probeDisconnected = $false
$probeRequested = $false
$probeResult = 'NICHT NACHGEWIESEN'
$probeReason = 'PROCESS_DEATH_NOT_ESTABLISHED'
$probeCanTerminate = $false
$probeCommands = @{}
$probeReceiveState = $null

function Get-ProbeMember($Object, [string]$Name) {
    if ($null -eq $Object) { return $null }
    if ($Object -is [Collections.IDictionary]) {
        foreach ($key in $Object.Keys) { if ([string]$key -ceq $Name) { return ,$Object[$key] } }
    } else {
        foreach ($property in $Object.PSObject.Properties) { if ($property.Name -ceq $Name) { return ,$property.Value } }
    }
    return $null
}
function Has-ProbeMember($Object, [string]$Name) {
    if ($null -eq $Object) { return $false }
    if ($Object -is [Collections.IDictionary]) {
        foreach ($key in $Object.Keys) { if ([string]$key -ceq $Name) { return $true } }
    } else {
        foreach ($property in $Object.PSObject.Properties) { if ($property.Name -ceq $Name) { return $true } }
    }
    return $false
}
function Test-ProbeObject($Value) {
    return ($null -ne $Value -and ($Value -is [pscustomobject] -or $Value -is [Collections.IDictionary]) -and $Value -isnot [array])
}
function Test-ProbeInteger($Value) {
    if ($null -eq $Value -or $Value.GetType().FullName -notin @('System.Byte','System.SByte','System.Int16','System.UInt16','System.Int32','System.UInt32','System.Int64','System.UInt64','System.Single','System.Double','System.Decimal')) { return $false }
    $number = [double]$Value
    return (-not [double]::IsNaN($number) -and -not [double]::IsInfinity($number) -and [Math]::Floor($number) -eq $number)
}
function Get-ProbeSafeValue([string]$Name, $Value) {
    if ($null -eq $Value) { return '<null>' }
    if ($Value -is [string]) {
        $allowed = switch ($Name) {
            'appId' { '^(unknown|Sx4bA1dP01(?:\.[A-Za-z0-9_-]{1,48})?)$' }
            'database' { '^tizen4-idb-probe-[a-z0-9-]{1,64}$' }
            'variant' { '^(baseline|unlimitedstorage|unknown)$' }
            default { '^R-baseline-[a-z0-9-]{1,100}$' }
        }
        if ($Value -cmatch $allowed) { return $Value }
        return '<redacted-invalid-string>'
    }
    if (Test-ProbeInteger $Value) { return [string]$Value }
    return '<invalid-type-or-number>'
}

function Get-ProbeReplyValue($Reply, [int]$ExpectedId, [string]$ExpectedType = 'object') {
    if ($Reply -is [array]) { throw 'CDP_REPLY_MULTIPLE_OBJECTS' }
    if (-not (Test-ProbeObject $Reply)) { throw 'CDP_REPLY_NOT_OBJECT' }
    $id = Get-ProbeMember $Reply 'id'
    if (-not (Test-ProbeInteger $id) -or $id -ne $ExpectedId) { throw 'CDP_REPLY_ID_INVALID' }
    if (Has-ProbeMember $Reply 'error') { throw 'CDP_METHOD_UNAVAILABLE' }
    $result = Get-ProbeMember $Reply 'result'
    if (-not (Test-ProbeObject $result)) { throw 'CDP_RESULT_MISSING' }
    # Chromium generations may report wasThrown or exceptionDetails. Do not log either payload.
    if (Has-ProbeMember $result 'wasThrown') {
        $wasThrown = Get-ProbeMember $result 'wasThrown'
        if ($wasThrown -isnot [bool]) { throw 'CDP_WAS_THROWN_TYPE_INVALID' }
        if ($wasThrown) { throw 'CDP_EVALUATION_THROWN' }
    }
    if ($null -ne (Get-ProbeMember $result 'exceptionDetails')) { throw 'CDP_EVALUATION_THROWN' }
    $remote = Get-ProbeMember $result 'result'
    if (-not (Test-ProbeObject $remote)) { throw 'CDP_REMOTE_OBJECT_MISSING' }
    $type = Get-ProbeMember $remote 'type'
    if ($type -isnot [string] -or $type -cnotin @('object','boolean','undefined','string','number','function','symbol')) { throw 'CDP_REMOTE_TYPE_INVALID' }
    if ($type -ceq 'undefined') { throw 'CDP_VALUE_UNDEFINED' }
    if ((Get-ProbeMember $remote 'subtype') -ceq 'null') { throw 'CDP_VALUE_NULL' }
    if ($type -cne $ExpectedType) { throw 'CDP_REMOTE_TYPE_MISMATCH' }
    if (-not (Has-ProbeMember $remote 'value')) { throw 'CDP_VALUE_NOT_SERIALIZED' }
    return ,(Get-ProbeMember $remote 'value')
}

function Test-ProbeIdentity($Identity, [string]$ExpectedRun, [string]$ExpectedBoot, [string]$Phase = 'initial') {
    if (-not (Test-ProbeObject $Identity)) { throw 'PROBE_IDENTITY_NOT_OBJECT' }
    $errors = New-Object 'Collections.Generic.List[string]'
    foreach ($field in @('appId','database','variant','run','boot','remainingMs','requestCount')) {
        $value = Get-ProbeMember $Identity $field
        $prefix = switch ($field) { 'appId' {'APP_ID'} 'database' {'DATABASE'} 'variant' {'VARIANT'} 'run' {'RUN_ID'} 'boot' {'BOOT_ID'} 'remainingMs' {'REMAINING_MS'} 'requestCount' {'REQUEST_COUNT'} }
        $expected = switch ($field) { 'appId' {'Sx4bA1dP01.ProbeBaseline'} 'database' {'tizen4-idb-probe-baseline-v1'} 'variant' {'baseline'} 'run' {if ($ExpectedRun) {$ExpectedRun} else {'valid current R-baseline ID'}} 'boot' {if ($ExpectedBoot) {$ExpectedBoot} else {'valid R-baseline boot ID'}} 'remainingMs' {'integer >=10000 ms'} 'requestCount' {'integer in 0..990000'} }
        $code = $null
        if (-not (Has-ProbeMember $Identity $field)) { $code = 'PROBE_' + $prefix + '_MISSING' }
        elseif ($field -in @('remainingMs','requestCount')) {
            if (-not (Test-ProbeInteger $value)) { $code = 'PROBE_' + $prefix + '_TYPE_INVALID' }
            elseif ($field -eq 'remainingMs' -and $value -lt 10000) { $code = 'PROBE_REMAINING_MS_TOO_LOW' }
            elseif ($field -eq 'requestCount' -and $value -lt 0) { $code = 'PROBE_REQUEST_COUNT_NEGATIVE' }
            elseif ($field -eq 'requestCount' -and $value -gt 990000) { $code = 'PROBE_REQUEST_COUNT_TOO_HIGH' }
        } elseif ($value -isnot [string]) { $code = 'PROBE_' + $prefix + '_TYPE_INVALID' }
        elseif ($field -in @('run','boot') -and $value -cnotmatch '^R-baseline-[a-z0-9-]{1,100}$') { $code = 'PROBE_' + $prefix + '_FORMAT_INVALID' }
        elseif (($field -in @('appId','database','variant') -and $value -cne $expected) -or
                ($field -eq 'run' -and $ExpectedRun -and $value -cne $ExpectedRun) -or
                ($field -eq 'boot' -and $ExpectedBoot -and $value -cne $ExpectedBoot)) { $code = 'PROBE_' + $prefix + '_MISMATCH' }
        $typeName = if ($null -eq $value) {'null'} else {$value.GetType().FullName}
        $safeExpected = if ($field -eq 'run' -and $ExpectedRun) {Get-ProbeSafeValue 'run' $ExpectedRun} elseif ($field -eq 'boot' -and $ExpectedBoot) {Get-ProbeSafeValue 'boot' $ExpectedBoot} else {$expected}
        $details = @{ phase=$Phase; field=$field; expected=$safeExpected; actual=(Get-ProbeSafeValue $field $value); actualType=$typeName; failure=$code }
        Write-ProbeEvent 'IDENTITY_CHECK' $details
        Write-Information -MessageData ($details | ConvertTo-Json -Compress) -InformationAction Continue
        if ($code) { [void]$errors.Add($code) }
    }
    if ($errors.Count) { throw $errors[0] }
    return ,$Identity
}

function Assert-ProbeTerminationAllowed {
    if ($DiagnosticOnly -or $DiagnosticCommands) { throw 'DIAGNOSTIC_TERMINATION_FORBIDDEN' }
    if ($ApplicationId -cne 'Sx4bA1dP01.ProbeBaseline') { throw 'EXACT_BASELINE_APP_REQUIRED' }
    if (-not $script:probeCanTerminate) { throw 'TERMINATION_EVIDENCE_REQUIRED' }
}

function Write-ProbeEvent([string]$Kind, [hashtable]$Fields) {
    $item = @{ utc = [DateTime]::UtcNow.ToString('o'); elapsedMs = $probeWatch.ElapsedMilliseconds; kind = $Kind; appId = $ApplicationId; run = $RunId }
    foreach ($key in $Fields.Keys) { $item[$key] = $Fields[$key] }
    [void]$probeWriter.WriteLine(($item | ConvertTo-Json -Compress -Depth 6))
    [void]$probeWriter.Flush()
}

function Invoke-ProbeSdb([string[]]$Arguments, [string]$Label) {
    if ($Label -eq 'was_kill-baseline' -or $Arguments -contains 'was_kill') { Assert-ProbeTerminationAllowed }
    Write-ProbeEvent 'SDB_START' @{ command = $Label }
    $start = New-Object Diagnostics.ProcessStartInfo
    $start.FileName = $SdbPath
    # All arguments are fixed tokens or parameter-validated identifiers (no shell).
    $start.Arguments = $Arguments -join ' '
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $process = New-Object Diagnostics.Process
    $process.StartInfo = $start
    try {
        if (-not $process.Start()) { throw 'SDB_START_FAILED' }
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        if (-not $process.WaitForExit(5000)) {
            $process.Kill() # Kill only this stuck host CLI process, never the TV or its SDB server.
            Write-ProbeEvent 'SDB_TIMEOUT' @{ command = $Label }
            throw 'SDB_TIMEOUT'
        }
        $output = $stdout.GetAwaiter().GetResult()
        $errorOutput = $stderr.GetAwaiter().GetResult()
        Write-ProbeEvent 'SDB_END' @{ command = $Label; exitCode = $process.ExitCode; stdoutChars = $output.Length; stderrChars = $errorOutput.Length }
        if ($process.ExitCode -ne 0) { throw 'SDB_NONZERO_EXIT' }
        return $output
    } finally { $process.Dispose() }
}

function Write-ProbeCdpEvent([string]$Kind, [hashtable]$Fields) {
    Write-ProbeEvent $Kind $Fields
    # Information stream, never the success pipeline used to return CDP objects.
    $visible = @{ kind = $Kind; elapsedMs = $probeWatch.ElapsedMilliseconds }
    foreach ($key in $Fields.Keys) { $visible[$key] = $Fields[$key] }
    Write-Information -MessageData ($visible | ConvertTo-Json -Compress) -InformationAction Continue
}

function Send-ProbeCdp([int]$Id, [string]$Method, [hashtable]$Parameters) {
    if ($Id -lt 1 -or $Id -gt 5 -or $probeCommands.ContainsKey($Id)) { throw 'CDP_SEND_ID_INVALID_OR_REUSED' }
    if ($Method -cnotin @('Runtime.evaluate','Console.enable')) { throw 'CDP_SEND_METHOD_NOT_ALLOWED' }
    $message = @{ id = $Id; method = $Method; params = $Parameters } | ConvertTo-Json -Compress -Depth 6
    $bytes = [Text.Encoding]::UTF8.GetBytes($message)
    $segment = New-Object 'System.ArraySegment[byte]' -ArgumentList @(,$bytes)
    $cancel = New-Object Threading.CancellationTokenSource
    $probeCommands[$Id] = @{ method = $Method; sentAt = $probeWatch.ElapsedMilliseconds; state = 'sending'; timedOut = $false }
    Write-ProbeCdpEvent 'CDP_SEND' @{ method = $Method; messageId = $Id; phase = 'start'; commandElapsedMs = 0 }
    try {
        $cancel.CancelAfter(3000)
        [void]$probeSocket.SendAsync($segment, [Net.WebSockets.WebSocketMessageType]::Text, $true, $cancel.Token).GetAwaiter().GetResult()
        $probeCommands[$Id].state = 'sent'
    } catch {
        $probeCommands[$Id].state = 'send-failed'
        Write-ProbeCdpEvent 'CDP_SEND_FAILED' @{ method = $Method; messageId = $Id; commandElapsedMs = ($probeWatch.ElapsedMilliseconds - $probeCommands[$Id].sentAt) }
        throw 'CDP_SEND_FAILED'
    } finally { $cancel.Dispose() }
}

function Receive-ProbeCdp([int]$TimeoutMs) {
    if ($null -eq $script:probeReceiveState) {
        $buffer = New-Object byte[] 8192
        $script:probeReceiveState = @{ segment = (New-Object 'System.ArraySegment[byte]' -ArgumentList @(,$buffer));
            stream = (New-Object IO.MemoryStream); task = $null }
    }
    $state = $script:probeReceiveState
    $deadline = $probeWatch.ElapsedMilliseconds + $TimeoutMs
    while ($true) {
        $remaining = $deadline - $probeWatch.ElapsedMilliseconds
        if ($remaining -le 0) { throw 'CDP_RECEIVE_TIMEOUT' }
        if ($null -eq $state.task) {
            $state.task = $probeSocket.ReceiveAsync($state.segment, [Threading.CancellationToken]::None)
        }
        # A timed wait does not cancel ReceiveAsync (cancellation can abort ClientWebSocket).
        # Keep exactly one pending receive and partial frame data for the next command.
        if (-not $state.task.IsCompleted -and -not $state.task.Wait([int][Math]::Min([int]::MaxValue, $remaining))) { throw 'CDP_RECEIVE_TIMEOUT' }
        try { $part = $state.task.GetAwaiter().GetResult() } finally { $state.task = $null }
        if ($part.MessageType -eq [Net.WebSockets.WebSocketMessageType]::Close) { return $null }
        if ($part.MessageType -ne [Net.WebSockets.WebSocketMessageType]::Text) { throw 'UNEXPECTED_CDP_FRAME' }
        [void]$state.stream.Write($state.segment.Array, $state.segment.Offset, $part.Count)
        if ($state.stream.Length -gt 65536) { throw 'CDP_MESSAGE_LIMIT' }
        if ($part.EndOfMessage) {
            $text = [Text.Encoding]::UTF8.GetString($state.stream.GetBuffer(), 0, [int]$state.stream.Length)
            [void]$state.stream.SetLength(0)
            return ,($text | ConvertFrom-Json)
        }
    }
}

function Close-ProbeCdpReceiver {
    if ($null -ne $script:probeReceiveState) {
        [void]$script:probeReceiveState.stream.Dispose()
        $script:probeReceiveState = $null
    }
}

function Read-ProbeTrace($Message) {
    if (-not $Message -or -not $Message.PSObject.Properties['method'] -or $Message.method -ne 'Console.messageAdded') { return $null }
    $paramsObject = Get-ProbeMember $Message 'params'
    $consoleMessage = Get-ProbeMember $paramsObject 'message'
    $text = Get-ProbeMember $consoleMessage 'text'
    if ($text -isnot [string] -or -not $text.StartsWith(('IDBPROBE|' + $probeBoot + '|' + $RunId + '|'), [StringComparison]::Ordinal) -or
        -not $text.EndsWith(('|' + $probeNonce), [StringComparison]::Ordinal)) { return $null }
    $pattern = '^IDBPROBE\|(R-baseline-[a-z0-9-]+)\|(R-baseline-[a-z0-9-]+)\|([0-9]+)\|(START|BOUND|OPEN|COMMIT|ABORT|ERROR|UNLOAD|PASS|INVALID)\|([0-9]+)\|([0-9]+)\|([a-f0-9]{32}|unbound)$'
    if ($text -notmatch $pattern) { return $null }
    $parts = $text.Split('|')
    if ($parts[1] -ne $probeBoot -or $parts[2] -ne $RunId -or $parts[7] -ne $probeNonce) { return $null }
    $serial = [long]$parts[3]
    if ($serial -le $script:probeLastSequence) { throw 'TRACE_ORDER_INVALID' }
    $script:probeLastSequence = $serial
    $phase = $parts[4]
    Write-ProbeEvent 'TX_EVENT_RECEIVED' @{ boot = $parts[1]; sequence = $serial; phase = $phase; deviceEpochMs = [long]$parts[5]; requests = [long]$parts[6]; collector = $parts[7] }
    if ($phase -in @('COMMIT', 'ABORT', 'ERROR', 'UNLOAD', 'INVALID', 'PASS')) { $script:probeTerminal = $true }
    return @{ phase = $phase; count = [long]$parts[6] }
}

function Wait-ProbeReply([int]$Id) {
    if (-not $probeCommands.ContainsKey($Id) -or $probeCommands[$Id].state -cne 'sent') { throw 'CDP_WAIT_WITHOUT_SEND' }
    $command = $probeCommands[$Id]
    $deadline = $command.sentAt + 5000
    $counts = @{ events = 0; consoleEvents = 0; otherEvents = 0; probeEvents = 0; otherReplies = 0; eventProcessingMs = 0L }
    while ($probeWatch.ElapsedMilliseconds -lt $deadline) {
        try { $message = Receive-ProbeCdp ([int][Math]::Max(1, $deadline - $probeWatch.ElapsedMilliseconds)) }
        catch {
            if ($_.Exception.Message -ceq 'CDP_RECEIVE_TIMEOUT') {
                Write-ProbeReplyTimeout $Id $counts 'receive-wait'
            }
            Write-ProbeCdpEvent 'CDP_RECEIVE_FAILED' @{ method = $command.method; messageId = $Id; commandElapsedMs = ($probeWatch.ElapsedMilliseconds - $command.sentAt) }
            throw
        }
        $receivedAt = $probeWatch.ElapsedMilliseconds
        if (-not $message) { throw 'CDP_CLOSED' }
        if ($message -is [array]) { throw 'CDP_REPLY_MULTIPLE_OBJECTS' }
        if (-not (Test-ProbeObject $message)) { throw 'CDP_REPLY_NOT_OBJECT' }
        if (Has-ProbeMember $message 'id') {
            $replyId = Get-ProbeMember $message 'id'
            if (-not (Test-ProbeInteger $replyId) -or $replyId -lt 1 -or $replyId -gt [int]::MaxValue) { throw 'CDP_REPLY_ID_INVALID' }
            $replyId = [int]$replyId
            $known = $probeCommands.ContainsKey($replyId)
            $replyMethod = if ($known) { $probeCommands[$replyId].method } else { 'unknown-command' }
            $replyElapsed = if ($known) { $receivedAt - $probeCommands[$replyId].sentAt } else { -1 }
            $late = $known -and ($probeCommands[$replyId].timedOut -or $replyElapsed -ge 5000)
            $hasError = Has-ProbeMember $message 'error'
            $errorCode = Get-ProbeMember (Get-ProbeMember $message 'error') 'code'
            if (-not (Test-ProbeInteger $errorCode)) { $errorCode = $null }
            $details = @{ method = $replyMethod; messageId = $replyId; waitingForId = $Id; commandElapsedMs = $replyElapsed;
                late = $late; protocolError = $hasError; protocolErrorCode = $errorCode }
            foreach ($key in $counts.Keys) { $details[$key] = $counts[$key] }
            Write-ProbeCdpEvent 'CDP_REPLY' $details
            if ($replyId -ne $Id) { $counts.otherReplies++; continue }
            if ($late) { Write-ProbeReplyTimeout $Id $counts 'late-reply' }
            $command.state = 'replied'
            if ($hasError) {
                if ($errorCode -eq -32601) { throw 'CDP_METHOD_UNAVAILABLE' }
                throw 'CDP_COMMAND_ERROR'
            }
            # An empty object is a valid Console.enable acknowledgement. Never test result truthiness.
            if (-not (Test-ProbeObject (Get-ProbeMember $message 'result'))) { throw 'CDP_RESULT_MISSING' }
            return ,$message
        }
        $processingStart = $probeWatch.ElapsedMilliseconds
        $counts.events++
        $method = Get-ProbeMember $message 'method'
        if ($method -is [string] -and $method.StartsWith('Console.', [StringComparison]::Ordinal)) { $counts.consoleEvents++ }
        else { $counts.otherEvents++ }
        $trace = Read-ProbeTrace $message
        if ($trace) { $counts.probeEvents++ }
        $counts.eventProcessingMs += $probeWatch.ElapsedMilliseconds - $processingStart
        if ($probeTerminal) { throw 'TRANSACTION_ALREADY_TERMINAL' }
    }
    Write-ProbeReplyTimeout $Id $counts 'event-or-processing-deadline'
}

function Write-ProbeReplyTimeout([int]$Id, [hashtable]$Counts, [string]$Source) {
    $command = $probeCommands[$Id]
    $command.timedOut = $true
    $command.state = 'timed-out'
    $details = @{ method = $command.method; messageId = $Id; commandElapsedMs = ($probeWatch.ElapsedMilliseconds - $command.sentAt);
        limitMs = 5000; source = $Source; receivePending = ($null -ne $probeReceiveState -and $null -ne $probeReceiveState.task) }
    foreach ($key in $Counts.Keys) { $details[$key] = $Counts[$key] }
    Write-ProbeCdpEvent 'CDP_TIMEOUT' $details
    throw 'CDP_REPLY_TIMEOUT'
}

function Wait-ProbeFreshOpen {
    $deadline = $probeWatch.ElapsedMilliseconds + 3000
    while ($probeWatch.ElapsedMilliseconds -lt $deadline) {
        try { $message = Receive-ProbeCdp ([int][Math]::Max(1, $deadline - $probeWatch.ElapsedMilliseconds)) }
        catch {
            if ($_.Exception.Message -ceq 'CDP_RECEIVE_TIMEOUT') { break }
            throw
        }
        if (-not $message) { throw 'CDP_CLOSED_BEFORE_KILL' }
        $event = Read-ProbeTrace $message
        if ($probeTerminal) { throw 'TRANSACTION_ALREADY_TERMINAL' }
        if ($probeWatch.ElapsedMilliseconds -ge $deadline) { break }
        if ($event -and $event.phase -eq 'OPEN' -and $event.count -gt 0) { return }
    }
    throw 'FRESH_OPEN_EVENT_MISSING'
}

function Invoke-ProbeCommandDiagnostics {
    $consoleConfirmed = $false
    try {
        Send-ProbeCdp 2 'Console.enable' @{}
        $null = Wait-ProbeReply 2
        $consoleConfirmed = $true
    } catch {
        $reason = if ($_.Exception.Message -cmatch '^CDP_[A-Z_]+$') { $_.Exception.Message } else { 'CDP_TRANSPORT_OR_RUNTIME_FAILURE' }
        Write-ProbeCdpEvent 'CDP_DIAGNOSTIC_FAILURE' @{ method = 'Console.enable'; messageId = 2; reason = $reason }
        # A timed wait leaves the single receive pending. Continue only on the same open socket.
        # No retries, timeout extension, clearing console history, or alternative evidence protocol.
        if ($probeTerminal) { throw 'TRANSACTION_ALREADY_TERMINAL' }
        if ($probeSocket.State -ne [Net.WebSockets.WebSocketState]::Open -or $reason -notin @('CDP_REPLY_TIMEOUT','CDP_METHOD_UNAVAILABLE','CDP_COMMAND_ERROR')) { throw }
    }
    Send-ProbeCdp 4 'Runtime.evaluate' @{ expression = 'window.IDBProbeEvidence && window.IDBProbeEvidence.identity()'; returnByValue = $true }
    $reply = Wait-ProbeReply 4
    $null = Test-ProbeIdentity (Get-ProbeReplyValue $reply 4) $RunId $probeBoot 'diagnostic-before-bind'
    if ($probeTerminal) { throw 'TRANSACTION_ALREADY_TERMINAL' }
    Send-ProbeCdp 3 'Runtime.evaluate' @{ expression = ('window.IDBProbeEvidence.bind("' + $probeNonce + '")'); returnByValue = $true }
    $reply = Wait-ProbeReply 3
    $bound = Get-ProbeReplyValue $reply 3 'boolean'
    if ($bound -isnot [bool] -or -not $bound) { throw 'LIVE_BIND_FAILED' }
    Send-ProbeCdp 5 'Runtime.evaluate' @{ expression = 'window.IDBProbeEvidence && window.IDBProbeEvidence.identity()'; returnByValue = $true }
    $reply = Wait-ProbeReply 5
    $null = Test-ProbeIdentity (Get-ProbeReplyValue $reply 5) $RunId $probeBoot 'diagnostic-after-bind'
    if ($probeTerminal) { throw 'TRANSACTION_ALREADY_TERMINAL' }
    if ($consoleConfirmed) { Wait-ProbeFreshOpen }
    $script:probeReason = if ($consoleConfirmed) { 'DIAGNOSTIC_COMMANDS_COMPLETE_NO_TERMINATION' } else { 'DIAGNOSTIC_COMMANDS_INCOMPLETE_NO_TERMINATION' }
    Write-ProbeCdpEvent 'CDP_DIAGNOSTIC_END' @{ terminationAllowed = $false; collectorBound = $true; consoleAcknowledged = $consoleConfirmed; freshOpenChecked = $consoleConfirmed }
}

function Invoke-ProbeEvidenceSession {
    # Identify only the explicitly supplied page. No page/app enumeration or private reads.
    Send-ProbeCdp 1 'Runtime.evaluate' @{ expression = 'window.IDBProbeEvidence && window.IDBProbeEvidence.identity()'; returnByValue = $true }
    $reply = Wait-ProbeReply 1
    $identity = Test-ProbeIdentity (Get-ProbeReplyValue $reply 1) $RunId '' 'initial'
    if (-not $RunId) {
        $script:RunId = $identity.run
        Write-ProbeEvent 'RUN_ID_ADOPTED' @{ source = 'verified-explicit-page'; run = $RunId }
    }
    $script:probeBoot = $identity.boot
    Write-ProbeEvent 'PAGE_VERIFIED' @{ boot = $probeBoot; remainingMs = $identity.remainingMs; requests = $identity.requestCount }
    if ($DiagnosticCommands) {
        Invoke-ProbeCommandDiagnostics
        return
    }
    if ($DiagnosticOnly) {
        $script:probeReason = 'DIAGNOSTIC_ONLY_NO_TERMINATION'
        Write-ProbeEvent 'DIAGNOSTIC_ONLY' @{ terminationAllowed = $false; collectorBound = $false }
        return
    }
    Send-ProbeCdp 2 'Console.enable' @{}
    $null = Wait-ProbeReply 2
    Send-ProbeCdp 3 'Runtime.evaluate' @{ expression = ('window.IDBProbeEvidence.bind("' + $probeNonce + '")'); returnByValue = $true }
    $reply = Wait-ProbeReply 3
    $bound = Get-ProbeReplyValue $reply 3 'boolean'
    if ($bound -isnot [bool] -or -not $bound) { throw 'LIVE_BIND_FAILED' }
    # Recheck the same run and boot after binding. Never silently adopt a later run.
    Send-ProbeCdp 4 'Runtime.evaluate' @{ expression = 'window.IDBProbeEvidence && window.IDBProbeEvidence.identity()'; returnByValue = $true }
    $reply = Wait-ProbeReply 4
    $null = Test-ProbeIdentity (Get-ProbeReplyValue $reply 4) $RunId $probeBoot 'after-bind'
    if ($probeTerminal) { throw 'TRANSACTION_ALREADY_TERMINAL' }
    Wait-ProbeFreshOpen
    $script:probeCanTerminate = $true
    Assert-ProbeTerminationAllowed
    Write-ProbeEvent 'TERMINATION_REQUEST' @{ semantics = 'was_kill; SIGKILL not established' }
    $script:probeRequested = $true
    $null = Invoke-ProbeSdb -Arguments @('-s', $Device, 'shell', '0', 'was_kill', $ApplicationId) -Label 'was_kill-baseline'
    $deadline = $probeWatch.ElapsedMilliseconds + 3000
    while ($probeWatch.ElapsedMilliseconds -lt $deadline) {
        $message = Receive-ProbeCdp ([int][Math]::Max(1, $deadline - $probeWatch.ElapsedMilliseconds))
        if (-not $message) { $script:probeDisconnected = $true; break }
        $null = Read-ProbeTrace $message
    }
}

try {
    if ($ApplicationId -cne 'Sx4bA1dP01.ProbeBaseline') { throw 'EXACT_BASELINE_APP_REQUIRED' }
    if (-not $InspectorWebSocketUri.IsLoopback -or $InspectorWebSocketUri.Scheme -ne 'ws' -or
        $InspectorWebSocketUri.AbsolutePath -notlike '/devtools/page/*' -or $InspectorWebSocketUri.UserInfo -or $InspectorWebSocketUri.Query) { throw 'EXPLICIT_LOOPBACK_PAGE_ENDPOINT_REQUIRED' }
    if (-not (Test-Path -LiteralPath $SdbPath -PathType Leaf)) { throw 'SDB_PATH_NOT_FOUND' }
    $SdbPath = (Resolve-Path -LiteralPath $SdbPath).Path
    if ([IO.Path]::GetFileName($SdbPath) -ine 'sdb.exe') { throw 'SDB_EXE_REQUIRED' }
    $logAbsolute = [IO.Path]::GetFullPath($LogPath)
    # CreateNew refuses to overwrite an existing report or other file.
    $logStream = New-Object IO.FileStream($logAbsolute, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    $probeWriter = New-Object IO.StreamWriter($logStream, (New-Object Text.UTF8Encoding($false)))
    Write-ProbeEvent 'SESSION_START' @{ collector = $probeNonce; status = $probeResult; diagnosticOnly = [bool]($DiagnosticOnly -or $DiagnosticCommands); diagnosticCommands = [bool]$DiagnosticCommands; runSource = $(if ($RunId) {'explicit'} else {'verified-page-pending'}) }
    $deviceList = Invoke-ProbeSdb -Arguments @('devices') -Label 'devices'
    $matchesDevice = @($deviceList -split '\r?\n' | Where-Object { $_ -match ('^\s*' + [regex]::Escape($Device) + '\s+device(?:\s|$)') })
    if ($matchesDevice.Count -ne 1) { throw 'EXACT_DEVICE_NOT_ONLINE' }
    Write-ProbeEvent 'DEVICE_VERIFIED' @{ exactMatch = $true }
    $forwards = Invoke-ProbeSdb -Arguments @('-s', $Device, 'forward', '--list') -Label 'forward-list'
    $forwardPattern = '^\s*' + [regex]::Escape($Device) + '\s+tcp:' + [string]$InspectorWebSocketUri.Port + '\s+tcp:[0-9]+\s*$'
    $matchingForward = @($forwards -split '\r?\n' | Where-Object { $_ -match $forwardPattern })
    if ($matchingForward.Count -ne 1) { throw 'EXACT_DEBUG_FORWARD_NOT_VERIFIED' }
    Write-ProbeEvent 'DEBUG_FORWARD_VERIFIED' @{ exactMatch = $true; localPort = $InspectorWebSocketUri.Port }

    $probeSocket = New-Object Net.WebSockets.ClientWebSocket
    $connectCancel = New-Object Threading.CancellationTokenSource
    try {
        $connectCancel.CancelAfter(5000)
        [void]$probeSocket.ConnectAsync($InspectorWebSocketUri, $connectCancel.Token).GetAwaiter().GetResult()
    } finally { $connectCancel.Dispose() }
    Invoke-ProbeEvidenceSession
} catch {
    # Do not log raw exceptions, socket URLs, page output, credentials or arbitrary SDB output.
    $probeReason = if ($_.Exception.Message -cmatch '^[A-Z_]+$') { $_.Exception.Message } else { 'TRANSPORT_OR_RUNTIME_FAILURE' }
    if ($probeWriter) { Write-ProbeEvent 'INCOMPLETE' @{ reason = $probeReason; exceptionType = $_.Exception.GetType().Name } }
} finally {
    if ($probeWriter) {
        $socketState = if ($probeSocket) { [string]$probeSocket.State } else { 'not-connected' }
        Write-ProbeEvent 'SESSION_END' @{ status = $probeResult; terminationRequested = $probeRequested; transportCloseFrameObserved = $probeDisconnected; socketState = $socketState; terminalEventObserved = $probeTerminal; processDeath = 'unknown'; recovery = 'separate read-only test required' }
        $probeWriter.Dispose()
    }
    if ($probeSocket) { $probeSocket.Dispose() }
    Close-ProbeCdpReceiver
}
Write-Output ('NICHT NACHGEWIESEN: Prozesscrash. Grund=' + $probeReason + '; Beendigungsanforderung=' + $probeRequested + '; Close-Frame beobachtet=' + $probeDisconnected + '; Protokoll=' + $LogPath)
# A successful was_kill response or CDP disconnect is never upgraded to process-crash PASS.
exit 2
