-- Run once in Supabase > SQL Editor (after supabase_appointment.sql)
create table if not exists admin_viewed (
  objectid text primary key,
  viewed_at timestamptz not null default now()
);
alter table admin_viewed enable row level security;
create policy "admin_viewed_access" on admin_viewed for all to anon using (true) with check (true);

-- Everything that already exists counts as viewed, so badges start at zero
insert into admin_viewed (objectid)
select objectid::text from field_report_order
union
select objectid::text from appointment
on conflict (objectid) do nothing;
