from playwright.sync_api import APIRequestContext, APIResponse

from api.endpoints import SUMMED_EVENTS_PATH, TOKEN, UNIQUE_EVENTS_PATH, UNIVERSE


def submit_unique_events(
    context: APIRequestContext, payload: dict, universe: str = UNIVERSE, token: str = TOKEN
) -> APIResponse:
    """POST a unique-events payload to Backtrace, mirroring SauceDemo's own telemetry call."""
    return context.post(
        UNIQUE_EVENTS_PATH,
        params={"universe": universe, "token": token},
        data=payload,
    )


def submit_summed_events(
    context: APIRequestContext, payload: dict, universe: str = UNIVERSE, token: str = TOKEN
) -> APIResponse:
    """POST a summed-events payload to Backtrace, mirroring SauceDemo's own telemetry call."""
    return context.post(
        SUMMED_EVENTS_PATH,
        params={"universe": universe, "token": token},
        data=payload,
    )
