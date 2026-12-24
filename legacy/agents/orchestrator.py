from dataclasses import dataclass

from pydantic_ai import Agent, RunContext

from agents.debugger import debugger_agent
from agents.executor import executor_agent
from agents.planner import planner_agent
from config import MAX_DEBUG_RETRIES, USAGE_LIMITS, make_model

# Executor runs once for the plan, then once after each debug attempt.
MAX_EXECUTOR_RUNS = MAX_DEBUG_RETRIES + 1


@dataclass
class RunBudget:
    """Per-run counters. Enforced in code, so the limits hold even if the model ignores its instructions."""

    debug_attempts: int = 0
    executor_runs: int = 0


orchestrator_agent = Agent(
    make_model(),
    deps_type=RunBudget,
    instructions=(
        "You are the Orchestrator of a test automation framework with three "
        "specialist agents available as tools: run_planner, run_executor, and "
        "run_debugger. Given a user's testing goal: "
        "1. Call run_planner with the goal to get a concrete test plan. "
        "2. Call run_executor with that plan to generate and run the tests. "
        "3. If the executor reports any failures, call run_debugger with the "
        "failure output, then call run_executor again to re-run the tests. "
        "If the debugger reports CATEGORY: APP_BUG or ENVIRONMENT, do not retry — "
        "go straight to the summary. "
        f"You have at most {MAX_DEBUG_RETRIES} debug attempts. If a tool answers "
        "'LIMIT REACHED', stop calling tools and write the summary. "
        "4. Finish with a concise summary: pass/fail counts, fixes applied, and "
        "any unresolved issues."
    ),
)


def _limit_reached(what: str, used: int, limit: int) -> str:
    return (
        f"LIMIT REACHED: {what} already used {used}/{limit} times in this run. "
        "Do not call any more tools. Write the final summary now and list the "
        "remaining failures as unresolved."
    )


@orchestrator_agent.tool
async def run_planner(ctx: RunContext[RunBudget], goal: str) -> str:
    """Ask the Planner agent to turn a testing goal into a concrete test plan."""
    result = await planner_agent.run(goal, usage=ctx.usage, usage_limits=USAGE_LIMITS)
    return result.output


@orchestrator_agent.tool
async def run_executor(ctx: RunContext[RunBudget], plan_or_instruction: str) -> str:
    """Ask the Executor agent to write and run tests for a given plan or re-run instruction."""
    budget = ctx.deps
    if budget.executor_runs >= MAX_EXECUTOR_RUNS:
        return _limit_reached("run_executor", budget.executor_runs, MAX_EXECUTOR_RUNS)
    budget.executor_runs += 1
    result = await executor_agent.run(plan_or_instruction, usage=ctx.usage, usage_limits=USAGE_LIMITS)
    return f"[executor run {budget.executor_runs}/{MAX_EXECUTOR_RUNS}]\n{result.output}"


@orchestrator_agent.tool
async def run_debugger(ctx: RunContext[RunBudget], failure_output: str) -> str:
    """Ask the Debugger agent to diagnose and fix a given test failure output."""
    budget = ctx.deps
    if budget.debug_attempts >= MAX_DEBUG_RETRIES:
        return _limit_reached("run_debugger", budget.debug_attempts, MAX_DEBUG_RETRIES)
    budget.debug_attempts += 1
    result = await debugger_agent.run(failure_output, usage=ctx.usage, usage_limits=USAGE_LIMITS)
    return f"[debug attempt {budget.debug_attempts}/{MAX_DEBUG_RETRIES}]\n{result.output}"
