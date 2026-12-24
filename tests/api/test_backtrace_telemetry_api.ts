import { doc, expect, param, parametrize, product, test } from '../fixtures';
import { submitSummedEvents, submitUniqueEvents } from '../../src/api/client';
import { validSummedEventsPayload, validUniqueEventsPayload } from '../../src/api/payloads';

const SUBMITTERS = [
  param({ submit: submitUniqueEvents, buildPayload: validUniqueEventsPayload }, 'unique_events'),
  param({ submit: submitSummedEvents, buildPayload: validSummedEventsPayload }, 'summed_events'),
];

/**
 * Real HTTP contract tests against events.backtrace.io, the only backend SauceDemo calls.
 *
 * These hit the live third-party endpoint on purpose (no mock); a connection error in an
 * egress-restricted environment is an environment issue, not a test or app defect.
 */
test.describe('TestBacktraceTelemetryContract', { tag: '@api' }, () => {
  parametrize('test_malformed_body_is_rejected', SUBMITTERS, {
    annotation: doc('Negative: an empty JSON body fails schema validation with a 400 naming the missing field.'),
  }, ({ submit }) => async ({ backtraceApiContext }) => {
    const response = await test.step('1. Submit an empty JSON body', async () => submit(backtraceApiContext, {}));
    await test.step("2. Expect HTTP 400 naming the missing 'application' field", async () => {
      expect(response.status()).toBe(400);
      expect((await response.json()).error.message).toContain('missing field `application`');
    });
  });

  parametrize('test_invalid_credentials_are_rejected', product([
    param({ universe: 'UNIVERSE', token: 'TOKEN' }, 'sauce-demo-placeholders'),
    param({ universe: 'not-a-real-universe', token: 'not-a-real-token' }, 'explicit-garbage'),
  ], SUBMITTERS), {
    annotation: doc(
      'A schema-valid body with non-credential tokens is rejected 401. The `sauce-demo-placeholders` case pins ' +
        "the live app's real behavior: its frontend sends `universe=UNIVERSE&token=TOKEN` literally, which " +
        'Backtrace rejects. The `explicit-garbage` case confirms the same for any other wrong credential.',
    ),
  }, ({ universe, token, submit, buildPayload }) => async ({ backtraceApiContext }) => {
    const response = await test.step(
      `1. Submit a schema-valid body with universe='${universe}', token='${token}'`,
      async () => submit(backtraceApiContext, buildPayload(), universe, token),
    );
    await test.step("2. Expect HTTP 401 'Unauthorized request'", async () => {
      expect(response.status()).toBe(401);
      expect((await response.json()).error.message).toBe('Unauthorized request');
    });
  });
});
