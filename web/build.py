#!/usr/bin/env python3
"""Build the single-file bingocreator.html from web/ sources."""
import base64
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"


def b64(path: Path) -> str:
    return base64.b64encode(path.read_bytes()).decode("ascii")


def main() -> None:
    index = (WEB / "index.html").read_text(encoding="utf-8")
    app = (WEB / "app.js").read_text(encoding="utf-8")

    assets = {
        "__FONT_REGULAR_B64__": b64(WEB / "fonts" / "OpenSans-Regular.ttf"),
        "__FONT_BOLD_B64__": b64(WEB / "fonts" / "OpenSans-Bold.ttf"),
    }

    for token, value in assets.items():
        app = app.replace(token, value)

    leftover = [token for token in assets if token in app]
    if leftover:
        raise SystemExit(f"Unreplaced tokens: {leftover}")

    html = index.replace("/*__INLINE_JS__*/", app)
    out = ROOT / "bingocreator.html"
    out.write_text(html, encoding="utf-8")
    print(f"Wrote {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
