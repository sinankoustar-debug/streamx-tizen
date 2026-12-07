// Copy this file to playlist-config.js and enter your own playlist URL.
// playlist-config.js is excluded from Git so provider credentials stay out of the repository.
window.STREAMX_CONFIG = {
  playlistUrl: ""
};

// Seed local storage before app.js starts, but do not overwrite a URL already saved on the TV.
if (window.STREAMX_CONFIG.playlistUrl && !localStorage.getItem("streamx_playlist_url")) {
  localStorage.setItem("streamx_playlist_url", window.STREAMX_CONFIG.playlistUrl);
}
