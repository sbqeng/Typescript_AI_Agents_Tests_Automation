def valid_unique_events_payload() -> dict:
    """A minimal, schema-valid body for the unique-events endpoint."""
    return {
        "application": "Swag Store",
        "appversion": "3.0.0",
        "unique_events": [
            {
                "timestamp": 1791643118,
                "attributes": {"guid": "test-session-guid"},
                "unique": ["guid"],
            }
        ],
        "metadata": {"dropped_events": 0},
    }


def valid_summed_events_payload() -> dict:
    """A minimal, schema-valid body for the summed-events endpoint."""
    return {
        "application": "Swag Store",
        "appversion": "3.0.0",
        "summed_events": [
            {
                "timestamp": 1791643118,
                "attributes": {"guid": "test-session-guid"},
                "metric_group": "Application Launches",
            }
        ],
        "metadata": {"dropped_events": 0},
    }
