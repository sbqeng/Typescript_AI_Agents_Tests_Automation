import os

from config import WORKSPACE_DIR


def _safe_path(path: str) -> str | None:
    workspace_root = os.path.abspath(WORKSPACE_DIR)
    full = os.path.abspath(os.path.join(workspace_root, path))
    if not (full == workspace_root or full.startswith(workspace_root + os.sep)):
        return None
    return full


def read_file(path: str) -> str:
    """Read the contents of a file inside the workspace directory."""
    full = _safe_path(path)
    if full is None:
        return f"Error: path '{path}' must stay inside the workspace directory. Use a relative path, e.g. 'test_login.py'."
    try:
        with open(full, encoding="utf-8") as f:
            return f.read()
    except OSError as error:
        return f"Error reading '{path}': {error}"


def write_file(path: str, content: str) -> str:
    """Write content to a file inside the workspace directory, creating directories as needed."""
    full = _safe_path(path)
    if full is None:
        return f"Error: path '{path}' must stay inside the workspace directory. Use a relative path, e.g. 'test_login.py'."
    try:
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as f:
            f.write(content)
    except OSError as error:
        return f"Error writing '{path}': {error}"
    return f"Wrote {len(content)} characters to '{path}'."


def list_dir(path: str = ".") -> str:
    """List files and directories inside the given workspace subpath."""
    full = _safe_path(path)
    if full is None:
        return f"Error: path '{path}' must stay inside the workspace directory. Use a relative path, e.g. '.'."
    try:
        entries = sorted(os.listdir(full))
    except OSError as error:
        return f"Error listing '{path}': {error}"
    return "\n".join(entries) if entries else "(empty directory)"
