# StreamX – Samsung Tizen IPTV Player

A lightweight, dependency-free Samsung Smart TV web app for M3U/M3U Plus playlists and Xtream Codes-compatible APIs.

## Prototype features
- M3U and M3U Plus parsing (`tvg-logo`, `tvg-id`, `group-title`)
- Live TV list with category filters and search
- Xtream Codes login using `player_api.php`
- Live streams, VOD movies, series catalogue, and series episode lookup
- HTML5 video playback using provider stream URLs
- M3U playlist URL saved in the TV app's local storage and automatically loaded at startup; Xtream credentials are kept in memory only and are not saved
- TV-first 1080p interface with large remote-control focus targets and a dedicated navigation sidebar
- Samsung TV remote key registration and focusable controls

## Build from iPhone with GitHub Codespaces

A browser-based Codespaces configuration is included. Open the repository, select **Code → Codespaces → Create codespace on main**, then follow [docs/CODESPACES.md](docs/CODESPACES.md). The container provides Ubuntu, Node.js, and Java. The Tizen SDK CLI and Samsung TV Extension must be installed separately from Samsung's official sources, and a Samsung signing profile is required for a signed `.wgt`.

Build helper: `bash scripts/build-wgt.sh`.

## Validation\n\nRun `node --check app.js` and `python scripts/validate-project.py` for dependency-free static checks. GitHub Actions runs both checks on pushes and pull requests. A signed Tizen build and real-TV playback test still require the Samsung Tizen SDK, signing certificate, and physical TV.\n\n## Run / package
1. Open this repository in Tizen Studio.
2. Import/create a Tizen Web Application using `config.xml`, `index.html`, `styles.css`, and `app.js`.
3. Build a Tizen package (`.wgt`) and test on a Samsung TV or Tizen emulator.
4. Sign the package with a Samsung certificate before installing on a physical TV.

## Known limitations
- Provider servers must allow browser requests (CORS). Some providers block this; API support alone cannot bypass it.
- Playback depends on the codecs and stream formats supported by the TV's Tizen version.
- No EPG, favorites, parental controls, multi-profile management, or catch-up playback yet.
- This is an early prototype and has not yet been validated on a physical Samsung TV.

Use only playlists and streams you are authorized to access. Avoid sharing your provider credentials in chat or public repositories.
