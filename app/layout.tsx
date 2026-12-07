import type { Metadata, Viewport } from 'next'
import { cookies } from 'next/headers'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import { Toaster } from 'react-hot-toast'
import MotionProvider from '@/components/MotionProvider'
import './globals.css'
import './workspace.css'
import './operations-depth.css'
import './motion.css'
// Last, so its @media print rules win over any page stylesheet's.
import './print.css'

export const metadata: Metadata = {
  title: 'Absolute Comfort Travel · Operations',
  description: 'Bookings, fleet, fuel and finance for Absolute Comfort Travel.',
  appleWebApp: { capable: true, title: 'Absolute', statusBarStyle: 'default' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Phone status bar and installed-app title bar follow the theme.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F3F5FA' },
    { media: '(prefers-color-scheme: dark)', color: '#101624' },
  ],
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get('theme')?.value === 'dark' ? 'dark' : 'light'
  return (
    <html lang="en" data-theme={theme} className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <MotionProvider />
        {children}
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              fontFamily: 'var(--font-geist-sans), sans-serif',
              fontSize: '13px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--surface)',
              color: 'var(--ink)',
              border: '1px solid var(--border-med)',
              boxShadow: 'var(--shadow-md)',
            },
          }}
        />
      </body>
    </html>
  )
}
