// Mosaic Market's test accounts. They are public, printed on its sign-in screen, not secrets.
export interface User {
  readonly username: string;
  readonly password: string;
}

const PERSONA_PASSWORD = 'mosaic-pass';
const persona = (username: string): User => Object.freeze({ username, password: PERSONA_PASSWORD });

/** A customer. The shop behaves normally for this account. */
export const ANNA: User = Object.freeze({ username: 'anna', password: 'anna-pass' });
/** Another customer. The shop behaves normally for this account. */
export const BOB: User = Object.freeze({ username: 'bob', password: 'bob-pass' });

/** A persona for whom everything works. */
export const STANDARD_USER = persona('standard');
/** A persona who cannot sign in. */
export const LOCKED_USER = persona('locked');
/** A persona with one image on every pattern, no sorting, Add buttons that do nothing, and a last name that will not type. */
export const PROBLEM_USER = persona('problem');
/** A persona whose sign-in takes 2.5 seconds. */
export const SLOW_USER = persona('slow');
/** A persona for whom removing from the cart and placing an order fail. */
export const ERROR_USER = persona('error');
/** A persona who sees layout glitches and one wrong price. */
export const VISUAL_USER = persona('visual');
