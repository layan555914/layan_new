# Android build runbook (TWA)

## 1. Environment

Use a computer with internet access, Node.js 18+, JDK 17+, Android SDK command-line tools, and Android Build Tools. Bubblewrap itself can install/configure its required Android dependencies, but the Android SDK licenses must be accepted by the person running the build.

Pinned CLI: `@bubblewrap/cli@1.28.1`.

## 2. Generate the real Android project

From the repository root:

```bash
npx --yes @bubblewrap/cli@1.28.1 init --manifest="https://www.asyutq.com/manifest.json" --directory="./android-twa/android"
```

In the prompts, confirm:
- Host: `www.asyutq.com`
- Start URL: `/`
- App name: `ASYUT AQAR | أسيوط عقار`
- Launcher name: `أسيوط عقار`
- Package ID: `com.asyutaqar.app` (proposed; first confirm it is available and correct in Play Console)
- Display: `standalone`
- Orientation: `portrait`
- Theme/navigation color: `#2B211B`
- Background color: `#F3ECE1`
- Icon: `https://www.asyutq.com/assets/brand/icon-512.png`
- Maskable icon: `https://www.asyutq.com/assets/brand/icon-maskable-512.png`
- Notifications: disabled unless there is a tested requirement to enable them.

The wizard creates the actual Gradle project and its own `twa-manifest.json`. The file `android-twa/twa-manifest.json` in this branch is a reference configuration, not a substitute for the generated Android project.

## 3. Signing key

Have the application owner create the upload key under their control, using a strong unique password. Keep the keystore and passwords outside GitHub, share them only through a secure method, and keep at least two secure backups. Do not put signing material in a repository, issue, email, chat, or public build artifact.

The same upload key must be available for future updates unless Play App Signing is configured with the corresponding upload key.

## 4. Build

Inspect the generated `android/app/build.gradle` and verify:
- `compileSdkVersion 36`
- `targetSdkVersion 36`
- `applicationId "com.asyutaqar.app"`
- the expected version code and version name.

Then build from `android-twa/android`:

```bash
npx --yes @bubblewrap/cli@1.28.1 build
```

The expected outputs are `app-release-bundle.aab` and a signed APK for device testing. Do not hand over an AAB until the build completes, the AAB signature is verified, and the APK launches the PWA correctly on a physical Android device.

## 5. Domain verification

After the final signing configuration is established, extract the SHA-256 certificate fingerprint and generate the Digital Asset Links statement for:
- package: `com.asyutaqar.app`
- relation: `delegate_permission/common.handle_all_urls`
- certificate: the actual SHA-256 fingerprint from the signing setup.

Publish it at `https://www.asyutq.com/.well-known/assetlinks.json` only after approval. Confirm it returns HTTP 200, valid JSON, and the correct content type. Do not fabricate a fingerprint.

## 6. Store assets

Use the current actual app icon and capture genuine screens from the tested Android build. Do not upload promotional mockups as product screenshots. Prepare a feature graphic separately according to current Play Console specifications.

## 7. Release blockers

Do not submit until:
- privacy policy accurately describes email OTP rather than password login/recovery;
- account deletion has both an in-app request path and an external web request resource;
- reviewer access can be reused and does not depend on a new OTP that expires;
- the Play Console Data safety form matches actual app behavior;
- all store assets are real and satisfy current dimensions/policies.
