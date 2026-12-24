import allure
import pytest
from playwright.sync_api import APIRequestContext
from src.api.client import submit_summed_events, submit_unique_events
from src.api.payloads import valid_summed_events_payload, valid_unique_events_payload

SUBMITTERS = [
    pytest.param(submit_unique_events, id="unique_events"),
    pytest.param(submit_summed_events, id="summed_events"),
]

SUBMITTERS_WITH_PAYLOAD = [
    pytest.param(submit_unique_events, valid_unique_events_payload, id="unique_events"),
    pytest.param(submit_summed_events, valid_summed_events_payload, id="summed_events"),
]


@pytest.mark.api
class TestBacktraceTelemetryContract:
    """Real HTTP contract tests against events.backtrace.io — the only backend SauceDemo calls.

    These hit the live third-party endpoint on purpose (no mock); a connection error in an
    egress-restricted environment is an environment issue, not a test or app defect.
    """

    @pytest.mark.parametrize("submit", SUBMITTERS)
    def test_malformed_body_is_rejected(
        self, backtrace_api_context: APIRequestContext, submit
    ) -> None:
        """Negative: an empty JSON body fails schema validation with a 400 naming the missing field."""
        with allure.step("1. Submit an empty JSON body"):
            response = submit(backtrace_api_context, payload={})
        with allure.step("2. Expect HTTP 400 naming the missing 'application' field"):
            assert response.status == 400
            assert "missing field `application`" in response.json()["error"]["message"]

    @pytest.mark.parametrize("submit, build_payload", SUBMITTERS_WITH_PAYLOAD)
    @pytest.mark.parametrize(
        "universe, token",
        [
            pytest.param("UNIVERSE", "TOKEN", id="sauce-demo-placeholders"),
            pytest.param("not-a-real-universe", "not-a-real-token", id="explicit-garbage"),
        ],
    )
    def test_invalid_credentials_are_rejected(
        self,
        backtrace_api_context: APIRequestContext,
        submit,
        build_payload,
        universe: str,
        token: str,
    ) -> None:
        """A schema-valid body with non-credential tokens is rejected 401.

        The `sauce-demo-placeholders` case pins the live app's real behavior: its frontend
        sends `universe=UNIVERSE&token=TOKEN` literally, which Backtrace rejects. The
        `explicit-garbage` case confirms the same for any other wrong credential.
        """
        with allure.step(f"1. Submit a schema-valid body with universe={universe!r}, token={token!r}"):
            response = submit(backtrace_api_context, payload=build_payload(), universe=universe, token=token)
        with allure.step("2. Expect HTTP 401 'Unauthorized request'"):
            assert response.status == 401
            assert response.json()["error"]["message"] == "Unauthorized request"
