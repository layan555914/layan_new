-- Restore the private buyer-request review RPC used by the admin guest-intake screen.
-- This only changes request workflow status; it never publishes a public summary.
create or replace function public.layan_admin_review_guest_buyer_request(
  p_id uuid,
  p_status text,
  p_note text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null
     or not private.layan_is_admin()
     or coalesce(p_status, '') not in ('contacted', 'rejected') then
    raise exception 'مراجعة طلب الباحث غير مسموحة' using errcode = '42501';
  end if;

  update private.guest_buyer_requests
     set status = p_status,
         reviewed_at = now(),
         reviewed_by = auth.uid(),
         review_note = left(p_note, 300)
   where id = p_id
     and status = 'pending';

  if not found then
    raise exception 'طلب الباحث غير موجود أو تمت مراجعته بالفعل' using errcode = 'P0002';
  end if;

  return true;
end
$function$;

revoke all on function public.layan_admin_review_guest_buyer_request(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.layan_admin_review_guest_buyer_request(uuid, text, text)
  to authenticated;

notify pgrst, 'reload schema';
