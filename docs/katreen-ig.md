# Katreen · Instagram (APEX HQ)

Private control room at **getapexmena.com/hq**. Katreen drafts Instagram work on a schedule; nothing posts until you tap **Approve**. Publishing uses the official Instagram Graph API.

| Job | When (Dubai) | Output |
| --- | --- | --- |
| inbox | every 2 h | draft replies to new comments and DMs (DMs only within Meta's 24 h window) |
| daily_stories | 08:00 | 4–6 story frames |
| reel_briefs | Sun & Wed 10:00 | 2 reel briefs (hooks, beats, caption) for the reel maker |
| weekly_plan | Sun 09:00 | week plan + post drafts |
| leaderboard_post | Sun 09:30 | Weekly Spotlight carousel from `leaderboard_rows` |

Playbooks: the 13 ig-* skills (MIT), bundled in `supabase/functions/katreen-ig/playbooks.ts`.

## One-time setup (owner)
1. SQL Editor: enable `pg_cron`, `pg_net`; run `supabase/sql/2026-12-27_katreen_ig.sql` (create the two Vault secrets first, see top of file).
2. Secrets: `supabase secrets set ANTHROPIC_API_KEY=… KATREEN_CRON_SECRET=… IG_USER_ID=… IG_ACCESS_TOKEN=… IG_PAGE_ID=…`
3. Deploy: `supabase functions deploy katreen-ig --no-verify-jwt`
4. Auth → URL Configuration → Redirect URLs: add `https://getapexmena.com/hq`.
5. Open /hq, sign in with your APEX account email.

Posts, reels, stories and carousels need a public media URL before Approve (Instagram API rule). Carousels currently publish their cover image; full multi-slide upload is a follow-up.
