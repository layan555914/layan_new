document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const root = document.querySelector(".cd-layout") || document.querySelector("main");
  if (!root) return;
  const message = document.createElement("section");
  message.className = "cd-section cd-admin-managed-notice";
  message.innerHTML =
    '<span class="cd-eyebrow">أسيوط عقار</span>' +
    '<h1>تواصل مع إدارة أسيوط عقار</h1>' +
    '<div class="cd-top-actions">' +
      '<a class="cd-primary-link" href="https://wa.me/201007044265?text=' + encodeURIComponent("مرحبًا إدارة أسيوط عقار، أود التواصل بخصوص ملف شركتي على المنصة.") + '" target="_blank" rel="noopener noreferrer">تواصل مع إدارة أسيوط عقار</a>' +
      '<a class="cd-top-link" href="./companies.html">العودة إلى دليل الشركات</a>' +
    '</div>';
  root.replaceChildren(message);
});
