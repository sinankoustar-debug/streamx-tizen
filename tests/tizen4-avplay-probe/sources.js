/* Public, empty default. Replace ONLY in a separately prepared probe directory.
   Private configuration contract: window.PLAYER_LAB_SOURCES = [
     { url: 'https://media.example.invalid/fictional.mp4', kind: 'vod' }
   ]; kind: live | vod. Optional adaptiveMissingResolution: true authorizes the
   explicit SET_MODE_4K experiment for that source, never enables it by itself.
   Do not add titles, credentials or real addresses to this tracked file. */
window.PLAYER_LAB_SOURCES = [];
