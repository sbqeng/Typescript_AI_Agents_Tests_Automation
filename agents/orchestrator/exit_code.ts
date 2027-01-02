/**
 * The exit code of `npm run agent`. 0 means nothing failed: a test was kept, or the run stopped before writing one
 * because the test exists already (`already_covered`) or the goal needs an answer (`needs_input`). Check the status too.
 */
const NO_FAILURE = ['passed', 'already_covered', 'needs_input'];

export const exitCodeFor = (status: string): number => (NO_FAILURE.includes(status) ? 0 : 1);
