"""Verify that the shared build ships the streetscape and accessible controls."""

import os
from pathlib import Path

import pytest

SITE = Path(__file__).resolve().parents[2] / "docs/_site"


@pytest.mark.skipif(
    os.environ.get("CHECK_BUILT_SITE") != "1",
    reason="Requires the production build from run_checks.sh",
)
def test_streetscape_is_shared_and_progressively_enhanced():
    for route in [
        "index.html",
        "about/index.html",
        "writing/index.html",
        "archives/index.html",
    ]:
        text = (SITE / route).read_text()
        assert 'aria-label="Crow streetscape"' in text
        assert 'class="crow-stage" aria-hidden="true"' in text
        assert 'class="crow-controls" hidden' in text
        assert 'data-crow-sound aria-pressed="false"' in text
        assert 'data-crow-pause aria-pressed="false"' in text
        assert 'data-crow-hide aria-expanded="true"' in text
        assert "/assets/crows.css" in text
        assert 'type="module" src="/assets/js/crows.mjs"' in text
    for asset in [
        "crows.css",
        "js/crows.mjs",
        "js/crow-colony.mjs",
        "js/crow-audio.mjs",
    ]:
        assert (SITE / "assets" / asset).is_file()
