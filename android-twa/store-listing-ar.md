# Google Play store listing — Arabic draft

## App identity

- App name: **ASYUT AQAR | أسيوط عقار**
- Brand line: **كل فرص أسيوط العقارية في مكان واحد.**
- Proposed package name: `com.asyutaqar.app` (confirm in the first Play Console app-creation flow before registration; Play package names are unique and permanent).
- Default language: Arabic
- Suggested category: House & Home
- Website: https://www.asyutq.com/
- Privacy policy URL: https://www.asyutq.com/privacy.html

## Short description

كل فرص أسيوط العقارية في مكان واحد

## Full description

أسيوط عقار منصة إعلانية عقارية تجمع فرص البيع والإيجار والتنازل في محافظة أسيوط، إلى جانب سوق للخدمات ودليل للشركات والمشروعات العقارية.

استخدم البحث والفلاتر للوصول إلى العقار المناسب حسب النوع والمنطقة والسعر. راجع تفاصيل الوحدة والمساحة والمقدم والمدفوع والمتبقي والأقساط عند توفرها، وقارن بين العروض.

تصفح الإعلانات، واحفظ العقارات المفضلة، وأرسل طلبك العقاري، أو أضف إعلانك. تُراجع الإعلانات قبل نشرها، ويكون التواصل مباشرة بين الباحث وصاحب الإعلان.

أسيوط عقار منصة إعلانية وليست جهة حكومية أو وسيطًا في إتمام التعاقد. تحقق بنفسك من المستندات وشروط الوحدة والجهة المالكة قبل الدفع أو التوقيع.

## Store graphics still required

- App icon: use the original project asset at `assets/brand/icon-512.png`; verify it is a 512×512 32-bit PNG with alpha and under 1 MB before upload.
- Feature graphic: not yet present; Google Play requires a 1024×500 JPEG or 24-bit PNG without alpha.
- Phone screenshots: capture the actual tested Android app, not mockups. Prepare 2–8 portrait or landscape screenshots (PNG/JPEG, 320–3840 px per side); four 1080px screenshots are recommended for broader promotion.

## Reviewer access

The live authentication flow uses email + one-time verification code. It does not provide a reusable static password for reviewers.

- Google Play requires reusable reviewer access that remains valid and can bypass OTP/2-step challenges. A mailbox that only receives expiring codes is not a reliable substitute.
- Use a dedicated standard (non-admin) reviewer account and a policy-compliant reusable sign-in method approved for this app.
- Do not provide administrator credentials or production owner access.
- The current email-OTP flow does not yet provide a compliant static reviewer login. No reviewer email, bypass method, or credentials have been created in this branch.

## Important pre-submission check

The published privacy policy currently mentions password login/password recovery, while the current login flow uses email verification codes. Reconcile the privacy policy with the actual authentication and data practices before submitting the app. Also complete the Play Console Data safety form against the real live behavior.
