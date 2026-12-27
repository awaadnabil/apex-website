// APEX HQ: the owner's private control room. Its own <html> shell (no kit theatre, no analytics),
// never indexed. Everything on it is gated by the katreen-ig edge function, which only answers the
// owner's signed-in Supabase session.
import type { Metadata, Viewport } from 'next'
import { dmMono, outfit } from '@/lib/site/fonts'
import './hq.css'

export const metadata: Metadata = {
  title: 'APEX HQ · Katreen',
  robots: { index: false, follow: false },
}
export const viewport: Viewport = { themeColor: '#080808', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default function HqLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${outfit.variable} ${dmMono.variable}`}>
      <body className="hq">{children}</body>
    </html>
  )
}
