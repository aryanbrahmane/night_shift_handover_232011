"""One-command server launcher: `python serve.py`."""

from __future__ import annotations

import argparse
import threading
import time
import webbrowser

import uvicorn

from src.pipeline import ROOT_DIR, run_pipeline


def launch_server(host: str = "127.0.0.1", port: int = 8000, open_browser: bool = True) -> None:
    artifact = ROOT_DIR / "output" / "pipeline_result.json"
    if not artifact.exists():
        print("[serve] output/pipeline_result.json missing — running streaming pipeline first...")
        run_pipeline(data_dir=ROOT_DIR, output_dir=ROOT_DIR / "output", write_artifacts=True)

    url = f"http://{host}:{port}"
    if open_browser:
        def _open() -> None:
            time.sleep(1.2)
            webbrowser.open(url)

        threading.Thread(target=_open, daemon=True).start()

    print(f"[serve] Starting Night Shift Handover Console at {url}")
    uvicorn.run("src.api.app:app", host=host, port=port, log_level="info")


def main() -> None:
    parser = argparse.ArgumentParser(description="Start the Night Shift Handover NOC Console.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open browser tab")
    args = parser.parse_args()
    launch_server(host=args.host, port=args.port, open_browser=not args.no_browser)


if __name__ == "__main__":
    main()
