import type { Payload } from './client';

/** A minimal, schema-valid body for the unique-events endpoint. */
export function validUniqueEventsPayload(): Payload {
  return {
    application: 'Swag Store',
    appversion: '3.0.0',
    unique_events: [
      {
        timestamp: 1791643118,
        attributes: { guid: 'test-session-guid' },
        unique: ['guid'],
      },
    ],
    metadata: { dropped_events: 0 },
  };
}

/** A minimal, schema-valid body for the summed-events endpoint. */
export function validSummedEventsPayload(): Payload {
  return {
    application: 'Swag Store',
    appversion: '3.0.0',
    summed_events: [
      {
        timestamp: 1791643118,
        attributes: { guid: 'test-session-guid' },
        metric_group: 'Application Launches',
      },
    ],
    metadata: { dropped_events: 0 },
  };
}
