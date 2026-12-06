#!/usr/bin/env python3
"""Run the browser integration suite in the installed macOS Safari."""
import base64
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
from threading import Event, Thread

ROOT = Path(__file__).resolve().parents[1]
CSP = json.loads((ROOT / "extension/manifest.json").read_text())["content_security_policy"]["extension_pages"]
# A valid 1×1 GIF served as a favicon fixture.
ICON = base64.b64decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")


class Handler(SimpleHTTPRequestHandler):
    result = None
    finished = Event()

    def do_GET(self):
        if self.path == "/favicon.ico":
            self.send_response(200)
            self.send_header("Content-Type", "image/gif")
            self.end_headers()
            self.wfile.write(ICON)
            return
        origin_path = self.path.split("?", 1)[0]
        if origin_path not in ("/tests/safari.html", "/tests/safari.mjs"):
            resource = ROOT / origin_path.lstrip("/")
            if resource.parent != ROOT / "extension" or not resource.is_file():
                self.send_error(404)
                return
        super().do_GET()

    def end_headers(self):
        if self.path == "/extension/start.html":
            self.send_header("Content-Security-Policy", CSP)
        super().end_headers()

    def do_POST(self):
        if self.path != "/result":
            self.send_error(404)
            return
        type(self).result = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.send_response(204)
        self.end_headers()
        self.finished.set()

    def log_message(self, format, *args):
        if args[1] not in ("200", "204", "304"):
            super().log_message(format, *args)


def main():
    handler = functools.partial(Handler, directory=ROOT)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/tests/safari.html"
        subprocess.run(["open", "-a", "/Applications/Safari.app", url], check=True)
        print(f"Waiting for Safari at {url}", flush=True)
        if not Handler.finished.wait(55):
            raise SystemExit("Safari did not report a result.")
        print(json.dumps(Handler.result, indent=2))
        server.shutdown()
    return int(bool(Handler.result.get("error")))


if __name__ == "__main__":
    raise SystemExit(main())
