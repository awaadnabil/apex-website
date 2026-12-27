'use client'
// APEX HQ · Katreen. Sign in with a magic link (Supabase Auth, owner only), then work the approval
// queue: every draft Katreen writes waits here until Approve publishes it through the Instagram Graph API.
import { useCallback, useEffect, useMemo, useState } from 'react'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://lsstkxtzttvdwetwehwm.supabase.co'
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'sb_publishable_lqKDzYag04rFB2UXyKLo5Q_ccYIP1_T'
const FN = `${SUPABASE_URL}/functions/v1/katreen-ig`
const STORE = 'apex-hq-session'

type Session = { access_token: string; refresh_token: string; expires_at: number }
type Item = {
  id: string; created_at: string; job: string; kind: string; status: string; title: string; body: string
  detail: Record<string, any>; media_url: string | null; context: string | null; error: string | null
}
type Run = { id: string; started_at: string; job: string; ok: boolean | null; items: number; error: string | null }

const JOBS: { id: string; label: string }[] = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'daily_stories', label: 'Stories' },
  { id: 'reel_briefs', label: 'Reel briefs' },
  { id: 'leaderboard_post', label: 'Spotlight post' },
  { id: 'weekly_plan', label: 'Week plan' },
]
const KIND_LABEL: Record<string, string> = {
  plan: 'Plan', post: 'Post', reel: 'Reel', carousel: 'Carousel', story: 'Story', comment_reply: 'Comment', dm_reply: 'DM',
}
const NEEDS_MEDIA = new Set(['post', 'reel', 'carousel', 'story'])

// ── session ──────────────────────────────────────────────────────────────────
function readSession(): Session | null {
  try { return JSON.parse(localStorage.getItem(STORE) ?? 'null') } catch { return null }
}
function saveSession(s: Session | null) {
  try { s ? localStorage.setItem(STORE, JSON.stringify(s)) : localStorage.removeItem(STORE) } catch { /* private mode */ }
}
async function refresh(s: Session): Promise<Session | null> {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }),
  })
  if (!r.ok) return null
  const d = await r.json()
  return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Math.floor(Date.now() / 1000) + d.expires_in }
}

