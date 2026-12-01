# Build StreamX with GitHub Codespaces

This repository includes a browser-based development container so StreamX can be worked on from an iPhone, iPad, or computer.

## Open the Codespace

1. Open https://github.com/sinankoustar-debug/streamx-tizen
2. Tap **Code**.
3. Select **Codespaces**.
4. Choose **Create codespace on main**.
5. Wait for the browser editor and terminal to finish loading.

The container provides Ubuntu, Node.js 22, and Java 17. The Samsung Tizen SDK and Samsung TV Extension are separate vendor downloads and are not bundled in this repository.

## Install the Tizen tools

Follow the current official instructions:

- Tizen SDK CLI installer: https://docs.tizen.org/docs/sdk-tools/baseline-sdk/setup/install-sdk/
- Samsung TV Extension: https://developer.samsung.com/smarttv/develop/tools/tv-extension/download.html
- Samsung TV CLI packaging instructions: https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/command-line-interface.html

The SDK must include the Web CLI and the Samsung TV extension appropriate for the target TV. Use the vendor package manager/CLI and accept the licenses yourself.

After installation, ensure the Tizen CLI is on PATH. Run:

```bash
bash scripts/check-tizen-env.sh
```

## Build and sign

Create a Samsung certificate profile using the official Samsung Certificate Extension. Do not commit certificate files, private keys, passwords, or provider credentials to this repository.

Set the active profile name in the Codespace terminal:

```bash
export TIZEN_CERT_PROFILE="YOUR_PROFILE_NAME"
bash scripts/build-wgt.sh
```

The script runs `tizen build-web` and then packages a signed `.wgt`. If no profile is configured, it performs the web build and stops before signing.

## Important limits

- Codespaces is a cloud development machine; it does not automatically connect to your home TV.
- To install directly on the TV, the TV must have Developer Mode enabled and the cloud machine must be able to reach the TV over the network. A Codespace normally cannot reach devices on your private home LAN.
- A signed package is still subject to Samsung's device, certificate, and installation requirements.
- This setup has not yet been tested with a real Samsung TV or a completed Samsung signing profile.
