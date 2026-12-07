import AppShell from '@/components/AppShell'
import MisconfiguredNotice from '@/components/MisconfiguredNotice'
import { requireProfile, canSeeFinance } from '@/lib/auth'
import { DEV_MODE, UNSAFE_DEMO_IN_PRODUCTION } from '@/lib/devmode'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // A deployed build with no database would otherwise fall back to the demo:
  // the whole business, readable by anyone with the URL, signed in as the
  // owner, with no password. Show the fix instead of the data.
  if (UNSAFE_DEMO_IN_PRODUCTION) return <MisconfiguredNotice />

  const profile = await requireProfile()
  const canFinance = canSeeFinance(profile.role)

  return (
    <AppShell profile={profile} canFinance={canFinance} devMode={DEV_MODE}>
      {children}
    </AppShell>
  )
}