function ago(iso: string) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`
}

export function HqApp() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    // Magic-link return: tokens arrive in the URL hash.
    const h = new URLSearchParams(window.location.hash.slice(1))
    if (h.get('access_token')) {
      const s = { access_token: h.get('access_token')!, refresh_token: h.get('refresh_token') ?? '', expires_at: Number(h.get('expires_at') ?? 0) }
      saveSession(s)
      history.replaceState(null, '', '/hq')
      setSession(s)
    } else {
      setSession(readSession())
    }
    setReady(true)
  }, [])

  if (!ready) return null
  return session ? <Console session={session} onSession={setSession} /> : <Login />
}

function Login() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    setState('sending')
    const r = await fetch(`${SUPABASE_URL}/auth/v1/otp?redirect_to=${encodeURIComponent(`${location.origin}/hq`)}`, {
      method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), create_user: false }),
    })
    setState(r.ok ? 'sent' : 'error')
  }
  return (
    <main className="hq-login">
      <form className="hq-login-card" onSubmit={send}>
        <div className="hq-brand"><div className="hq-mark"><span>A</span></div><div className="hq-title"><b>APEX HQ</b>Katreen · Instagram</div></div>
        <h1>Owner sign-in</h1>
        <p>{state === 'sent' ? 'Check your inbox and open the link on this device.' : 'A one-time link goes to your APEX account email.'}</p>
        {state !== 'sent' && (
          <>
            <input type="email" required autoComplete="email" placeholder="you@getapexmena.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="hq-btn primary" disabled={state === 'sending'}>{state === 'sending' ? 'Sending' : 'Send sign-in link'}</button>
          </>
        )}
        {state === 'error' && <p className="hq-error">That email isn't an APEX account, or sign-in links are paused. Try again.</p>}
      </form>
    </main>
  )
}

function Console({ session, onSession }: { session: Session; onSession: (s: Session | null) => void }) {
  const [tab, setTab] = useState<'pending' | 'published' | 'failed' | 'rejected'>('pending')
  const [items, setItems] = useState<Item[]>([])
  const [runs, setRuns] = useState<Run[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [data, setData] = useState<Record<string, any>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const call = useCallback(async (body: Record<string, unknown>) => {
    let s = session
    if (s.expires_at && s.expires_at - 60 < Date.now() / 1000) {
      const n = await refresh(s)
      if (!n) { saveSession(null); onSession(null); throw new Error('Signed out') }
      saveSession(n); onSession(n); s = n
    }
    const r = await fetch(FN, { method: 'POST', headers: { Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (r.status === 401) { saveSession(null); onSession(null); throw new Error('Not the APEX owner account') }
    if (!r.ok) throw new Error(d.error ?? `Error ${r.status}`)
    return d
  }, [session, onSession])

  const load = useCallback(async () => {
    const [l, st] = await Promise.all([call({ action: 'list', status: tab }), call({ action: 'stats' })])
    setItems(l.items ?? []); setRuns(l.runs ?? []); setCounts(st.counts ?? {}); setData(st.data ?? {})
  }, [call, tab])

  useEffect(() => { load().catch((e) => setToast(e.message)) }, [load])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3200); return () => clearTimeout(t) }, [toast])

  const runJob = async (job: string, label: string) => {
    setBusy(job)
    try {
      const r = await call({ action: 'run', job })
      setToast(r.ok ? `${label}: ${r.items} new draft${r.items === 1 ? '' : 's'}` : `${label} failed: ${r.error}`)
      await load()
    } catch (e: any) { setToast(e.message) } finally { setBusy(null) }
  }

  const topRider = useMemo(() => (data.weekly_top_riders ?? [])[0], [data])
  const lastRun = runs[0]

  return (
    <div className="hq-shell">
      <header className="hq-top">
        <div className="hq-brand">
          <div className="hq-mark"><span>A</span></div>
          <div className="hq-title"><b>Katreen · Instagram</b><span className="hq-pulse" />
            {lastRun ? `Last run ${ago(lastRun.started_at)} · ${lastRun.job.replace('_', ' ')}${lastRun.ok === false ? ' · failed' : ''}` : 'Waiting for first run'}
          </div>
        </div>
        <button className="hq-chip" onClick={() => { saveSession(null); onSession(null) }}>Sign out</button>
      </header>

      <section className="hq-stats">
        <div className="hq-stat accent"><div className="k mono">Awaiting you</div><div className="v">{counts.pending ?? 0}</div></div>
        <div className="hq-stat"><div className="k mono">Published</div><div className="v">{counts.published ?? 0}</div></div>
        <div className="hq-stat"><div className="k mono">New riders 7d</div><div className="v">{data.new_users_7d ?? '–'}</div></div>
        <div className="hq-stat"><div className="k mono">Spotlight #1</div><div className="v" style={{ fontSize: 20, marginTop: 12 }}>{topRider?.name ?? '–'}</div></div>
      </section>

      <div className="hq-bar">
        <div className="hq-tabs" role="group" aria-label="Queue">
          {(['pending', 'published', 'failed', 'rejected'] as const).map((t) => (
            <button key={t} className="hq-tab" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t === 'pending' ? 'To approve' : t[0].toUpperCase() + t.slice(1)}{t === 'failed' && counts.failed ? ` · ${counts.failed}` : ''}
            </button>
          ))}
        </div>
        <div className="hq-runs">
          {JOBS.map((j) => (
            <button key={j.id} className="hq-chip" data-busy={busy === j.id} disabled={!!busy} onClick={() => runJob(j.id, j.label)}>
              {busy === j.id ? `Writing ${j.label.toLowerCase()}` : `Run ${j.label.toLowerCase()}`}
            </button>
          ))}
        </div>
      </div>

      <section className="hq-grid">
        {items.length === 0 && (
          <div className="hq-empty"><b>{tab === 'pending' ? 'Nothing waiting' : 'Nothing here yet'}</b>
            {tab === 'pending' ? 'Katreen drafts on schedule: inbox every 2 hours, stories at 08:00, the week plan and Spotlight on Sunday.' : ''}</div>
        )}
        {items.map((it) => <Card key={it.id} item={it} tab={tab} call={call} onDone={(msg) => { setToast(msg); load() }} />)}
      </section>

      {toast && <div className="hq-toast" role="status">{toast}</div>}
    </div>
  )
}

function Card({ item, tab, call, onDone }: { item: Item; tab: string; call: (b: Record<string, unknown>) => Promise<any>; onDone: (m: string) => void }) {
  const [body, setBody] = useState(item.body)
  const [media, setMedia] = useState(item.media_url ?? '')
  const [editing, setEditing] = useState(false)
  const [working, setWorking] = useState(false)
  const [err, setErr] = useState(item.error)
  const d = item.detail ?? {}
  const needsMedia = NEEDS_MEDIA.has(item.kind)
  const canAct = tab === 'pending' || tab === 'failed'

  const save = async () => {
    await call({ action: 'edit', id: item.id, body, media_url: media })
    setEditing(false)
  }
  const approve = async () => {
    setWorking(true); setErr(null)
    try {
      if (body !== item.body || media !== (item.media_url ?? '')) await call({ action: 'edit', id: item.id, body, media_url: media })
      await call({ action: 'approve', id: item.id })
      onDone(item.kind === 'plan' ? 'Plan approved' : 'Published to Instagram')
    } catch (e: any) { setErr(e.message) } finally { setWorking(false) }
  }
  const reject = async () => { setWorking(true); await call({ action: 'reject', id: item.id }); onDone('Rejected') }

  return (
    <article className="hq-card">
      <div className="hq-card-head">
        <span className="hq-kind mono" data-k={item.kind}>{KIND_LABEL[item.kind] ?? item.kind}</span>
        <span className="hq-time mono">{ago(item.created_at)}</span>
      </div>
      <h3>{item.title}</h3>
      {item.context && <div className="hq-context">{item.context}</div>}

      {editing
        ? <textarea className="hq-body" style={{ width: '100%', minHeight: 160, outline: '1px solid #00c8c8', border: 0, borderRadius: 10, padding: 8, background: '#0b0c0d', color: 'inherit', font: 'inherit' }}
            value={body} onChange={(e) => setBody(e.target.value)} />
        : <div className="hq-body">{body || <span style={{ opacity: .5 }}>No text</span>}</div>}
      {d.ar && <div className="hq-ar" lang="ar">{d.ar}</div>}

      <Detail kind={item.kind} d={d} />

      {canAct && needsMedia && (
        <div className="hq-media">
          <input placeholder="Public image or video URL (needed to publish)" value={media} onChange={(e) => setMedia(e.target.value)} />
        </div>
      )}
      {err && <div className="hq-error">{err}</div>}

      {canAct && (
        <div className="hq-actions">
          <button className="hq-btn primary" disabled={working || (needsMedia && !media)} onClick={approve}>
            {working ? 'Working' : item.kind === 'plan' ? 'Approve plan' : needsMedia && !media ? 'Add media to publish' : 'Approve & publish'}
          </button>
          <button className="hq-btn ghost" disabled={working} onClick={() => (editing ? save() : setEditing(true))}>{editing ? 'Save' : 'Edit'}</button>
          <button className="hq-btn danger" disabled={working} onClick={reject}>Reject</button>
        </div>
      )}
    </article>
  )
}

function Detail({ kind, d }: { kind: string; d: Record<string, any> }) {
  if (kind === 'reel' && (d.hooks || d.beats || d.shot_list)) {
    return (
      <details className="hq-detail"><summary>Hooks, beats and shots</summary>
        {d.hook && <p>Hook: {d.hook}</p>}
        {d.hooks && <ol>{d.hooks.map((h: any, i: number) => <li key={i}>{h.line} <span className="mono">· {h.formula} · {h.score}</span></li>)}</ol>}
        {d.beats && <ul>{d.beats.map((b: any, i: number) => <li key={i}><span className="mono">{b.t}</span> {b.shot}{b.text ? ` · "${b.text}"` : ''}</li>)}</ul>}
        {d.shot_list && <ul>{d.shot_list.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>}
      </details>
    )
  }
  if (kind === 'carousel' && d.slides) {
    return <details className="hq-detail"><summary>{d.slides.length} slides</summary><ol>{d.slides.map((s: any, i: number) => <li key={i}><b>{s.headline}</b>{s.sub ? ` · ${s.sub}` : ''}</li>)}</ol></details>
  }
  if (kind === 'story' && (d.visual || d.sticker)) {
    return <div className="hq-detail">{d.visual}{d.sticker ? ` · Sticker: ${d.sticker}` : ''}</div>
  }
  if (kind === 'plan' && d.posts) {
    return <details className="hq-detail" open><summary>The week</summary><ul>{d.posts.map((p: any, i: number) => <li key={i}><span className="mono">{p.day} {p.time}</span> {p.format} · {p.title}</li>)}</ul></details>
  }
  return null
}
