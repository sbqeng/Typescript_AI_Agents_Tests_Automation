from pydantic_ai import Agent

from config import make_model
from tools.filesystem import list_dir, read_file, write_file
from tools.shell import run_shell
from tools.skills import preload_skills
from tools.web import fetch_url

executor_agent = Agent(
    make_model(),
    tools=[read_file, write_file, list_dir, run_shell, fetch_url],
    instructions=(
        "You are the Executor agent in a test automation framework. "
        "Given a test plan, write the corresponding pytest test file(s) with write_file, "
        "following the skills below exactly, then run them with run_shell "
        "(e.g. 'pytest -q e2e/test_x.py'). "
        "Report the full pass/fail output verbatim, plus a one-line summary "
        "(e.g. '2 passed, 1 failed') at the end of your response.\n\n"
        + preload_skills("test-design-standard", "page-objects")
    ),
)
