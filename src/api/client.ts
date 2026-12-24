import type { APIRequestContext, APIResponse } from '@playwright/test';
import { SUMMED_EVENTS_PATH, TOKEN, UNIQUE_EVENTS_PATH, UNIVERSE } from './endpoints';

export type Payload = Record<string, unknown>;
export type Submitter = (
  context: APIRequestContext,
  payload: Payload,
  universe?: string,
  token?: string,
) => Promise<APIResponse>;

/** POST a unique-events payload to Backtrace, mirroring SauceDemo's own telemetry call. */
export const submitUniqueEvents: Submitter = (context, payload, universe = UNIVERSE, token = TOKEN) =>
  context.post(UNIQUE_EVENTS_PATH, { params: { universe, token }, data: payload });

/** POST a summed-events payload to Backtrace, mirroring SauceDemo's own telemetry call. */
export const submitSummedEvents: Submitter = (context, payload, universe = UNIVERSE, token = TOKEN) =>
  context.post(SUMMED_EVENTS_PATH, { params: { universe, token }, data: payload });
