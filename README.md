# StreamX – Samsung Tizen IPTV Player

A lightweight, dependency-free Samsung Smart TV web app for M3U/M3U Plus playlists.

## Current prototype features
- M3U and M3U Plus EXTINF parsing, including tvg-logo, tvg-id, and group-title
- Live TV list with category filters and search
- Basic Movies and Series tabs (classification currently uses group-title keywords)
- HTML5 video playback using the stream URL
- Playlist URL stored locally in the TV browser/app storage
- TV remote navigation through native focusable buttons

## Run / package
1. Open this repository in Tizen Studio.
2. Create/import a Tizen Web Application using config.xml, index.html, styles.css, and app.js.
3. Build a Tizen package (.wgt) and test on a Samsung TV or Tizen emulator.
4. Sign the package with a Samsung certificate before installing on a physical TV.

## Known limitations in this prototype
- The playlist server must permit cross-origin requests (CORS) for browser-side playlist loading. Some IPTV providers block this.
- Stream playback depends on the codecs and streaming formats supported by the TV's Tizen browser. HLS playback varies by model/firmware.
- Movies/series are currently identified by group-title naming conventions; there is no dedicated Xtream Codes API support yet.
- No EPG, favorites, multi-playlist management, or resume history yet.

This is an early prototype, not yet validated on a physical Samsung TV. Use only playlists and streams you are authorized to access.
