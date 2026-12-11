-- Hammer Communities: groups, memberships, and in-community discussions
create extension if not exists pgcrypto;

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 70),
  slug text not null unique,
  description text not null check (char_length(description) between 5 and 400),
  category text not null default 'General',
  location text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.community_memberships (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member','admin')),
  created_at timestamptz not null default now(),
  unique (community_id,user_id)
);

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now()
);

create index if not exists communities_category_idx on public.communities(category);
create index if not exists community_memberships_user_idx on public.community_memberships(user_id);
create index if not exists community_posts_community_created_idx on public.community_posts(community_id,created_at desc);

alter table public.communities enable row level security;
alter table public.community_memberships enable row level security;
alter table public.community_posts enable row level security;

drop policy if exists "Communities are publicly readable" on public.communities;
create policy "Communities are publicly readable" on public.communities for select using (true);
drop policy if exists "Authenticated users can create communities" on public.communities;
create policy "Authenticated users can create communities" on public.communities for insert to authenticated with check (auth.uid() = created_by);
drop policy if exists "Creators can update their communities" on public.communities;
create policy "Creators can update their communities" on public.communities for update to authenticated using (auth.uid() = created_by) with check (auth.uid() = created_by);
drop policy if exists "Creators can delete their communities" on public.communities;
create policy "Creators can delete their communities" on public.communities for delete to authenticated using (auth.uid() = created_by);

drop policy if exists "Memberships are readable by authenticated users" on public.community_memberships;
create policy "Memberships are readable by authenticated users" on public.community_memberships for select to authenticated using (true);
drop policy if exists "Users can join as themselves" on public.community_memberships;
create policy "Users can join as themselves" on public.community_memberships for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can leave their own communities" on public.community_memberships;
create policy "Users can leave their own communities" on public.community_memberships for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Community posts are publicly readable" on public.community_posts;
create policy "Community posts are publicly readable" on public.community_posts for select using (true);
drop policy if exists "Members can publish community posts" on public.community_posts;
create policy "Members can publish community posts" on public.community_posts for insert to authenticated with check (
  auth.uid() = author_id and exists (
    select 1 from public.community_memberships m
    where m.community_id = community_posts.community_id and m.user_id = auth.uid()
  )
);
drop policy if exists "Authors can delete their community posts" on public.community_posts;
create policy "Authors can delete their community posts" on public.community_posts for delete to authenticated using (auth.uid() = author_id);

grant select on public.communities to anon, authenticated;
grant insert, update, delete on public.communities to authenticated;
grant select, insert, delete on public.community_memberships to authenticated;
grant select, insert, delete on public.community_posts to authenticated;
grant select on public.community_posts to anon;

insert into public.communities (name,slug,description,category,location)
values
 ('Carpentry & Framing','carpentry-framing','Share framing methods, finish carpentry techniques, tool recommendations, and lessons from the jobsite.','Carpentry',null),
 ('Concrete Professionals','concrete-professionals','Discuss forming, placing, finishing, reinforcement, mixes, equipment, and concrete operations.','Concrete',null),
 ('Electrical Trades','electrical-trades','Connect with electricians and electrical professionals to discuss installations, code questions, tools, and field experience.','Electrical',null),
 ('Plumbing & Mechanical','plumbing-mechanical','Talk plumbing, piping, HVAC coordination, mechanical systems, materials, and troubleshooting.','Plumbing',null),
 ('Project Management','construction-project-management','A place for project engineers, project managers, estimators, superintendents, and owners to exchange ideas.','Project Management',null),
 ('Construction Safety','construction-safety','Share safety practices, lessons learned, site planning, and ways to make every job safer.','Safety',null),
 ('Utah Construction Network','utah-construction-network','Meet construction professionals across Utah, share local opportunities, and discuss the regional industry.','Regional','Utah')
on conflict (slug) do nothing;
