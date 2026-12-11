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

1. Use Bubblewrap CLI `@bubblewrap/cli` version `1.27.0` or newer. Version 1.27.0 uses an Android 16 / API 36 project template.
2. Run Bubblewrap initialization against the live manifest and confirm every prompt, especially the application ID `com.asyutaqar.app`.
3. Generate the Android project and verify its Gradle configuration targets API 36 or higher. Google Play requires API 36 for new apps and updates submitted from August 31, 2026.
4. Create and safeguard the signing/upload keystore outside version control. Never commit `android.keystore`, passwords, or signing secrets.
5. Build the signed Android App Bundle (`.aab`) and test installation/launch on a physical Android device.
6. Obtain the appropriate SHA-256 signing certificate fingerprint(s).
7. Prepare `/.well-known/assetlinks.json` for `www.asyutq.com` using the package ID and certificate fingerprint from the final signing configuration.
8. Verify the file is served over HTTPS with JSON content type and that TWA verification succeeds.
9. Capture real screenshots from the tested app. For the phone listing, prepare 2–8 genuine phone screenshots (PNG/JPEG, 320–3840 px per side); Google recommends at least four 1080px screenshots for broader promotional eligibility. Do not use mockups as Play Store screenshots.
10. Prepare a dedicated reviewer account that does not have administrator permissions. The current site login uses email verification codes, so reviewer access must be tested with the actual OTP flow.

## Current status

This is a build specification only. It is **not** a generated Android Studio project and it is **not** an AAB.
No website, production deployment, database, Supabase settings, or secrets were changed.
