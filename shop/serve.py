"""Starts one Mosaic Market. Used by shop/server.ts on this machine and by sandbox/compose.yaml.

python3 serve.py PORT        127.0.0.1:PORT (0 picks a free one); stops when its standard input closes
python3 serve.py /path.sock  a Unix socket; runs until it is stopped
"""

import os
import socket
import sys
import threading

import uvicorn
from shop.app import app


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
