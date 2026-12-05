"""Check the soundtrack article's embed, assets, examples, and discovery routes."""

import ast
import json
import os
import re
from html.parser import HTMLParser
from pathlib import Path

import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
SITE = DOCS / "_site"
POST = DOCS / "_posts/2026-12-05-pale-blue-dot-the-ship-is-the-band.md"
ROUTE = "/2026/12/05/pale-blue-dot-the-ship-is-the-band/"


class Media(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.frames = []
        self.images = []
        self.links = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "iframe":
            self.frames.append(attrs)
        elif tag == "img":
            self.images.append(attrs)
        elif tag == "a":
            self.links.append(attrs.get("href", ""))


def test_soundtrack_excerpts_are_valid_and_explain_repair_selection():
    text = POST.read_text()
    excerpt = json.loads(re.search(r"```json\n(.*?)```", text, re.DOTALL)[1])
    assert excerpt["rooms"] == ["pod-cabin"]
    parts = excerpt["parts"]
    assert parts[-1].get("when") is None
    for flags, expected in [
        (set(), "ship-band-recycler-broken"),
        ({"system.recycler.online"}, "ship-band-recycler-live"),
    ]:
        selected = next(
            p for p in parts if set(p.get("when", {}).get("allOf", [])) <= flags
        )
        assert selected["file"] == expected
    code = re.search(r"```python\n(.*?)```", text, re.DOTALL)[1]
    ast.parse(code)
    assert "surrounding setup omitted" in text
    assert "B-side entries omitted" in text


@pytest.mark.skipif(
    os.environ.get("CHECK_BUILT_SITE") != "1",
    reason="Requires the production build from run_checks.sh",
)
def test_soundtrack_post_renders_accessible_embed_images_and_routes():
    text = (SITE / ROUTE.lstrip("/") / "index.html").read_text()
    media = Media(text)
    assert len(media.frames) == 1
    frame = media.frames[0]
    assert frame["src"] == "https://www.youtube-nocookie.com/embed/tD9c6QTcrk8"
    assert frame["title"]
    assert frame["loading"] == "lazy"
    assert "allowfullscreen" in frame
    assert "https://youtu.be/tD9c6QTcrk8" in media.links
    assert "/2011/09/13/submediant-the-voice-of-robots/" in media.links
    assert "https://rl337.org/submediant/" in media.links
    assert "https://rl337.org/pyiv/" in media.links
    assert "https://x.com/rl337" in media.links
    assert "mailto:rlee@tokyo3.com" in media.links
    assert "rendered game asset, not a gameplay capture" in " ".join(text.split())
    images = [
        image
        for image in media.images
        if "/assets/images/blog/pale-blue-dot/" in image.get("src", "")
    ]
    assert len(images) == 2
    for image in images:
        assert len(image["alt"]) > 40
        with Image.open(SITE / image["src"].lstrip("/")) as asset:
            assert asset.format == "WEBP"
            assert asset.size == (int(image["width"]), int(image["height"]))
            asset.verify()
    for index in [
        "writing/index.html",
        "archives/index.html",
        "feed.xml",
        "sitemap.xml",
    ]:
        assert ROUTE in (SITE / index).read_text()
    css = (SITE / "assets/main.css").read_text()
    assert "aspect-ratio:16/9" in re.sub(r"\s+", "", css)
