alter table public.scripts
  add column video_type text check (video_type in ('short', 'long'));

grant insert (video_type), update (video_type) on public.scripts to authenticated;
