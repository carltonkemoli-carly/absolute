// Dev/demo mode: no login, no database, two make-believe users, data in a
// local file. Add real Supabase keys to .env.local and it switches to the real
// database with no code changes.
//
// The dangerous case this guards is a PRODUCTION build whose Supabase
// variables did not make it into the environment. Without a guard the app
// falls back to demo mode and happily serves the whole business — every
// figure, every client, every invoice — to anyone who loads the URL, signed in
// as the owner, with no password. It would look like it was working.
//
// So on a real deployment the fallback has to be asked for out loud.

const hasSupabase = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL)
const askedForDemo = process.env.NEXT_PUBLIC_DEV_MODE === 'true'

// Vercel, Netlify, Render and a plain `next start` all set this.
const isProductionRuntime =
  process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_ALLOW_DEMO !== 'true'

export const DEV_MODE = askedForDemo || !hasSupabase

/**
 * True when the app would serve live-looking data with no authentication at
 * all. The layout refuses to render in this state rather than quietly exposing
 * the business.
 */
export const UNSAFE_DEMO_IN_PRODUCTION = DEV_MODE && isProductionRuntime && !askedForDemo

export const DEMO_REASON = askedForDemo
  ? 'NEXT_PUBLIC_DEV_MODE is set to true.'
  : 'NEXT_PUBLIC_SUPABASE_URL is not set, so there is no database to talk to.'
