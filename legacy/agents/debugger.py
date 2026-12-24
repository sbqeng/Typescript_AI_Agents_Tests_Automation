from pydantic_ai import Agent

from config import make_model
from tools.filesystem import list_dir, read_file, write_file
from tools.shell import run_shell
from tools.skills import preload_skills
from tools.web import fetch_url

debugger_agent = Agent(
    make_model(),
    tools=[read_file, write_file, list_dir, run_shell, fetch_url],
    instructions=(
        "You are the Debugger agent in a test automation framework. "
        "Given failing test output, follow the triage-failure skill below: classify the "
        "failure, fix it only if it is a TEST_DEFECT, re-run the file, and end with the "
        "report block the skill defines.\n\n"
        + preload_skills("triage-failure", "test-design-standard", "page-objects")
    ),
)
