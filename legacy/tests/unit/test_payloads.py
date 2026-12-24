import json
import allure
import pytest
from src.api.payloads import valid_summed_events_payload, valid_unique_events_payload

BUILDERS = [
    pytest.param(valid_unique_events_payload, id="unique_events"),
    pytest.param(valid_summed_events_payload, id="summed_events"),
]


@pytest.mark.unit
class TestTelemetryPayloads:
    """The payload builders must stay schema-valid; the networked `api` tests depend on them."""

    @pytest.mark.parametrize("builder", BUILDERS)
    @pytest.mark.parametrize("required_key", ["application", "appversion", "metadata"])
    def test_contains_required_top_level_key(self, builder, required_key: str) -> None:
        """Every builder must emit the top-level keys Backtrace's deserializer requires."""
        with allure.step(f"1. Build the {builder.__name__} payload"):
            payload = builder()
        with allure.step(f"2. Assert the key '{required_key}' is present"):
            assert required_key in payload

    @pytest.mark.parametrize("builder", BUILDERS)
    def test_identifies_application_with_correct_types(self, builder) -> None:
        """Beyond presence, the identifying fields must carry the expected values and types."""
        with allure.step(f"1. Build the {builder.__name__} payload"):
            payload = builder()
        with allure.step("2. Assert application name, version type, and metadata counter"):
            assert payload["application"] == "Swag Store"
            assert isinstance(payload["appversion"], str)
            assert payload["metadata"]["dropped_events"] == 0

    @pytest.mark.parametrize(
        "builder, events_key, discriminator_key",
        [
            pytest.param(valid_unique_events_payload, "unique_events", "unique", id="unique_events"),
            pytest.param(
                valid_summed_events_payload, "summed_events", "metric_group", id="summed_events"
            ),
        ],
    )
    def test_event_entry_shape(self, builder, events_key: str, discriminator_key: str) -> None:
        """Each payload carries exactly one event entry with `attributes` and its discriminator."""
        with allure.step(f"1. Read the single entry from '{events_key}'"):
            events = builder()[events_key]
            assert len(events) == 1
            event = events[0]
        with allure.step(f"2. Assert the entry has 'attributes' and '{discriminator_key}'"):
            assert "attributes" in event
            assert discriminator_key in event

    @pytest.mark.parametrize("builder", BUILDERS)
    def test_is_json_serialisable(self, builder) -> None:
        """Edge: the payload must survive json.dumps/loads unchanged, since it is sent as a JSON body."""
        with allure.step(f"1. Serialise the {builder.__name__} payload to JSON and back"):
            payload = builder()
            round_tripped = json.loads(json.dumps(payload))
        with allure.step("2. Assert the round-tripped payload equals the original"):
            assert round_tripped == payload

    @pytest.mark.parametrize("builder", BUILDERS)
    @pytest.mark.parametrize("forbidden_key", ["token", "universe", "password"])
    def test_body_does_not_carry_credentials(self, builder, forbidden_key: str) -> None:
        """Negative: credentials belong in the query string, never in the request body."""
        with allure.step(f"1. Build the {builder.__name__} payload"):
            payload = builder()
        with allure.step(f"2. Assert the body has no '{forbidden_key}' key"):
            assert forbidden_key not in payload
