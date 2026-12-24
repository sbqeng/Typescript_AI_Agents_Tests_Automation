"""Collection of backend endpoints SauceDemo's frontend actually calls.

Discovered by capturing network traffic for a full login -> checkout journey:
the app itself has no REST API (products/cart/checkout are simulated client-side).
The only real backend calls are telemetry, sent via the @backtrace/react SDK to
events.backtrace.io.
"""

BASE_URL = "https://events.backtrace.io"

# The live app sends these literal values -- not real credentials. Backtrace
# correctly rejects them with 401, which the app ignores (fire-and-forget telemetry).
UNIVERSE = "UNIVERSE"
TOKEN = "TOKEN"

UNIQUE_EVENTS_PATH = "/api/unique-events/submit"
SUMMED_EVENTS_PATH = "/api/summed-events/submit"
