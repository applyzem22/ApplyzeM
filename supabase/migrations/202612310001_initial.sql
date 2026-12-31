-- ApplyzeM user-owned cloud workspace.
-- Run in Supabase SQL Editor. RLS is enabled and every row is scoped to auth.uid().
create table if not exists public.user_workspace (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profile jsonb not null default '{}'::jsonb,
  applications jsonb not null default '[]'::jsonb,
  job_alert jsonb,
  updated_at timestamptz not null default now(),
  constraint profile_is_object check (jsonb_typeof(profile) = 'object'),
  constraint applications_is_array check (jsonb_typeof(applications) = 'array')
);
alter table public.user_workspace enable row level security;
revoke all on table public.user_workspace from anon;
grant select, insert, update, delete on table public.user_workspace to authenticated;
drop policy if exists "Users can read own workspace" on public.user_workspace;
create policy "Users can read own workspace" on public.user_workspace for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users can create own workspace" on public.user_workspace;
create policy "Users can create own workspace" on public.user_workspace for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can update own workspace" on public.user_workspace;
create policy "Users can update own workspace" on public.user_workspace for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users can delete own workspace" on public.user_workspace;
create policy "Users can delete own workspace" on public.user_workspace for delete to authenticated using (auth.uid() = user_id);
