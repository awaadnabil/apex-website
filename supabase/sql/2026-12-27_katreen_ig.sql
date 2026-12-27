-- Katreen · Instagram department (HQ approval queue)
-- Run once in the Supabase SQL Editor. Tables have RLS on and NO policies: only the
-- katreen-ig edge function (service role) reads or writes them. The HQ page talks to
-- the function with the owner's signed-in session, never to the tables directly.

create table if not exists public.katreen_ig_items (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  job           text not null,              -- weekly_plan | leaderboard_post | daily_stories | inbox | reel_briefs
  kind          text not null,              -- plan | post | reel | carousel | story | comment_reply | dm_reply
  status        text not null default 'pending'
                check (status in ('pending','approved','published','rejected','failed')),
  title         text not null,
  body          text not null default '',   -- caption / script / reply text (editable in HQ)
  detail        jsonb not null default '{}',-- hooks, beat sheet, story frames, hashtags, scores
  media_url     text,                       -- public image/video URL; needed to publish posts, reels and stories
  target_id     text,                       -- IG comment id (comment_reply) or IGSID (dm_reply)
  context       text,                       -- the comment / DM being answered, shown in HQ
  scheduled_for timestamptz,
  ig_media_id   text,                       -- set once published
  error         text
);

create index if not exists katreen_ig_items_status_idx on public.katreen_ig_items (status, created_at desc);
create index if not exists katreen_ig_items_target_idx on public.katreen_ig_items (kind, target_id) where target_id is not null;

create table if not exists public.katreen_ig_runs (
  id          uuid primary key default gen_random_uuid(),
  started_at  timestamptz not null default now(),
  job         text not null,
  ok          boolean,
  items       int not null default 0,
  error       text
);

alter table public.katreen_ig_items enable row level security;
alter table public.katreen_ig_runs  enable row level security;

-- ── Schedules (Dubai time = UTC+4) ─────────────────────────────────────────────
-- Needs the pg_cron and pg_net extensions (Database → Extensions) and two Vault secrets:
--   select vault.create_secret('https://lsstkxtzttvdwetwehwm.supabase.co/functions/v1/katreen-ig', 'katreen_ig_url');
--   select vault.create_secret('<same value as KATREEN_CRON_SECRET>', 'katreen_cron_secret');

create or replace function public.katreen_ig_kick(job text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'katreen_ig_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-katreen-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'katreen_cron_secret')),
    body    := jsonb_build_object('action', 'run', 'job', job),
    timeout_milliseconds := 150000);
end $$;
revoke all on function public.katreen_ig_kick(text) from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname like 'katreen-ig-%';
select cron.schedule('katreen-ig-weekly-plan', '0 5 * * 0',  $$select public.katreen_ig_kick('weekly_plan')$$);      -- Sun 09:00
select cron.schedule('katreen-ig-leaderboard', '30 5 * * 0', $$select public.katreen_ig_kick('leaderboard_post')$$); -- Sun 09:30
select cron.schedule('katreen-ig-reel-briefs', '0 6 * * 0,3', $$select public.katreen_ig_kick('reel_briefs')$$);     -- Sun & Wed 10:00
select cron.schedule('katreen-ig-stories',     '0 4 * * *',  $$select public.katreen_ig_kick('daily_stories')$$);    -- daily 08:00
select cron.schedule('katreen-ig-inbox',       '0 */2 * * *', $$select public.katreen_ig_kick('inbox')$$);          -- every 2 hours
