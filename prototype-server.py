"""Serve the local prototype and its workspace-backed comment threads."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import fcntl
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import tempfile
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
STORE = ROOT / "prototype-comments.local.json"
LOCK = ROOT / "prototype-comments.local.lock"
API = "/api/prototype-comments"
STATUSES = {"new", "review", "rework", "approved"}
MAX_BYTES = 2_000_000


@contextmanager
def locked():
    with LOCK.open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def read():
    if STORE.exists():
        return json.loads(STORE.read_text(encoding="utf-8"))
    return {"revision": 0, "threads": []}


def write(data):
    with tempfile.NamedTemporaryFile(dir=ROOT, mode="w", encoding="utf-8", delete=False) as stream:
        tmp = Path(stream.name)
        try:
            json.dump(data, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
            stream.close()
            os.replace(tmp, STORE)
        finally:
            if tmp.exists():
                tmp.unlink()


def valid_thread(item):
    if not isinstance(item, dict) or not isinstance(item.get("status"), str) or item["status"] not in STATUSES:
        return False
    if not all(isinstance(item.get(key), str) and item[key].strip() for key in ("id", "target", "label", "createdAt")):
        return False
    messages = item.get("messages")
    return isinstance(messages, list) and bool(messages) and all(
        isinstance(message, dict) and message.get("kind") in ("comment", "revision", "review")
        and isinstance(message.get("text"), str) and 0 < len(message["text"].strip()) <= 4000
        and isinstance(message.get("at"), str)
        for message in messages
    )


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory=str(ROOT))

    def reply(self, status, data):
        payload = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def is_asset(self):
        path = Path(urlsplit(self.path).path.lstrip("/"))
        return (path in (Path("."), Path("electro-exhibit.jpg"), Path("electro-editorial.jpg")) or (
            path.parent in (Path("."), Path("vendor"))
            and not path.name.startswith(".")
            and path.suffix in (".html", ".js", ".css")
        ))

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == API:
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
                self.reply(403, {"error": "Откройте локальный прототип через 127.0.0.1."})
            else:
                self.reply(200, read())
        elif self.is_asset():
            if path == "/":
                self.path = "/home-preview.html"
            super().do_GET()
        else:
            self.send_error(404)

    def do_HEAD(self):
        if self.is_asset():
            if urlsplit(self.path).path == "/":
                self.path = "/home-preview.html"
            super().do_HEAD()
        else:
            self.send_error(404)

    def do_PUT(self):
        if urlsplit(self.path).path != API:
            self.send_error(404)
            return
        expected_origin = f"http://127.0.0.1:{self.server.server_port}"
        if self.headers.get("Origin") != expected_origin or self.headers.get_content_type() != "application/json":
            self.reply(403, {"error": "Запись доступна из локального прототипа."})
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= MAX_BYTES:
                raise ValueError
            data = json.loads(self.rfile.read(length))
            threads = data.get("threads")
            if not isinstance(threads, list) or not all(valid_thread(item) for item in threads):
                raise ValueError
            if len({item["id"] for item in threads}) != len(threads):
                raise ValueError
        except (AttributeError, ValueError):
            self.reply(400, {"error": "Неверный формат комментариев."})
            return
        with locked():
            current = read()
            if data.get("revision") != current["revision"]:
                self.reply(409, current)
                return
            updated = {"revision": current["revision"] + 1, "threads": threads}
            write(updated)
        self.reply(200, updated)


def mark_for_review(ids, note):
    with locked():
        data = read()
        by_id = {thread["id"]: thread for thread in data["threads"]}
        for thread_id in ids:
            if thread_id not in by_id or by_id[thread_id]["status"] not in {"new", "rework"}:
                raise SystemExit(f"Комментарий {thread_id} отсутствует или уже на проверке / согласован.")
        for thread_id in ids:
            thread = by_id[thread_id]
            thread["status"] = "review"
            if note:
                thread["messages"].append({"kind": "review", "text": note,
                                           "at": datetime.now(timezone.utc).isoformat()})
        data["revision"] += 1
        write(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command")
    serve = sub.add_parser("serve")
    serve.add_argument("--port", type=int, default=8767)
    sub.add_parser("list")
    review = sub.add_parser("review")
    review.add_argument("ids", nargs="+")
    review.add_argument("--note", default="")
    args = parser.parse_args()
    if args.command == "list":
        print(json.dumps(read(), ensure_ascii=False, indent=2))
    elif args.command == "review":
        if len(args.note.strip()) > 4000:
            parser.error("Комментарий к результату слишком длинный.")
        mark_for_review(dict.fromkeys(args.ids), args.note.strip())
    else:
        port = args.port if args.command == "serve" else 8767
        with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
            print(f"http://127.0.0.1:{port}/home-preview.html", flush=True)
            server.serve_forever()


if __name__ == "__main__":
    main()
