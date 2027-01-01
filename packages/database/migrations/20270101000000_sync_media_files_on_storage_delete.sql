-- ==============================================================================
-- Migration: 20270101000000_sync_media_files_on_storage_delete.sql
-- Description: Automatically removes matching public.media_files metadata rows
--              whenever an object is deleted from the Supabase Storage 'media'
--              bucket (e.g. via the Supabase dashboard or Storage API), and
--              indexes public.media_files(path) for fast lookups.
-- ==============================================================================

create index if not exists idx_media_files_path
  on public.media_files (path);

create or replace function public.sync_media_files_on_storage_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.bucket_id = 'media' then
    delete from public.media_files
    where path = old.name;
  end if;
  return old;
end;
$$;

revoke all on function public.sync_media_files_on_storage_delete() from public, anon, authenticated;

drop trigger if exists on_storage_object_deleted_sync_media_files on storage.objects;

create trigger on_storage_object_deleted_sync_media_files
  after delete on storage.objects
  for each row
  when (old.bucket_id = 'media')
  execute function public.sync_media_files_on_storage_delete();
