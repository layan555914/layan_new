# ASYUT AQAR — Property video storage setup (preview only)

Date: 2026-12-04

## Scope
This feature adds optional text details beside numeric area, room count and price, plus one MP4 video or a YouTube link per property. **All uploaded MP4s (owner and guest) remain private until the platform owner approves the relevant ad or edit.**

No production Storage settings, Edge Functions, database, Auth, RLS, secrets, domain or deployment have been changed by this branch. The application migration does not write to Supabase-managed Storage catalog tables.

## Existing Storage settings observed read-only
- `layan_real_estat`: public image bucket, 5 MiB per file, image/jpeg, image/png and image/webp.
- `asyut-guest-intake`: private intake bucket, 15 MiB per file, existing image/document MIME types. Add `video/mp4` in the Dashboard before deploying the updated Edge Function.
- `layan_property_videos`: public playback bucket for approved videos. Create it only if it does not already exist.

Keep the image bucket unchanged. Do not raise its size limit or add video MIME types to it.

## Required Dashboard setup — after explicit owner approval
1. Confirm `asyut-guest-intake` exists and remains **private**.
   - Keep the 15 MiB file-size limit.
   - Preserve current MIME types and add `video/mp4`.
   - Do not make this bucket public.
   - Owner uploads are written by the authenticated Edge Function using the service role; no broad authenticated Storage write policy is needed.
2. Create a bucket named layan_property_videos only if it does not already exist.
   - Public: on, for approved published playback only.
   - File-size limit: 15 MiB.
   - Allowed MIME types: `video/mp4` only.
   - New MP4s are not placed here before approval.
3. Leave layan_real_estat unchanged at 5 MiB with existing image MIME types.
4. Confirm the project-wide upload limit is at least 15 MiB. Do not upgrade the plan or enable paid features.

Do not create or update Storage buckets or policies by running the application migration as SQL. Use the Storage Dashboard/API only after approval.

## Private staging and publication flow
- Authenticated owner uploads: private `asyut-guest-intake/owner-pending/{owner_id}/videos/{uuid}.mp4`.
- Guest uploads: private `asyut-guest-intake/pending/{submission_id}/videos/{uuid}.mp4`.
- The Edge Function validates the signed-in owner, MP4 signature and 15 MiB limit before saving.
- Admin/owner previews use a temporary signed URL with a five-minute lifetime. The private object path is never written into public `video_url`.
- On rejection, the staged MP4 is removed after the database records the rejection.
- The owner cleanup endpoint checks both the main ad column and pending edit JSON, and refuses to remove a file while either record still references it.
- On approval, the Edge Function copies the staged file to `layan_property_videos/offers/{owner_id}/videos/{uuid}.mp4`, then calls an owner-only database RPC that links the public URL and completes the approval in one database transaction. The private original is removed only after the database confirms success.
- Published owner edits keep the existing published video URL while a replacement waits for review. A rejected or failed replacement does not overwrite the current video.
- Guest uploads continue to use their existing private review process and are promoted only after approval.
- YouTube links remain URL-only and are validated separately.

The copy to the public bucket necessarily happens immediately before the database approval transaction. The new public object has a random, unlinked URL during that short interval; the public database record does not reference it until approval succeeds. If the Edge Function cannot confirm the database outcome, it checks the row before trying to clean the public object and retains the private original until success is confirmed.

## Compatibility and cleanup
- Existing published MP4 URLs remain valid; no published files are moved by this migration.
- Videos uploaded publicly by the earlier preview implementation remain public until explicitly migrated or removed. This branch does not scan or delete them automatically.
- Guest-approved MP4s remain in their guest publication path after an offer is claimed by an account. Do not move or delete them automatically during claim or owner edits.
- Abandoned owner staging files remain private. A future cleanup process must exclude every referenced `property_offers.video_staging_path` and `pending_update.video_staging_path`. No automatic owner-file cleanup is enabled in this change.

## Limits and cost guardrails
- One MP4 per property submission/edit, maximum 15 MiB.
- Existing photo and private-document limits are unchanged.
- Files count toward existing Storage quota. No extra paid service, plan upgrade, paid sandbox, transcoding or external video service is included.
- Browser and Edge Function checks validate MIME type, MP4 `ftyp` signature and file size. This is not full transcoding or malware scanning.

## Rollout order
1. Review the draft PR and pass CI.
2. Approve the private bucket MIME update and public playback bucket settings in the Supabase Dashboard.
3. Apply the additive database migration and deploy the updated `guest-intake` Edge Function in an approved rollout window.
4. Test owner upload, private owner preview, new-ad approval/rejection, published-edit approval/rejection, guest private preview/promotion, public playback and uncertain-network retry behavior.
5. Only then consider merge and Production publication.
