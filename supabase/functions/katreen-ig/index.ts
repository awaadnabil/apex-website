// katreen-ig — Katreen's Instagram department.
//
// Two kinds of caller:
//  1. pg_cron (header x-katreen-cron = KATREEN_CRON_SECRET): { action: 'run', job } drafts new items.
//  2. The HQ page at getapexmena.com/hq, signed in as the owner (Supabase Auth bearer token):
//     list | run | approve | reject | edit | stats.
// Nothing is ever published without the owner's Approve. Publishing uses the official
// Instagram Graph API only (no scraping, no unofficial automation).
//
// Secrets (supabase secrets set …):
//   ANTHROPIC_API_KEY, KATREEN_CRON_SECRET, IG_USER_ID, IG_ACCESS_TOKEN,
//   optional: IG_PAGE_ID (needed for DMs), KATREEN_MODEL, KATREEN_OWNER_ID
// Deploy: supabase functions deploy katreen-ig --no-verify-jwt   (the function checks auth itself)

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { PLAYBOOKS } from './playbooks.ts';

const GRAPH = 'https://graph.facebook.com/v23.0';
const OWNER_ID = Deno.env.get('KATREEN_OWNER_ID') ?? '816021a5-94c3-4a6d-bde4-2193281712ba';
const MODEL = Deno.env.get('KATREEN_MODEL') ?? 'claude-sonnet-5-6';
const JOBS = ['weekly_plan', 'leaderboard_post', 'daily_stories', 'inbox', 'reel_briefs'] as const;
type Job = (typeof JOBS)[number];

const CORS = {
  'Access-Control-Allow-Origin': 'https://getapexmena.com',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0 && a.length > 0;
}

// ── APEX brand brief: every prompt starts here ──────────────────────────────
const BRAND = `You are Katreen, the AI COO of APEX, running its Instagram department.
APEX is the GCC's motor community app (Dubai-based): group rides, FLY live tracking, XP and the Weekly Spotlight (top 3),
the Market (bikes, cars, parts, gear), APEX Card perks at partner dealers and Ride Stops. iOS on the App Store, Android APK at getapexmena.com/download.
Tiers: "APEX Riders" are free users; "APEX Members" pay AED 49/month or AED 399/year. Never write any other price. Never print partner fee percentages.
Voice: extreme, exotic, adult, confident, short. No emojis, ever. No em dashes. No hype words like "game-changer", "elevate", "unleash".
Reel format: cinematic ride footage, no face on camera, designed motion graphics, voiceover only when needed.
Audience: riders and drivers in the GCC, 22-45, premium bikes and cars, reading English and Arabic.
Goal: app installs first, then partners (clubs, dealers, Ride Stops) messaging to partner.
Use ONLY the numbers given in DATA. If a number is missing, write around it; never invent stats, names or results.
Where Arabic helps, add an "ar" field with a natural Gulf-friendly Arabic version.`;

