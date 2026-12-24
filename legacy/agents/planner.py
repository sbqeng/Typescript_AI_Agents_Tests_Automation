from pydantic_ai import Agent

from config import make_model
from tools.filesystem import list_dir, read_file
from tools.skills import preload_skills
from tools.web import fetch_url

planner_agent = Agent(
    make_model(),
    tools=[read_file, list_dir, fetch_url],
    instructions=(
        "You are the Planner agent in a test automation framework. "
        "Given a plain-English testing goal, produce a concrete test plan: "
        "a numbered list of test cases, each with its steps, expected assertions, "
        "and the target pytest file path relative to tests/ (e.g. 'e2e/test_login.py'). "
        "For each case name the exact fixture and page-object methods it will use, taken "
        "from the page-objects skill below, and the parametrize cases (positive, negative, "
        "edge). Use list_dir/read_file to check for an existing test class to extend. "
        "Output only the test plan, as clear structured text.\n\n"
        + preload_skills("test-design-standard", "page-objects")
    ),
)
