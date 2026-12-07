import BrandLogo from '@/components/BrandLogo'
import { DEMO_REASON } from '@/lib/devmode'
import './failure.css'

// Shown instead of the app when a deployed build has no database configured.
// Without this the app would serve demo mode in production: no login screen,
// every page open, signed in as the owner. It would look like it was working,
// which is the worst way for this to fail.
export default function MisconfiguredNotice() {
  return (
    <main className="fail">
      <div className="fail-card">
        <BrandLogo height={34} />
        <h1>This site is not connected to its database</h1>
        <p>
          Nothing has been lost. The app has stopped here on purpose: without a database it would
          fall back to the built-in demo, and a demo has no password on it — anyone with the link
          would see the whole business as the owner.
        </p>
        <p className="fail-why">{DEMO_REASON}</p>
        <div className="fail-fix">
          <h2>To fix it</h2>
          <ol>
            <li>Open the project in Vercel, then <b>Settings → Environment Variables</b>.</li>
            <li>
              Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
              Both are in Supabase under <b>Project Settings → API</b>.
            </li>
            <li>Redeploy. Environment variables are read at build time, so a redeploy is required.</li>
          </ol>
          <p className="fail-note">
            If you really did mean to publish the demo, set <code>NEXT_PUBLIC_ALLOW_DEMO</code> to
            <code> true</code> and redeploy. Do that only with invented data in it.
          </p>
        </div>
      </div>
    </main>
  )
}
