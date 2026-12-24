/**
 * Collection of backend endpoints SauceDemo's frontend actually calls.
 *
 * Discovered by capturing network traffic for a full login -> checkout journey: the app
 * itself has no REST API (products/cart/checkout are simulated client-side). The only real
 * backend calls are telemetry, sent via the @backtrace/react SDK to events.backtrace.io.
 */
export const BASE_URL = 'https://events.backtrace.io';

// The live app sends these literal values -- not real credentials. Backtrace correctly
// rejects them with 401, which the app ignores (fire-and-forget telemetry).
export const UNIVERSE = 'UNIVERSE';
export const TOKEN = 'TOKEN';

export const UNIQUE_EVENTS_PATH = '/api/unique-events/submit';
export const SUMMED_EVENTS_PATH = '/api/summed-events/submit';
