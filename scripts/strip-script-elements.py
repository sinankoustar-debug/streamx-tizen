#!/usr/bin/env python3
"""Remove script elements from a synthetic HTML fixture."""
from html.parser import HTMLParser
import sys


class ScriptElementParser(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=False)
        self.source = source
        self.line_offsets = [0]
        self.line_offsets.extend(index + 1 for index, character in enumerate(source) if character == "\n")
        self.ranges = []
        self.script_start = None

    def source_offset(self):
        line, column = self.getpos()
        return self.line_offsets[line - 1] + column

    def handle_starttag(self, tag, attrs):
        if tag.lower() == "script":
            self.script_start = self.source_offset()

    def handle_endtag(self, tag):
        if tag.lower() == "script":
            if self.script_start is None:
                raise ValueError("Unexpected script end tag")
            end = self.source.find(">", self.source_offset())
            if end == -1:
                raise ValueError("Unterminated script end tag")
            self.ranges.append((self.script_start, end + 1))
            self.script_start = None

    def handle_startendtag(self, tag, attrs):
        if tag.lower() == "script":
            start = self.source_offset()
            self.ranges.append((start, start + len(self.get_starttag_text())))


def main():
    source = sys.stdin.read()
    parser = ScriptElementParser(source)
    parser.feed(source)
    parser.close()
    if parser.script_start is not None:
        raise ValueError("Unterminated script element")
    output = []
    cursor = 0
    for start, end in parser.ranges:
        output.append(source[cursor:start])
        cursor = end
    output.append(source[cursor:])
    sys.stdout.write("".join(output))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit(1)
