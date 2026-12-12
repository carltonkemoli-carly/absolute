'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export type AuthResult = { error: string } | undefined

// "fetch failed" means the server could not reach Supabase at all (it is not a
// wrong-password error). Usual causes: NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY
// missing or malformed in Vercel (they need a redeploy after changing), or the
// Supabase project is paused (free tier pauses after ~1 week idle).
function configProblem(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return 'The server is missing its Supabase settings (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY). Add them in Vercel → Settings → Environment Variables, then redeploy.'
  }
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') throw new Error('protocol')
  } catch {
    return 'NEXT_PUBLIC_SUPABASE_URL is not a valid https:// URL (expected https://<project-ref>.supabase.co, no quotes or spaces). Fix it in Vercel and redeploy.'
  }
  return null
}

function friendlyAuthError(e: unknown): string {
  console.error('[auth] could not reach Supabase:', e)
  return (
    'Cannot reach the database. Check that the Supabase project is not paused (Supabase dashboard → Restore project) ' +
    'and that the Supabase environment variables in Vercel are correct, then try again.'
  )
}

export async function signIn(_prev: AuthResult, formData: FormData): Promise<AuthResult> {
  const email = String(formData.get('email') || '').trim()
  const password = String(formData.get('password') || '')
  if (!email || !password) return { error: 'Enter your email and password.' }

  const problem = configProblem()
  if (problem) return { error: problem }

  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      // supabase-js reports network failures as AuthRetryableFetchError / "fetch failed"
      if (/fetch failed/i.test(error.message) || error.name === 'AuthRetryableFetchError') {
        return { error: friendlyAuthError(error) }
      }
      return { error: error.message }
    }
  } catch (e) {
    return { error: friendlyAuthError(e) }
  }
  redirect('/')
}

export async function signUp(_prev: AuthResult, formData: FormData): Promise<AuthResult> {
  const email = String(formData.get('email') || '').trim()
  const password = String(formData.get('password') || '')
  const fullName = String(formData.get('full_name') || '').trim()
  if (!email || !password) return { error: 'Enter your email and password.' }
  if (password.length < 8) return { error: 'Password must be at least 8 characters.' }

  const problem = configProblem()
  if (problem) return { error: problem }

  let signedIn = false
  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    })
    if (error) {
      if (/fetch failed/i.test(error.message) || error.name === 'AuthRetryableFetchError') {
        return { error: friendlyAuthError(error) }
      }
      return { error: error.message }
    }
    // If email confirmation is disabled, the user is signed in immediately.
    const { data } = await supabase.auth.getUser()
    signedIn = Boolean(data.user)
  } catch (e) {
    return { error: friendlyAuthError(e) }
  }
  if (signedIn) redirect('/')
  return { error: 'Check your email to confirm your account, then sign in.' }
}
