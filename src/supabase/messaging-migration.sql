-- HAMMER direct messaging
-- Run this migration in the Supabase SQL Editor for project xvrgdjqigbhslbqvbcmn.

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint direct_messages_no_self_message check (sender_id <> recipient_id)
);

create index if not exists direct_messages_sender_created_idx
  on public.direct_messages (sender_id, created_at desc);
create index if not exists direct_messages_recipient_created_idx
  on public.direct_messages (recipient_id, created_at desc);

alter table public.direct_messages enable row level security;

drop policy if exists "Participants can read direct messages" on public.direct_messages;
create policy "Participants can read direct messages"
  on public.direct_messages for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

drop policy if exists "Users can send direct messages" on public.direct_messages;
create policy "Users can send direct messages"
  on public.direct_messages for insert to authenticated
  with check (auth.uid() = sender_id and sender_id <> recipient_id);

drop policy if exists "Recipients can mark direct messages read" on public.direct_messages;
create policy "Recipients can mark direct messages read"
  on public.direct_messages for update to authenticated
  using (auth.uid() = recipient_id)
  with check (auth.uid() = recipient_id);

revoke all on public.direct_messages from anon;
revoke all on public.direct_messages from authenticated;
grant select, insert on public.direct_messages to authenticated;
grant update (read_at) on public.direct_messages to authenticated;

 
-- HAMMER professional connection requests
create table if not exists public.connection_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connection_requests_no_self check (requester_id <> recipient_id),
  constraint connection_requests_unique_pair unique (requester_id, recipient_id)
);
create index if not exists connection_requests_recipient_status_idx
  on public.connection_requests (recipient_id, status, created_at desc);
create index if not exists connection_requests_requester_status_idx
  on public.connection_requests (requester_id, status, created_at desc);

alter table public.connection_requests enable row level security;
drop policy if exists "Participants can view connection requests" on public.connection_requests;
create policy "Participants can view connection requests"
  on public.connection_requests for select to authenticated
  using (auth.uid() = requester_id or auth.uid() = recipient_id);
drop policy if exists "Users can request connections" on public.connection_requests;
create policy "Users can request connections"
  on public.connection_requests for insert to authenticated
  with check (auth.uid() = requester_id and requester_id <> recipient_id and status = 'pending');
drop policy if exists "Recipients can respond to connection requests" on public.connection_requests;
create policy "Recipients can respond to connection requests"
  on public.connection_requests for update to authenticated
  using (auth.uid() = recipient_id)
  with check (auth.uid() = recipient_id and status in ('accepted','declined'));

revoke all on public.connection_requests from anon;
revoke all on public.connection_requests from authenticated;
grant select, insert on public.connection_requests to authenticated;
grant update (status, updated_at) on public.connection_requests to authenticated;
