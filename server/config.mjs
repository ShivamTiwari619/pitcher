// Where the public copy of the app lives, and which sites may talk to the helper.

/** The hosted app. The helper opens it when it has no built app of its own. */
export const HOSTED_URL = process.env.PITCHER_URL || 'https://shivamtiwari619.github.io/pitcher/'

/**
 * Origins, besides the helper's own, that may call the helper's API from a
 * visitor's browser. Browsers send only the origin on these requests, so this
 * trusts every GitHub Pages site under the same account.
 */
export const HOSTED_ORIGINS = [
  new URL(HOSTED_URL).origin,
  ...(process.env.PITCHER_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
]
