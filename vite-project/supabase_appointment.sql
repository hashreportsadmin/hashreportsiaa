-- Run once in Supabase > SQL Editor
create table if not exists appointment (
  objectid text primary key,
  objectdata jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table appointment enable row level security;
-- Open access for the anon key, which this app uses for everything
create policy "appointment_access" on appointment for all to anon using (true) with check (true);
