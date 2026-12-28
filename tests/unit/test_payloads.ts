import { doc, expect, param, parametrize, product, test } from '../fixtures';
import type { Payload } from '../../src/api/client';
import { validSummedEventsPayload, validUniqueEventsPayload } from '../../src/api/payloads';

const BUILDERS = [
  param({ build: validUniqueEventsPayload }, 'unique_events'),
  param({ build: validSummedEventsPayload }, 'summed_events'),
];

/** The payload builders must stay schema-valid; the networked `api` tests depend on them. */
test.describe('TestTelemetryPayloads', { tag: '@unit' }, () => {
  parametrize('test_contains_required_top_level_key', product([
    param({ requiredKey: 'application' }, 'application'),
    param({ requiredKey: 'appversion' }, 'appversion'),
    param({ requiredKey: 'metadata' }, 'metadata'),
  ], BUILDERS), {
    annotation: doc("Every builder must emit the top-level keys Backtrace's deserializer requires."),
  }, ({ requiredKey, build }) => async () => {
    const payload = await test.step(`1. Build the ${build.name} payload`, async () => build());
    await test.step(`2. Assert the key '${requiredKey}' is present`, async () => {
      expect(payload).toHaveProperty(requiredKey);
    });
  });

  parametrize('test_identifies_application_with_correct_types', BUILDERS, {
    annotation: doc('Beyond presence, the identifying fields must carry the expected values and types.'),
  }, ({ build }) => async () => {
    const payload = await test.step(`1. Build the ${build.name} payload`, async () => build());
    await test.step('2. Assert application name, version type, and metadata counter', async () => {
      expect(payload.application).toBe('Swag Store');
      expect(typeof payload.appversion).toBe('string');
      expect((payload.metadata as Payload).dropped_events).toBe(0);
    });
  });

  parametrize('test_event_entry_shape', [
    param({ readEvents: () => validUniqueEventsPayload().unique_events, eventsKey: 'unique_events', discriminatorKey: 'unique' }, 'unique_events'),
    param({ readEvents: () => validSummedEventsPayload().summed_events, eventsKey: 'summed_events', discriminatorKey: 'metric_group' }, 'summed_events'),
  ], {
    annotation: doc('Each payload carries exactly one event entry with `attributes` and its discriminator.'),
  }, ({ readEvents, eventsKey, discriminatorKey }) => async () => {
    const event = await test.step(`1. Read the single entry from '${eventsKey}'`, async () => {
      const events = readEvents() as Payload[];
      expect(events).toHaveLength(1);
      return events[0];
    });
    await test.step(`2. Assert the entry has 'attributes' and '${discriminatorKey}'`, async () => {
      expect(event).toHaveProperty('attributes');
      expect(event).toHaveProperty(discriminatorKey);
    });
  });

  parametrize('test_is_json_serialisable', BUILDERS, {
    annotation: doc('Edge: the payload must survive JSON.stringify/parse unchanged, since it is sent as a JSON body.'),
  }, ({ build }) => async () => {
    const [payload, roundTripped] = await test.step(`1. Serialise the ${build.name} payload to JSON and back`, async () => {
      const original = build();
      return [original, JSON.parse(JSON.stringify(original)) as Payload];
    });
    await test.step('2. Assert the round-tripped payload equals the original', async () => {
      expect(roundTripped).toStrictEqual(payload);
    });
  });

  parametrize('test_body_does_not_carry_credentials', product([
    param({ forbiddenKey: 'token' }, 'token'),
    param({ forbiddenKey: 'universe' }, 'universe'),
    param({ forbiddenKey: 'password' }, 'password'),
  ], BUILDERS), {
    annotation: doc('Negative: credentials belong in the query string, never in the request body.'),
  }, ({ forbiddenKey, build }) => async () => {
    const payload = await test.step(`1. Build the ${build.name} payload`, async () => build());
    await test.step(`2. Assert the body has no '${forbiddenKey}' key`, async () => {
      expect(payload).not.toHaveProperty(forbiddenKey);
    });
  });
});
