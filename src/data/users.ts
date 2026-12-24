// The six fixed SauceDemo accounts. These are public app constants printed on SauceDemo's
// own login page, not secrets.
export const PASSWORD = 'secret_sauce';

export interface User {
  readonly username: string;
  readonly password: string;
}

const user = (username: string): User => Object.freeze({ username, password: PASSWORD });

export const STANDARD_USER = user('standard_user');
export const LOCKED_OUT_USER = user('locked_out_user');
export const PROBLEM_USER = user('problem_user');
export const PERFORMANCE_GLITCH_USER = user('performance_glitch_user');
export const ERROR_USER = user('error_user');
export const VISUAL_USER = user('visual_user');
