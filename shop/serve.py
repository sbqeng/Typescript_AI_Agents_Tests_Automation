"""Starts one Mosaic Market. Used by shop/server.ts on this machine and by sandbox/compose.yaml.

python3 serve.py PORT        127.0.0.1:PORT (0 picks a free one); stops when its standard input closes
python3 serve.py /path.sock  a Unix socket; runs until it is stopped
"""

import collections
import json
import logging
import os
import socket
import sys
import threading
import traceback

import uvicorn
from shop.app import app as shop_app

# The shop's warnings and errors since it was last emptied, so that a failed test can show them.
recent: collections.deque[str] = collections.deque(maxlen=20)


class Keep(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        line = record.getMessage()
        if record.levelno < logging.ERROR and " rejected: " not in line:
            return  # the plain "-> 404 in 3 ms" line says less than the one that gives the reason
        if record.exc_info and record.exc_info[1]:
            # Of the traceback, only the shop's own lines and the error itself.
            frames = traceback.extract_tb(record.exc_info[2])
            own = [f"  {os.path.basename(f.filename)}:{f.lineno} in {f.name}: {f.line}"
                   for f in frames if "/source/shop/" in f.filename]
            error = traceback.format_exception_only(record.exc_info[1])[-1].strip()
            line = "\n".join([line, *own[-3:], f"  {error}"])
        recent.append(line[:600])


logging.getLogger("shop").addHandler(Keep())


async def app(scope, receive, send):
    path = scope.get("path")
    if path == "/api/test/reset":
        recent.clear()
    if path != "/api/test/log":
        return await shop_app(scope, receive, send)
    await send({"type": "http.response.start", "status": 200, "headers": [(b"content-type", b"application/json")]})
    await send({"type": "http.response.body", "body": json.dumps(list(recent)).encode()})


def stop_with_the_caller() -> None:
    """Ends the shop when whoever started it is gone, however that happened."""
    sys.stdin.buffer.read()
    os._exit(0)


where = sys.argv[1]
if where.startswith("/"):
    uvicorn.run(app, uds=where, log_level="warning")
else:
    listener = socket.create_server(("127.0.0.1", int(where)))
    print(listener.getsockname()[1], flush=True)
    threading.Thread(target=stop_with_the_caller, daemon=True).start()
    uvicorn.Server(uvicorn.Config(app, log_level="warning")).run(sockets=[listener])
