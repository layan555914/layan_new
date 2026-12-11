# Google Play submission checklist — ASYUT AQAR

This file is a release gate checklist. Items marked **OPEN** must be resolved before submitting the app for review.

## App identity and release

- [x] Display name: ASYUT AQAR | أسيوط عقار
- [x] Brand line: كل فرص أسيوط العقارية في مكان واحد.
- [ ] **OPEN** Confirm that `com.asyutaqar.app` is available and register it in the first Play Console app-creation flow. Package IDs are unique and permanent; do not treat the proposal as reserved.
- [ ] **OPEN** Generate a real TWA Android project using Bubblewrap.
- [ ] **OPEN** Verify `compileSdkVersion 36` and `targetSdkVersion 36`.
- [ ] **OPEN** Build, sign, verify, and physically test the AAB/APK.
- [ ] **OPEN** Keep the upload keystore and passwords backed up under the owner's control.

## Website verification

- [ ] **OPEN** Extract the actual SHA-256 certificate fingerprint from the final signing key.
- [ ] **OPEN** Create `/.well-known/assetlinks.json` using the exact package ID and SHA-256 fingerprint.
- [ ] **OPEN** Publish the assetlinks file only after approval and verify HTTP 200, JSON content type, and successful TWA verification.
- [ ] **OPEN** Confirm all in-scope links stay inside the verified PWA experience and external destinations behave as intended.

## Store listing assets

- [x] Arabic title and description draft: `store-listing-ar.md`
- [x] Existing app icon source identified: `assets/brand/icon-512.png`
- [ ] **OPEN** Validate the original icon file dimensions, alpha channel, and size against the Play listing icon specification.
- [ ] **OPEN** Capture at least two real screenshots from the tested Android app. Use 2–8 images per phone form factor; no fake UI or unrelated device imagery.
- [ ] **OPEN** Prepare the required feature graphic: 1024 × 500 px, JPEG or 24-bit PNG without alpha.
- [ ] **OPEN** Review all screenshots and graphics for consistency with the current production UI.
- [ ] **OPEN** Confirm category, app contact email, developer website, support contact, content rating, target audience, and ad declarations in Play Console.

## Authentication and account access

- [ ] **OPEN — BLOCKER** The current app uses email + expiring one-time verification codes. Google Play requires reusable reviewer sign-in details that can bypass OTP/2-step challenges. A reviewer mailbox that receives only expiring codes may not meet this requirement.
- [ ] **OPEN** Design and approve a reviewer access method for a standard non-admin account. Do not share administrator credentials. Do not weaken or change production authentication without explicit approval.
- [ ] **OPEN — BLOCKER** Verify a discoverable in-app path to request account deletion.
- [ ] **OPEN — BLOCKER** Provide an external web resource where users can request account and associated-data deletion.
- [ ] **OPEN** Define how associated account data is actually deleted and any necessary retention exceptions.

## Privacy and Data safety

- [ ] **OPEN — BLOCKER** The published privacy page currently states that accounts use email and password and that passwords can be recovered. The live login flow currently uses email verification codes. Correct the public policy before submission; no live policy was changed in this Android-only branch.
- [ ] **OPEN** Reconcile the policy with the current user-data practices, including email, listing data, contact details, photos/media, analytics, and approximate location.
- [ ] **OPEN** Complete the Play Console Data safety form from the actual app code, SDKs, hosting, analytics, and backend behavior—not from this draft.
- [ ] **OPEN** Ensure the privacy policy is accessible on the web and from within the app.

## Reviewer notes

- The public listing-browsing experience is intended to be available without login.
- The app includes email OTP account access. Restricted account functions need an approved reusable reviewer access path.
- Never supply administrator, owner, service-role, or backend secret credentials to Google Play reviewers.

## Status

The GitHub branch currently includes reference configuration and documentation only. It does not yet contain a generated Android Studio project, signed AAB, verified assetlinks file, screenshots, feature graphic, or reviewer credentials.
