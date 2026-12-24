from pydantic_ai import ModelSettings, UsageLimits
from pydantic_ai.models.ollama import OllamaModel
from pydantic_ai.providers.ollama import OllamaProvider

OLLAMA_BASE_URL = "http://localhost:11434/v1"
# Same weights as qwen3.5:2b, built with `PARAMETER num_ctx 16384`. Ollama's default 4096-token
# context is too small for the agents' ~2k-token prompts plus thinking, so replies get cut off.
MODEL_NAME = "qwen3.5-16k"

WORKSPACE_DIR = "tests"
MAX_DEBUG_RETRIES = 3
# Hard cap on model requests for one whole run, counted across the orchestrator and every
# sub-agent (sub-agents share the orchestrator's usage). Backstop against tool-call loops.
REQUEST_LIMIT = 60
USAGE_LIMITS = UsageLimits(request_limit=REQUEST_LIMIT)


# qwen3.5 is a reasoning model: its thinking tokens count against the output budget. With the
# provider default, a run can stop before any answer is produced, so set an explicit budget.
MODEL_SETTINGS = ModelSettings(max_tokens=8192)


def make_model() -> OllamaModel:
    return OllamaModel(
        MODEL_NAME,
        provider=OllamaProvider(base_url=OLLAMA_BASE_URL),
        settings=MODEL_SETTINGS,
    )
