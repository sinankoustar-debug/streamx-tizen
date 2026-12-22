#!/usr/bin/env python3
"""Extract inline scripts from the ES5 validator's HTML input."""
from html.parser import HTMLParser
import json
import sys


class InlineScripts(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.current = None
        self.external = False
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            if self.current is not None:
                raise ValueError("Nested script")
            self.current = []
            self.external = any(name == "src" for name, value in attrs)

    def handle_startendtag(self, tag, attrs):
        if tag == "script":
            raise ValueError("Self-closing script")

    def handle_data(self, data):
        if self.current is not None:
            self.current.append(data)

    def handle_endtag(self, tag):
        if tag == "script":
            if self.current is None:
                raise ValueError("Unexpected script end")
            if not self.external:
                self.scripts.append("".join(self.current))
            self.current = None


def main():
    parser = InlineScripts()
    parser.feed(sys.stdin.read())
    if parser.rawdata or parser.current is not None:
        raise ValueError("Incomplete HTML")
    parser.close()
    json.dump(parser.scripts, sys.stdout)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit(1)
