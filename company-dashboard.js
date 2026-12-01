document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const root = document.querySelector(".cd-layout") || document.querySelector("main");
  if (!root) return;
  const message = document.createElement("section");
  message.className = "cd-section cd-admin-managed-notice";
  message.innerHTML =
    '<span class="cd-eyebrow">إدارة ملفات الشركات والخدمات</span>' +
    '<h1>إدارة الملف بواسطة إدارة أسيوط عقار</h1>' +
    '<p>إضافة بيانات الشركة أو النشاط وتعديلها ورفع الصور وإدارة المشروعات والخدمات تتم من خلال إدارة أسيوط عقار فقط.</p>' +
    '<p>إذا كنت ترغب في تصحيح بيانات الملف أو إضافة معلومات جديدة، تواصل مع الإدارة مباشرة.</p>' +
    '<div class="cd-top-actions">' +
      '<a class="cd-primary-link" href="https://wa.me/201007044265?text=' + encodeURIComponent("مرحبًا إدارة أسيوط عقار، أود التواصل بخصوص ملف شركتي على المنصة.") + '" target="_blank" rel="noopener noreferrer">تواصل مع إدارة أسيوط عقار</a>' +
      '<a class="cd-top-link" href="./companies.html">العودة إلى دليل الشركات</a>' +
    '</div>';
  root.replaceChildren(message);
});
