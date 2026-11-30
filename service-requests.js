document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const form = document.getElementById("serviceRequestForm");
  if (!form) return;
  const types = [...document.querySelectorAll("[data-kind]")];
  const hidden = document.getElementById("serviceKind");
  const category = document.getElementById("serviceCategory");
  const title = document.getElementById("serviceFormTitle");
  const specs = form.querySelector('[name="specifications"]');
  const sizeLabel = document.getElementById("projectSizeLabel");
  const budgetLabel = document.getElementById("budgetLabel");
  const status = document.getElementById("serviceRequestStatus");
  const submit = form.querySelector('button[type="submit"]');
  const config = window.LAYAN_CONFIG || {};
  const categoryOptions = {
    finishing: ["تشطيب شقة","تشطيب فيلا","ديكور وتصميم داخلي","مقاولات وبناء","كهرباء","سباكة","نقاشة ودهانات","ألوميتال ونجارة","صيانة","خدمات ومواد بناء أخرى"],
    developer: ["مطور مشروع سكني","مطور مشروع تجاري","مطور مشروع إداري","مشروع استثماري","مشروع تحت الإنشاء","وحدة جاهزة من مطور"],
    company: ["شركة تشطيبات","شركة مقاولات","شركة هندسية","شركة عقارية","شركة إدارة أملاك","شركة خدمات عقارية","تخصص آخر"]
  };
  const copy = {
    finishing: {title:"اكتب مواصفات الخدمة",placeholder:"اكتب مساحة العقار، مستوى التشطيب، الخامات، الأعمال المطلوبة وأي تفاصيل تساعدنا نطلب عرض سعر مبدئي..."},
    developer: {title:"اكتب مواصفات المشروع أو الوحدة",placeholder:"حدد نوع المشروع أو الوحدة، المساحة المطلوبة، المنطقة، حالة المشروع، نظام السداد وأي مواصفات مهمة..."},
    company: {title:"حدد الشركة والتخصص المطلوب",placeholder:"اكتب نشاط الشركة المطلوبة، الخبرة أو الأعمال التي تبحث عنها، المنطقة وأي شروط أو مواصفات..."}
  };
  function choose(kind) {
    if (!categoryOptions[kind]) return;
    hidden.value = kind;
    types.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
    category.innerHTML = categoryOptions[kind].map(v => '<option value="' + v + '">' + v + '</option>').join("");
    title.textContent = copy[kind].title;
    specs.placeholder = copy[kind].placeholder;
    sizeLabel.hidden = kind === "company";
    budgetLabel.firstChild.textContent = kind === "developer" ? "حدود الميزانية أو نظام السداد (اختياري)" : "الميزانية المتوقعة (اختياري)";
  }
  types.forEach(b => b.addEventListener("click", () => choose(b.dataset.kind)));
  choose("finishing");

  if (form.dataset.intakeEnabled !== "true") {
    submit.disabled = true;
    submit.title = "استقبال الطلبات سيفعّل بعد تجهيز الخدمة الخلفية.";
    status.textContent = "هذه معاينة للصفحة فقط؛ استقبال الطلبات غير مفعّل حاليًا. لا تدخل بيانات عميل حقيقية.";
    form.addEventListener("submit", event => event.preventDefault());
    return;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    if (!form.reportValidity()) return;
    const base = String(config.SUPABASE_URL || "").replace(/\/$/, "");
    const key = String(config.SUPABASE_PUBLISHABLE_KEY || "");
    if (!base || !key) {
      status.textContent = "خدمة استقبال الطلبات غير متاحة حاليًا. حاول مرة أخرى لاحقًا.";
      return;
    }
    const values = new FormData(form);
    const request = {
      category: hidden.value,
      service_type: String(values.get("service_category") || "").trim(),
      city: String(values.get("city") || "").trim(),
      area: String(values.get("area_m2") || "").trim(),
      details: {
        area_m2: String(values.get("area_m2") || "").trim(),
        budget: String(values.get("budget") || "").trim(),
        specifications: String(values.get("specifications") || "").trim()
      },
      customer_name: String(values.get("contact_name") || "").trim(),
      customer_phone: String(values.get("contact_phone") || "").trim(),
      contact_preference: String(values.get("contact_preference") || "phone"),
      contact_consent: true,
      public_board_consent: values.get("public_board_consent") === "true"
    };
    submit.disabled = true;
    status.textContent = "جارٍ إرسال طلبك بشكل آمن...";
    try {
      const response = await fetch(base + "/functions/v1/service-matching-intake", {
        method: "POST",
        headers: {
          "apikey": key,
          "Authorization": "Bearer " + key,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({request, website: String(values.get("website") || "")})
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.accepted !== true) throw new Error(result.error || "تعذر إرسال الطلب الآن.");
      form.reset();
      choose("finishing");
      status.textContent = "وصل طلبك بنجاح. رقم المتابعة: " + String(result.reference || "—") + ". سنتواصل معك بعد مراجعة التفاصيل.";
    } catch (error) {
      status.textContent = error?.message || "تعذر إرسال الطلب. حاول مرة أخرى.";
    } finally {
      submit.disabled = false;
    }
  });
});