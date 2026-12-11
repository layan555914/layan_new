# ASYUT AQAR Android (TWA) — setup specification

This directory is an isolated Android packaging workspace for the existing PWA.
It does not change the production website, Supabase, authentication, or database.

## Identity

- Display name: ASYUT AQAR | أسيوط عقار
- Launcher label: أسيوط عقار
- Proposed application ID: `com.asyutaqar.app`
- Website origin: `https://www.asyutq.com`
- Web manifest: `https://www.asyutq.com/manifest.json`
- Packaging approach: Trusted Web Activity (TWA) with Bubblewrap

The application ID is proposed and must be checked/confirmed in Play Console before creating the app listing or first upload. It cannot be changed for an existing Play app.

## Existing PWA assets verified in the repository

- `assets/brand/icon-192.png`
- `assets/brand/icon-512.png`
- `assets/brand/icon-maskable-512.png`
- `manifest.json`
- `pwa.js`
- `sw.js`

## Important build and release gates

1. Run Bubblewrap initialization against the live manifest and confirm every prompt, including the application ID.
2. Generate the Android project and review the generated Gradle files.
3. Create and safeguard the signing/upload keystore outside version control. Never commit `android.keystore`, passwords, or signing secrets.
4. Build the signed Android App Bundle (`.aab`) and test installation/launch on a physical Android device.
5. Obtain the appropriate SHA-256 signing certificate fingerprint(s).
6. Prepare `/.well-known/assetlinks.json` for `www.asyutq.com` using the package ID and certificate fingerprint from the final signing configuration.
7. Verify the file is served over HTTPS with JSON content type and that TWA verification succeeds.
8. Capture real screenshots from the tested app. Do not use mockups as Play Store screenshots.
9. Prepare a dedicated reviewer account that does not have administrator permissions. The current site login uses email verification codes, so reviewer access must be tested with the actual OTP flow.

## Current status

This is a build specification only. It is **not** a generated Android Studio project and it is **not** an AAB.
No website, production deployment, database, Supabase settings, or secrets were changed.
