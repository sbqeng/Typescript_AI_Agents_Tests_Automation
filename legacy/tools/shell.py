import subprocess

from config import WORKSPACE_DIR


def run_shell(command: str, timeout: int = 60) -> str:
    """Run a shell command inside the workspace directory and return its stdout, stderr, and exit code."""
    try:
        result = subprocess.run(
            command,
            shell=True,
            cwd=WORKSPACE_DIR,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return f"Error: command timed out after {timeout}s."
    except OSError as error:
        return f"Error running command: {error}"
    return (
        f"exit_code: {result.returncode}\n"
        f"stdout:\n{result.stdout}\n"
        f"stderr:\n{result.stderr}"
    )
