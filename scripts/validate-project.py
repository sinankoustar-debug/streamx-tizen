#!/usr/bin/env python3
"""Dependency-free structural checks for the StreamX Tizen web app."""
from html.parser import HTMLParser
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
errors = []

def require(condition, message):
    if not condition:
        errors.append(message)

class IdParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if values.get("id"):
            self.ids.add(values["id"])

try:
    manifest = ET.parse(ROOT / "config.xml").getroot()
    require(manifest.attrib.get("id") == "http://streamx.local/streamx", "config.xml: unexpected widget id")
    require(manifest.attrib.get("version") == "1.4.4", "config.xml: release version must be 1.4.4")
    ns = {"tizen": "http://tizen.org/ns/widgets"}
    app = manifest.find("tizen:application", ns)
    require(app is not None, "config.xml: missing tizen:application")
    if app is not None:
        require(app.attrib.get("id") == "StrmX2026A.StreamX", "config.xml: unexpected application id")
        require(app.attrib.get("package") == "StrmX2026A", "config.xml: unexpected package id")
        require(app.attrib.get("required_version") == "4.0", "config.xml: required_version must remain 4.0")
    icons = manifest.findall("{http://www.w3.org/ns/widgets}icon")
    require(len(icons) == 1 and icons[0].attrib.get("src") == "icon.png", "config.xml: exactly one <icon src=\"icon.png\"/> required")
    require((ROOT / "icon.png").is_file(), "icon.png: approved launcher icon missing")
except (ET.ParseError, OSError) as exc:
    errors.append(f"config.xml: {exc}")

try:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    parser = IdParser()
    parser.feed(html)
    required_ids = {
        "settings-btn", "settings", "close-settings", "playlist-url",
        "load-playlist", "load-xtream", "xtream-host", "xtream-user",
        "xtream-pass", "search", "category-list", "items", "video",
        "player-placeholder", "now-title", "now-group", "toast",
        "view-title", "item-count",
        "sync-status", "last-sync", "sync-cancel", "settings-cancel",
        "page-prev", "page-next", "groups-prev", "groups-next",
    }
    missing = sorted(required_ids - parser.ids)
    require(not missing, "index.html: missing required IDs: " + ", ".join(missing))
    require('href="styles.css"' in html, "index.html: stylesheet link missing")
    require('src="app.js"' in html, "index.html: app.js script link missing")
    require('src="playlist-config.js"' in html, "index.html: local playlist config script missing")
    require(not re.search(r'https?://[^\s"\']+/playlist/', html, re.I),
            "index.html: do not embed a credential-bearing playlist URL")
except OSError as exc:
    errors.append(f"index.html: {exc}")

try:
    css = (ROOT / "styles.css").read_text(encoding="utf-8")
    for selector in (".tv-layout", ".sidebar", ".library", ".player-panel", ".nav-btn:focus", ".item:focus"):
        require(selector in css, f"styles.css: missing TV layout selector {selector}")
except OSError as exc:
    errors.append(f"styles.css: {exc}")

try:
    ignore = (ROOT / ".gitignore").read_text(encoding="utf-8")
    require("playlist-config.js" in ignore, ".gitignore: private playlist-config.js must be ignored")
    config_example = (ROOT / "playlist-config.example.js").read_text(encoding="utf-8")
    require("streamx_playlist_url" in config_example, "playlist-config.example.js: startup storage seeding missing")
    require("playlistUrl" in config_example, "playlist-config.example.js: playlist URL setting missing")
except OSError as exc:
    errors.append(f"local playlist config: {exc}")

try:
    js = (ROOT / "app.js").read_text(encoding="utf-8")
    for token, description in (
        ("window.StreamXRepository.create", "canonical offline repository"),
        ("repository.getActive", "validated local startup"),
        ("singleCatalog:true", "single-catalog import"),
        ("repository.sync", "manual transactional synchronization"),
        ("window.StreamXCatalogBrowser.load", "bounded repository views"),
        ("function play(entry)", "stream playback"),
        ("openSettings();", "startup error recovery"),
    ):
        require(token in js, f"app.js: missing {description}")
    require("loadPlaylist(true)" not in js, "app.js: legacy automatic startup download remains")
    require("repository.claimBootstrap" not in js, "app.js: automatic bootstrap remains")
    require("StreamXCatalog.createBuilder" not in js, "app.js: full M3U catalog materialization remains")
    require("Synchronisieren" in html, "index.html: explicit synchronization action missing")
    require(not re.search(r"""https?://[^\s"'<>]+/playlist/|playlist/[A-Za-z0-9]{10,}""", js, re.I),
            "app.js: credential-bearing playlist URL or identifier must not be committed")
except OSError as exc:
    errors.append(f"app.js: {exc}")

try:
    scripts = ["js/startup-trace.js","$WEBAPIS/webapis/webapis.js","playlist-config.js","js/performance-metrics.js","js/m3u-parser.js","js/catalog.js","js/idb-store.js","js/maintenance-source.js","js/maintenance-controller.js","js/catalog-repository.js","js/list-data.js","js/series-browser.js","js/virtual-list.js","js/catalog-browser.js","js/logo-loader.js","js/remote-controller.js","js/player-avplay.js","js/resume-store.js","js/playback-session.js","js/vod-controls.js","js/playback-ui.js","app.js"]
    positions = [html.find('src="' + name + '"') for name in scripts]
    require(all(p >= 0 for p in positions) and positions == sorted(positions),
            "index.html: config/parser/catalog/app script order invalid")
    for name in (name for name in scripts if name.startswith("js/")):
        require((ROOT / name).is_file(), "missing production module: " + name)
    for name in ("js/idb-store.js", "js/maintenance-controller.js", "js/catalog-repository.js"):
        require((ROOT / name).is_file(), "missing standalone repository module: " + name)
    require("function parseM3U" not in js, "app.js: duplicate legacy parser remains")
except (NameError, OSError):
    errors.append("module wiring: required source unavailable")

if errors:
    print("StreamX validation FAILED:")
    for error in errors:
        print(" - " + error)
    sys.exit(1)

print("StreamX validation PASSED")
print(" - Tizen 4.0 Samsung manifest")
print(" - Required HTML hooks and asset references")
print(" - TV-first layout and remote focus selectors")
print(" - Offline startup and explicit single-catalog synchronization")
print(" - Parser/catalog/repository/view modules in dependency order")
print(" - No known private playlist URL embedded in app source")
