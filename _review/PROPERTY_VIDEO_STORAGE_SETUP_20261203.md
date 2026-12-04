# ASYUT AQAR — Property video storage setup (preview only)

Date: 2026-12-03

## Scope
This feature adds optional text details beside numeric area, room count and price, plus one MP4 video or a YouTube link per property. Guest MP4 files remain private until administrator approval.

No production Storage settings, Edge Functions, database, Auth, RLS, secrets, domain or deployment have been changed by this branch. The migration intentionally does not write to the Supabase-managed storage.buckets or storage.objects tables.

## Existing Storage settings observed read-only
- layan_real_estat: public image bucket, 5 MiB per file, image/jpeg, image/png and image/webp.
- asyut-guest-intake: private intake bucket, 15 MiB per file, image/jpeg, image/png and application/pdf.

The existing image bucket must remain unchanged. MP4 files use a dedicated public bucket so video support does not raise image limits or change image MIME types.

## Required dashboard setup — only after owner approval
In Supabase Dashboard → Storage → Buckets:

1. Create a bucket named layan_property_videos.
   - Public: on, because the current playback implementation uses public URLs.
   - File size limit: 15 MiB.
   - Allowed MIME types: video/mp4 only.
   - Important: owner uploads go directly into this public bucket before an ad or edit is approved. The ad itself remains pending, but anyone who obtains the exact MP4 URL can read that file. Owner-folder SELECT policies do not make objects private in a public bucket.
   - Guest uploads are different: they stay in the private asyut-guest-intake bucket until approval, then are copied here.
   - If owner videos must also remain inaccessible until approval, this implementation is not sufficient; owner uploads need a private staging bucket and an approval-time promotion step. That redesign is not included yet.
2. Edit asyut-guest-intake.
   - Keep it private.
   - Keep the 15 MiB per-file limit.
   - Preserve current MIME types and add video/mp4.
3. Leave layan_real_estat unchanged at 5 MiB with its existing image MIME types.
4. In Storage Settings, confirm the project-wide upload limit is at least 15 MiB. Do not upgrade the plan or enable paid features.

In Storage → Policies, add these owner-only policies on storage.objects for layan_property_videos:

**INSERT — Owners upload own LAYAN property videos**

Condition:
bucket_id = 'layan_property_videos'
AND (storage.foldername(name))[1] = 'offers'
AND (storage.foldername(name))[2] = (select auth.uid())::text
AND (storage.foldername(name))[3] = 'videos'
AND storage.extension(name) = 'mp4'

**SELECT — Owners read own LAYAN property videos**

Use the same folder and extension condition above as a USING expression for SELECT. This is scoped to the owner's own video folder; public playback of approved video files remains available through the public bucket URL.

**DELETE — Owners delete own LAYAN property videos**

Use the same folder and extension condition above as a USING expression for DELETE. Keep INSERT and DELETE owner-scoped; do not grant broad authenticated writes. Guest promotion uses the service-role Edge Function after approval.

Do not create or update Storage buckets or policies by running the application migration as SQL. Use the Storage Dashboard/API. The code branch and local CI may configure disposable local buckets through the Storage API only.

## Paths and moderation
- Owner uploads: layan_property_videos/offers/{owner_id}/videos/{uuid}.mp4. These files are publicly retrievable by their exact URL immediately after upload, including while a new listing or edit is pending review.
- Guest uploads: private asyut-guest-intake/pending/{submission_id}/videos/{uuid}.mp4.
- Admin receives a short-lived signed preview of the private guest video.
- On guest approval, the Edge Function copies it into layan_property_videos/offers/guest/{submission_id}/{uuid}.mp4 and links that URL to the published offer.
- On rejection, the private guest video is deleted with the other temporary submission files.
- YouTube links are validated and stored without uploading a file.

## Existing guest listings later claimed by an account

A guest-approved MP4 remains in its public `offers/guest/{submission_id}/{uuid}.mp4` path if the published offer is later linked to an owner account. The existing URL is preserved when unrelated fields are edited; the owner-folder Storage policies do not grant that account delete access to the guest folder. Do not move or delete this file automatically during claim or while an owner edit is pending. A future cleanup must first verify that the published offer no longer references the old URL, the replacement is approved, and no other row references the same object.

For owner edits, retain the currently published video while the replacement is pending. If the edit is approved, cleanup may be considered only after the published row points to the replacement and reference checks pass. If rejected, the pending upload can be removed only when it is not referenced by the published row or another pending record.

## Limits and cost guardrails
- One MP4 file per property submission/edit, max 15 MiB.
- Existing photo and private-document limits are unchanged.
- All files still count toward the project's existing Storage quota. No additional paid service, plan upgrade, paid sandbox or transcoding service is part of this change.
- The browser and Edge Function validate MP4 MIME type, ftyp signature and size; this is a basic format check, not full media transcoding or malware scanning.

## Rollout order
1. Review the draft PR and pass CI.
2. Obtain owner approval for the two Storage Dashboard changes and the two owner-only policies.
3. Create/update the buckets and policies using the Dashboard/API.
4. Apply the additive property metadata migration and deploy the updated guest-intake Edge Function in an approved rollout window.
5. Test authenticated upload/delete, guest private preview, approval/promotion, rejection cleanup, public playback and owner edits.
6. Only then consider merge and production publication.
