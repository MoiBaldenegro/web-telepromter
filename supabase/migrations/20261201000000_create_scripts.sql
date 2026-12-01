create table public.scripts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120 and btrim(title) <> ''),
  body text not null check (body ~ '[^[:space:]]'),
  format text not null check (format in ('markdown', 'text')),
  status text not null default 'pending' check (status in ('pending', 'recorded')),
  created_at timestamptz not null default now()
);

create index scripts_owner_created_idx on public.scripts (user_id, created_at desc, id desc);

alter table public.scripts enable row level security;

revoke all on public.scripts from public, anon, authenticated;
grant select on public.scripts to authenticated;
grant insert (id, title, body, format) on public.scripts to authenticated;
grant update (id, title, body, format, status) on public.scripts to authenticated;

create policy scripts_read_own on public.scripts for select to authenticated
  using ((select auth.uid()) = user_id);
create policy scripts_insert_own on public.scripts for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy scripts_update_own on public.scripts for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
