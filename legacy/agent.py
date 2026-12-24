import argparse
import os
from pydantic_ai import UsageLimitExceeded
from agents.orchestrator import MAX_EXECUTOR_RUNS, RunBudget, orchestrator_agent
from config import MAX_DEBUG_RETRIES, REQUEST_LIMIT, USAGE_LIMITS, WORKSPACE_DIR


def main():
    parser = argparse.ArgumentParser(
        description="Local multi-agent test automation framework."
    )
    parser.add_argument("goal", nargs="?", help="The testing goal to accomplish.")
    args = parser.parse_args()

    os.makedirs(WORKSPACE_DIR, exist_ok=True)

    goal = args.goal or input("Testing goal: ")
    print(f"\nOrchestrator working on: {goal}\n")
    budget = RunBudget()
    try:
        result = orchestrator_agent.run_sync(goal, deps=budget, usage_limits=USAGE_LIMITS)
    except UsageLimitExceeded as error:
        print(f"\n=== Stopped: request limit ({REQUEST_LIMIT}) reached ===\n{error}")
    else:
        print(f"\n=== Summary ===\n{result.output}")
    print(
        f"\nBudget used: executor {budget.executor_runs}/{MAX_EXECUTOR_RUNS}, "
        f"debugger {budget.debug_attempts}/{MAX_DEBUG_RETRIES}\n"
    )


if __name__ == "__main__":
    main()
