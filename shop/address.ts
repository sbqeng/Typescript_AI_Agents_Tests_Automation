/** Where the shop is. Code and tests read these, so that an address is written once. */

/** The copy that the tests run against, on this machine (shop/server.ts starts it). */
export const LOCAL_HOST = '127.0.0.1';
export const localUrl = (port: number | string): string => `http://${LOCAL_HOST}:${port}`;

/** The published shop. The tests don't use it: its backend runs in the browser, so it has no API. */
export const ONLINE_HOST = 'mosaic-market.github.io';
export const ONLINE_URL = `https://${ONLINE_HOST}`;
