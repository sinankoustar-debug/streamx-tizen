# StreamX – Samsung Tizen IPTV Player

A lightweight, dependency-free Samsung Smart TV web app for M3U/M3U Plus playlists and Xtream Codes-compatible APIs.

## Features
- M3U and M3U Plus parsing, Live TV categories, search, VOD and series catalogue
- Xtream Codes-compatible API support
- TV-first 1080p interface with large remote-control focus targets
- Playlist URL can be stored on the TV or supplied privately at build time
- No EPG

## Private playlist URL included in a local build

To have StreamX start with your playlist immediately after installation:

1. In the project folder, copy `playlist-config.example.js` to `playlist-config.js`.
2. Open `playlist-config.js` and set `playlistUrl` to your full M3U URL.
3. Build the signed WGT package normally in the Samsung Tizen TV extension.
4. Install that WGT on your TV.

The app reads the local configuration before startup and uses it only if no playlist URL has already been saved in the TV app's local storage. The URL is not committed to Git: `playlist-config.js` is listed in `.gitignore`. Do not remove that ignore rule or force-add the file.

**Security:** the local file stays out of the Git repository, but the URL is included in the generated WGT package. Anyone who can obtain and inspect that package may be able to recover the URL and its credentials. Use a provider URL/account that you are comfortable embedding in a private installation package, and do not publish or share the WGT.

## Build and validation

Open the project in VS Code with the Samsung Tizen TV extension and run **Tizen TV: Build Signed Package**. The project targets Samsung Tizen 4.0. GitHub Actions validates JavaScript syntax and project structure; a signed build and real-TV playback test still require the Samsung Tizen SDK, signing certificate, and physical TV.

## Known limitations
- Provider servers must allow browser requests (CORS). Some providers block this.
- Playback depends on codecs and stream formats supported by the TV's Tizen version.
- No EPG, favorites, parental controls, multi-profile management, or catch-up playback.

Use only playlists and streams you are authorized to access. Avoid sharing provider credentials in chat or public repositories.
