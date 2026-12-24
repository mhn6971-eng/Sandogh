begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'fund-encrypted-backups',
  'fund-encrypted-backups',
  false,
  52428800,
  array['application/octet-stream', 'application/json']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Fund backups: owner read"
on storage.objects for select to authenticated
using (
  bucket_id = 'fund-encrypted-backups'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "Fund backups: owner upload"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'fund-encrypted-backups'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "Fund backups: owner delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'fund-encrypted-backups'
  and (storage.foldername(name))[1] = auth.uid()::text
);

commit;
