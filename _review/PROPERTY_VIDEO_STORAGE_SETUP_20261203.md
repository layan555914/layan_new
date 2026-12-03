# ASYUT AQAR — Property video storage setup (preview only)

Date: 2026-12-03

## Scope
This feature adds:
- Optional free-text details alongside numeric area, bedroom count, and price.
- One optional MP4 file per property (up to 15 MiB).
- An optional YouTube URL.
- Private temporary MP4 storage for guest submissions, with publication only after owner approval.

This branch does not change the hosted Supabase project, production database, Storage buckets, Edge Functions, authentication, RLS, or the public domain. Do not apply the migration or deploy the Edge Function until the owner has reviewed the preview and approved the rollout.

## Existing bucket settings found by read-only inspection
- `layan_real_estat`: public bucket, 5 MiB per-file limit, image/jpeg, image/png, image/webp.
- `asyut-guest-intake`: private bucket, 15 MiB per-file limit, image/jpeg, image/png, application/pdf.
- The public property bucket needs the MP4 MIME type and 15 MiB cap before direct MP4 uploads can work.
- The guest bucket needs video/mp4 added to its allowed MIME types. Its 15 MiB cap is already sufficient.

## Required Storage dashboard change — only after approval
In Supabase Dashboard → Storage → Buckets:

1. Edit `layan_real_estat`.
   - Keep it public.
   - Set the per-file size limit to 15 MiB.
   - Keep existing image MIME types and add `video/mp4`.
2. Edit `asyut-guest-intake`.
   - Keep it private.
   - Keep the 15 MiB per-file limit.
   - Keep existing image/PDF MIME types and add `video/mp4`.
3. In Storage Settings, confirm the project-wide upload limit is at least 15 MiB. Do not upgrade the plan or enable any paid feature for this rollout.

Do not update `storage.buckets` or `storage.objects` through SQL. Use the Storage Dashboard or Storage API. Existing RLS policies continue to control who can upload and delete; the public bucket means public file reads are possible for a published video URL.

## Publication and privacy
- Authenticated owners upload to `offers/{owner_id}/videos/{uuid}.mp4`.
- Guest uploads go to the private `asyut-guest-intake` bucket under `pending/{submission_id}/videos/`.
- Guest video receives a short-lived signed preview in the admin review queue.
- On approval, the Edge Function copies the guest MP4 into the public property bucket and attaches the resulting URL to the newly published offer.
- On rejection, the private guest video is removed with the rest of the temporary submission files.
- YouTube links are validated and stored without a file upload.

## Limits and cost guardrails
- One MP4 file per property submission/edit, up to 15 MiB.
- Existing photo and private-document limits remain unchanged in the UI.
- Supabase Free plan upload limits must be respected; confirm global file size and total storage quota before enabling uploads. No paid plan, paid sandbox, or extra service is part of this change.
- The client validates MP4 MIME type, MP4 `ftyp` signature, and size; this is a basic format check, not full media transcoding or malware scanning.

## Rollout order
1. Review and pass the preview/CI checks.
2. Owner approves the Storage Dashboard bucket edits.
3. Apply the additive SQL migration and deploy the updated `guest-intake` Edge Function in the approved rollout window.
4. Run authenticated upload, guest-private preview, approval/promotion, rejection cleanup, public playback, and owner-edit tests.
5. Only then consider merging and production publication.

