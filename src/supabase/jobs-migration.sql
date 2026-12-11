-- HardHatHub construction jobs migration
-- Run once in the Supabase SQL Editor.

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  posted_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  company_name text not null check (char_length(company_name) between 2 and 120),
  trade text,
  location text not null,
  employment_type text not null default 'Full-time'
    check (employment_type in ('Full-time','Part-time','Contract','Temporary','Internship','Apprenticeship')),
  pay_range text,
  description text not null check (char_length(description) between 20 and 5000),
  contact_email text not null,
  apply_url text,
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);

create index if not exists jobs_created_at_idx on public.jobs (created_at desc);
create index if not exists jobs_status_idx on public.jobs (status);
alter table public.jobs enable row level security;

drop policy if exists "Anyone can view open jobs" on public.jobs;
create policy "Anyone can view open jobs" on public.jobs
for select to anon, authenticated using (status = 'open' or posted_by = auth.uid());

drop policy if exists "Signed in members can post jobs" on public.jobs;
create policy "Signed in members can post jobs" on public.jobs
for insert to authenticated with check (posted_by = auth.uid());

drop policy if exists "Posters can update their jobs" on public.jobs;
create policy "Posters can update their jobs" on public.jobs
for update to authenticated using (posted_by = auth.uid()) with check (posted_by = auth.uid());

drop policy if exists "Posters can delete their jobs" on public.jobs;
create policy "Posters can delete their jobs" on public.jobs
for delete to authenticated using (posted_by = auth.uid());

create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) between 10 and 2000),
  created_at timestamptz not null default now(),
  unique (job_id, applicant_id)
);

create index if not exists job_applications_job_id_idx on public.job_applications (job_id);
alter table public.job_applications enable row level security;

drop policy if exists "Applicants and job posters can view applications" on public.job_applications;
create policy "Applicants and job posters can view applications" on public.job_applications
for select to authenticated using (
  applicant_id = auth.uid()
  or exists (select 1 from public.jobs j where j.id = job_id and j.posted_by = auth.uid())
);

drop policy if exists "Members can apply to open jobs" on public.job_applications;
create policy "Members can apply to open jobs" on public.job_applications
for insert to authenticated with check (
  applicant_id = auth.uid()
  and exists (select 1 from public.jobs j where j.id = job_id and j.status = 'open')
);

grant select on public.jobs to anon, authenticated;
grant insert, update, delete on public.jobs to authenticated;
grant select, insert on public.job_applications to authenticated;
