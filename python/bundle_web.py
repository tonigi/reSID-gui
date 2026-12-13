"""Build one self-contained Pages document from the development assets."""
from base64 import b64encode
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def asset(name):
    data = (WEB / name).read_bytes()
    if not data:
        raise ValueError(f"Empty asset: {name}")
    return data


def replace(text, marker, value):
    if text.count(marker) != 1:
        raise ValueError(f"Expected exactly one {marker}")
    return text.replace(marker, value)


def bundle():
    page = asset("index.html").decode()
    page = replace(page, '<link rel="stylesheet" href="style.css">',
                   '<style>' + asset("style.css").decode() + '</style>')
    license_data = b64encode(asset("COPYING")).decode()
    page = replace(page, 'href="COPYING"',
                   f'download="COPYING" href="data:text/plain;base64,{license_data}"')
    app = asset("app.js").decode()
    app = replace(app, "import {VoiceDisplay} from './display.js';",
                  asset("display.js").decode())
    wasm = b64encode(asset("sid.wasm")).decode()
    app = replace(app, "'sid.wasm'", f"'data:application/wasm;base64,{wasm}'")
    processor = b64encode(asset("processor.js")).decode()
    app = replace(app, "'processor.js'", f"'data:text/javascript;base64,{processor}'")
    if "</script" in app.lower():
        raise ValueError("Unexpected closing script tag")
    scripts = f'<script type="module">{app}</script>'
    return replace(page, '<script type="module" src="app.js"></script>', scripts)


if __name__ == "__main__":
    dest = ROOT / ".build" / "pages"
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "index.html").write_text(bundle())
