-- HardHatHub media upload migration
alter table public.posts add column if not exists media_url text;
alter table public.posts add column if not exists media_type text check (media_type in ('image','video'));
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('post-media','post-media',true,104857600,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public=true,file_size_limit=104857600,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Authenticated users upload own post media" on storage.objects;
create policy "Authenticated users upload own post media" on storage.objects for insert to authenticated with check (bucket_id='post-media' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Public can view post media" on storage.objects;
create policy "Public can view post media" on storage.objects for select to public using (bucket_id='post-media');
drop policy if exists "Users delete own post media" on storage.objects;
create policy "Users delete own post media" on storage.objects for delete to authenticated using (bucket_id='post-media' and (storage.foldername(name))[1]=auth.uid()::text);