// ── Text clean-up (port of ig-human's deterministic pass) ───────────────────
function humanize(s: string): string {
  return s
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/\s*\u2014\s*/g, ', ')
    .replace(/\u2013/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

// ── Claude ───────────────────────────────────────────────────────────────────
async function claude(playbooks: string[], task: string): Promise<any> {
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
  const system = [
    BRAND,
    ...playbooks.map((p) => `\n\n<playbook name="${p}">\n${PLAYBOOKS[p] ?? ''}\n</playbook>`),
    `\n\nThe playbooks mention helper scripts (hookscore.py, beats.py, caption.py, humanize.py). You cannot run them here: apply their rules yourself and report your own scores.
Reply with ONE JSON object only, no prose, no code fences.`,
  ].join('');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 8000, system, messages: [{ role: 'user', content: task }] }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const out = await res.json();
  const text: string = (out.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('Claude returned no JSON');
  return JSON.parse(text.slice(start, end + 1));
}

// ── Instagram Graph API ──────────────────────────────────────────────────────
function igEnv() {
  const user = Deno.env.get('IG_USER_ID'), token = Deno.env.get('IG_ACCESS_TOKEN');
  if (!user || !token) throw new Error('IG_USER_ID / IG_ACCESS_TOKEN are not set');
  return { user, token, page: Deno.env.get('IG_PAGE_ID') ?? null };
}
async function graph(path: string, init?: { method?: string; params?: Record<string, string>; body?: unknown }) {
  const { token } = igEnv();
  const url = new URL(`${GRAPH}/${path}`);
  for (const [k, v] of Object.entries(init?.params ?? {})) url.searchParams.set(k, v);
  url.searchParams.set('access_token', token);
  const res = await fetch(url, {
    method: init?.method ?? 'GET',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Instagram: ${data.error?.message ?? res.status}`);
  return data;
}

async function waitForContainer(id: string) {
  for (let i = 0; i < 40; i++) {
    const s = await graph(id, { params: { fields: 'status_code' } });
    if (s.status_code === 'FINISHED') return;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram processing ${s.status_code}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('Instagram processing timed out; try Approve again in a minute');
}

async function publish(item: any): Promise<string> {
  const { user, page } = igEnv();
  const text = humanize(item.body);
  switch (item.kind) {
    case 'comment_reply': {
      const r = await graph(`${item.target_id}/replies`, { method: 'POST', params: { message: text } });
      return r.id;
    }
    case 'dm_reply': {
      if (!page) throw new Error('IG_PAGE_ID is not set, so DMs cannot be sent');
      const r = await graph(`${page}/messages`, { method: 'POST', body: { recipient: { id: item.target_id }, message: { text } } });
      return r.message_id ?? 'sent';
    }
    case 'post':
    case 'carousel':
    case 'reel':
    case 'story': {
      if (!item.media_url) throw new Error('Add a public image or video URL before approving this one');
      const isVideo = /\.(mp4|mov)(\?|$)/i.test(item.media_url);
      const params: Record<string, string> = {};
      if (item.kind === 'story') {
        params.media_type = 'STORIES';
        params[isVideo ? 'video_url' : 'image_url'] = item.media_url;
      } else if (item.kind === 'reel' || isVideo) {
        params.media_type = 'REELS';
        params.video_url = item.media_url;
        params.caption = text;
      } else {
        params.image_url = item.media_url;
        params.caption = text;
      }
      const c = await graph(`${user}/media`, { method: 'POST', params });
      await waitForContainer(c.id);
      const p = await graph(`${user}/media_publish`, { method: 'POST', params: { creation_id: c.id } });
      return p.id;
    }
    default:
      throw new Error(`"${item.kind}" items are plans; mark them done instead of publishing`);
  }
}

// ── APEX data (read-only, service role) ─────────────────────────────────────
async function apexData(db: SupabaseClient) {
  const data: Record<string, unknown> = { generated_at_dubai: new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 16) };
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  const nextWeek = new Date(Date.now() + 7 * 864e5).toISOString();
  const tryIt = async (k: string, fn: () => Promise<unknown>) => {
    try { data[k] = await fn(); } catch { /* missing data is left out, never guessed */ }
  };
  for (const cat of ['riders', 'clubs', 'routes']) {
    await tryIt(`weekly_top_${cat}`, async () => {
      const { data: rows, error } = await db.rpc('leaderboard_rows', { p_category: cat, p_scope: 'week', p_week_start: null, p_limit: 3 });
      if (error) throw error;
      return (rows ?? []).map((r: any) => ({ rank: r.rank, name: r.display_name, metric: r.metric, label: r.metric_label }));
    });
  }
  await tryIt('total_users', async () => (await db.from('users').select('id', { count: 'exact', head: true })).count);
  await tryIt('new_users_7d', async () => (await db.from('users').select('id', { count: 'exact', head: true }).gte('created_at', weekAgo)).count);
  await tryIt('upcoming_rides_7d', async () => {
    const { data: rows, error } = await db.from('drives').select('title, date_time, meeting_point, destination_name')
      .gte('date_time', new Date().toISOString()).lte('date_time', nextWeek).order('date_time').limit(8);
    if (error) throw error;
    return rows;
  });
  return data;
}

async function recentTitles(db: SupabaseClient) {
  const { data } = await db.from('katreen_ig_items').select('title').gte('created_at', new Date(Date.now() - 14 * 864e5).toISOString()).limit(60);
  return (data ?? []).map((r) => r.title);
}

type Draft = { job: Job; kind: string; title: string; body: string; detail?: unknown; target_id?: string; context?: string; scheduled_for?: string };

// ── Jobs ─────────────────────────────────────────────────────────────────────
async function runJob(db: SupabaseClient, job: Job): Promise<Draft[]> {
  const data = await apexData(db);
  const avoid = await recentTitles(db);
  const base = `DATA:\n${JSON.stringify(data, null, 1)}\n\nAlready drafted in the last 14 days (do not repeat): ${JSON.stringify(avoid)}\n\n`;

  if (job === 'weekly_plan') {
    const r = await claude(['ig-plan', 'ig-reel', 'ig-carousel', 'ig-caption', 'ig-human'],
      base + `Plan APEX's Instagram week (Sunday to Saturday, Dubai time). Build it around the Weekly Spotlight leaderboard, upcoming rides and Ride Stops.
Return {"plan_summary": string, "posts": [{"day": "Mon", "time": "19:30", "format": "reel"|"carousel"|"post", "title": string, "hook": string, "caption": string, "ar": string, "on_screen_text": [string], "shot_list": [string], "why": string}]} with 3 to 5 posts.`);
    const items: Draft[] = [{ job, kind: 'plan', title: 'Week plan', body: humanize(r.plan_summary ?? ''), detail: r }];
    for (const p of r.posts ?? []) {
      items.push({ job, kind: p.format === 'carousel' ? 'carousel' : p.format === 'reel' ? 'reel' : 'post', title: `${p.day} · ${p.title}`, body: humanize(p.caption ?? ''), detail: p });
    }
    return items;
  }

  if (job === 'leaderboard_post') {
    const r = await claude(['ig-carousel', 'ig-caption', 'ig-human'],
      base + `Write this week's Weekly Spotlight carousel from weekly_top_riders, weekly_top_clubs and weekly_top_routes. Use only those names and numbers.
Return {"title": string, "caption": string, "ar": string, "slides": [{"n": number, "headline": string, "sub": string}], "hashtags": [string]}. 5 to 7 slides, 1080x1350.`);
    return [{ job, kind: 'carousel', title: r.title ?? 'Weekly Spotlight', body: humanize(r.caption ?? ''), detail: r }];
  }

  if (job === 'daily_stories') {
    const r = await claude(['ig-story', 'ig-human'],
      base + `Write today's APEX story sequence: 4 to 6 frames, using rides, the leaderboard countdown, a poll ("which tribe?" style) and one frame that moves people to DM or download.
Return {"title": string, "frames": [{"n": number, "visual": string, "text": string, "ar": string, "sticker": string|null}]}.`);
    return (r.frames ?? []).map((f: any) => ({
      job, kind: 'story', title: `${r.title ?? 'Stories'} · ${f.n}`, body: humanize(f.text ?? ''), detail: f,
    }));
  }

  if (job === 'reel_briefs') {
    const r = await claude(['ig-reel', 'ig-caption', 'ig-human'],
      base + `Write 2 reel briefs for APEX in the house format (cinematic ride footage, no face, motion graphics). Make them shootable from typical ride footage.
Return {"reels": [{"title": string, "hooks": [{"line": string, "formula": string, "score": number}], "script": string, "on_screen_text": [string], "beats": [{"t": string, "shot": string, "text": string}], "caption": string, "ar": string}]}.`);
    return (r.reels ?? []).map((x: any) => ({ job, kind: 'reel', title: x.title, body: humanize(x.caption ?? ''), detail: x }));
  }

  // inbox: comments on recent posts + DMs, one draft reply each
  const { user, page } = igEnv();
  const me = await graph(user, { params: { fields: 'username' } });
  const inbound: { kind: string; target_id: string; context: string }[] = [];
  const media = await graph(`${user}/media`, { params: { fields: 'id,caption,comments_count', limit: '12' } });
  for (const m of media.data ?? []) {
    if (!m.comments_count) continue;
    const cs = await graph(`${m.id}/comments`, { params: { fields: 'id,text,username,timestamp,replies{username}', limit: '30' } });
    for (const c of cs.data ?? []) {
      if (c.username === me.username) continue;
      if ((c.replies?.data ?? []).some((r: any) => r.username === me.username)) continue;
      inbound.push({ kind: 'comment_reply', target_id: c.id, context: `@${c.username} on "${(m.caption ?? '').slice(0, 80)}": ${c.text}` });
    }
  }
  if (page) {
    const conv = await graph(`${page}/conversations`, { params: { platform: 'instagram', fields: 'messages.limit(1){message,from,created_time}', limit: '20' } });
    for (const c of conv.data ?? []) {
      const last = c.messages?.data?.[0];
      if (!last || last.from?.username === me.username) continue;
      // Meta only allows replies within 24 hours of the person's last message.
      if (Date.now() - Date.parse(last.created_time) > 23 * 3600e3) continue;
      inbound.push({ kind: 'dm_reply', target_id: last.from.id, context: `DM from @${last.from.username}: ${last.message}` });
    }
  }
  const { data: done } = await db.from('katreen_ig_items').select('kind,target_id,context').not('target_id', 'is', null);
  const seen = new Set((done ?? []).map((d) => `${d.kind}:${d.target_id}:${d.context}`));
  const fresh = inbound.filter((i) => !seen.has(`${i.kind}:${i.target_id}:${i.context}`)).slice(0, 25);
  if (!fresh.length) return [];
  const r = await claude(['ig-reply', 'ig-dm', 'ig-human'],
    base + `Sort and reply to these inbound messages. Skip spam and bots (reply null). Leads and partner enquiries come first.
INBOUND: ${JSON.stringify(fresh.map((f, i) => ({ i, kind: f.kind, text: f.context })))}
Return {"replies": [{"i": number, "priority": "lead"|"fan"|"question"|"critic"|"spam", "reply": string|null}]}.`);
  const out: Draft[] = [];
  for (const x of r.replies ?? []) {
    const f = fresh[x.i];
    if (!f || !x.reply) continue;
    out.push({ job, kind: f.kind, title: `${x.priority ?? 'reply'} · ${f.context.split(':')[0]}`, body: humanize(x.reply), target_id: f.target_id, context: f.context, detail: { priority: x.priority } });
  }
  return out;
}

async function run(db: SupabaseClient, job: Job) {
  const { data: runRow } = await db.from('katreen_ig_runs').insert({ job }).select('id').single();
  try {
    const drafts = await runJob(db, job);
    if (drafts.length) {
      // Inbox duplicates are already filtered in runJob (same kind + target + message text).
      const { error } = await db.from('katreen_ig_items').insert(drafts);
      if (error) throw error;
    }
    await db.from('katreen_ig_runs').update({ ok: true, items: drafts.length }).eq('id', runRow?.id);
    return { ok: true, items: drafts.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.from('katreen_ig_runs').update({ ok: false, error: msg.slice(0, 500) }).eq('id', runRow?.id);
    return { ok: false, error: msg };
  }
}

// ── HTTP ─────────────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  let body: any;
  try { body = await req.json(); } catch { return json(400, { error: 'bad_json' }); }

  // Cron path
  const cron = req.headers.get('x-katreen-cron');
  if (cron !== null) {
    if (!safeEqual(cron, Deno.env.get('KATREEN_CRON_SECRET') ?? '')) return json(401, { error: 'auth' });
    if (body.action !== 'run' || !JOBS.includes(body.job)) return json(400, { error: 'bad_job' });
    return json(200, await run(db, body.job));
  }

  // Owner path: only the APEX owner's signed-in session gets in.
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await db.auth.getUser(token);
  if (!auth?.user || auth.user.id !== OWNER_ID) return json(401, { error: 'auth' });

  switch (body.action) {
    case 'list': {
      const status = ['pending', 'approved', 'published', 'rejected', 'failed'].includes(body.status) ? body.status : 'pending';
      const { data, error } = await db.from('katreen_ig_items').select('*').eq('status', status).order('created_at', { ascending: false }).limit(100);
      if (error) return json(500, { error: error.message });
      const { data: runs } = await db.from('katreen_ig_runs').select('*').order('started_at', { ascending: false }).limit(10);
      return json(200, { items: data, runs });
    }
    case 'stats': {
      const counts: Record<string, number> = {};
      for (const s of ['pending', 'published', 'rejected', 'failed']) {
        const { count } = await db.from('katreen_ig_items').select('id', { count: 'exact', head: true }).eq('status', s);
        counts[s] = count ?? 0;
      }
      return json(200, { counts, data: await apexData(db) });
    }
    case 'run':
      if (!JOBS.includes(body.job)) return json(400, { error: 'bad_job' });
      return json(200, await run(db, body.job));
    case 'edit': {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.body === 'string') patch.body = body.body.slice(0, 2200);
      if (typeof body.media_url === 'string') patch.media_url = body.media_url.trim() || null;
      const { error } = await db.from('katreen_ig_items').update(patch).eq('id', body.id).in('status', ['pending', 'failed']);
      return error ? json(500, { error: error.message }) : json(200, { ok: true });
    }
    case 'reject': {
      const { error } = await db.from('katreen_ig_items').update({ status: 'rejected', updated_at: new Date().toISOString() }).eq('id', body.id);
      return error ? json(500, { error: error.message }) : json(200, { ok: true });
    }
    case 'approve': {
      const { data: item } = await db.from('katreen_ig_items').select('*').eq('id', body.id).single();
      if (!item || !['pending', 'failed'].includes(item.status)) return json(409, { error: 'not_pending' });
      if (item.kind === 'plan') {
        await db.from('katreen_ig_items').update({ status: 'approved', updated_at: new Date().toISOString() }).eq('id', item.id);
        return json(200, { ok: true });
      }
      try {
        const id = await publish(item);
        await db.from('katreen_ig_items').update({ status: 'published', ig_media_id: id, error: null, updated_at: new Date().toISOString() }).eq('id', item.id);
        return json(200, { ok: true, id });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await db.from('katreen_ig_items').update({ status: 'failed', error: msg.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', item.id);
        return json(502, { error: msg });
      }
    }
    default:
      return json(400, { error: 'bad_action' });
  }
});
