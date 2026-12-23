// Organizes the add-listing form into clear numbered sections and adds a first step
// "what do you want to add?" (property / service / company). Only moves existing fields:
// names, IDs and submit logic in app.js stay exactly the same.
(() => {
  "use strict";
  const form = document.getElementById("offerForm");
  const dialog = document.getElementById("offerDialog");
  if (!form || !dialog || form.dataset.organized) return;
  form.dataset.organized = "1";

  const field = name => form.querySelector(`[name="${name}"]`)?.closest("label, fieldset, details") || null;
  const byId = id => document.getElementById(id);
  const section = (step, title, hint, nodes, extraClass = "") => {
    const box = document.createElement("fieldset");
    box.className = "lf-section " + extraClass;
    box.innerHTML = `<legend><span class="lf-step">${step}</span>${title}</legend>${hint ? `<p class="lf-hint">${hint}</p>` : ""}<div class="lf-grid"></div>`;
    const grid = box.querySelector(".lf-grid");
    nodes.filter(Boolean).forEach(node => grid.appendChild(node));
    return box;
  };

  // Step 0: choose what to add. Services and companies have their own reviewed forms.
  const chooser = document.createElement("div");
  chooser.className = "lf-chooser";
  chooser.innerHTML = `
    <p class="lf-chooser-title">ماذا تريد أن تضيف؟</p>
    <div class="lf-choices">
      <button type="button" class="lf-choice is-active" data-lf-kind="property"><b>عقار</b><small>بيع · إيجار · تنازل · استبدال · أرض</small></button>
      <a class="lf-choice" href="./marketplace.html?add=1"><b>خدمة أو منتج</b><small>تشطيب · أثاث · مواد بناء · صيانة</small></a>
      <a class="lf-choice" href="./companies.html?resumeCompanyRegistration=1"><b>ملف شركة</b><small>شركة عقارية · مكتب · مطوّر</small></a>
    </div>`;

  const status = byId("formStatusMessage");
  const submit = form.querySelector('button[type="submit"]');
  const sections = [
    section(1, "نوع الإعلان والعقار", "اختر نوع المعاملة ونوع العقار، واكتب عنوانًا واضحًا مثل: شقة 145 م² تشطيب كامل.",
      [field("listing_purpose"), field("property_type"), field("title"), field("account_type"), byId("companyNameField")]),
    section(2, "الموقع", "المدينة أو المركز والحي. موقع الخريطة اختياري.",
      [field("city"), field("area"), form.querySelector("details.location-coordinates")]),
    section(3, "المواصفات", "",
      [field("area_m2"), field("bedrooms"), field("bathrooms"), field("developer_name"), field("project_name"), byId("landDetailsFields"), byId("buildingDetailsFields")]),
    section(4, "بيانات المعاملة والسعر", "تظهر هنا الحقول المناسبة لنوع المعاملة الذي اخترته: البيع أو الإيجار أو التنازل أو الاستبدال.",
      [byId("transactionPricePlaceholder"), byId("saleFields"), byId("rentalFields"), byId("assignmentFields"), byId("exchangeFields")], "lf-money"),
    section(5, "الصور والمستندات", "صور واضحة نهارًا. يمكنك التصوير مباشرة بالكاميرا. المستندات خاصة للإدارة فقط.",
      [field("photos"), field("video_file"), field("video_url"), field("documents")]),
    section(6, "التواصل والوصف", "",
      [field("contact_name"), field("contact_phone"), field("contact_consent"), field("description"), field("promotion_plan")])
  ];
  form.prepend(chooser);
  if (status) chooser.after(status);
  let anchor = status || chooser;
  sections.forEach(box => { anchor.after(box); anchor = box; });
  // Keep the live status beside the submit action so it remains visible
  // while the long form is scrolled on both desktop and mobile.
  const submitDock = document.createElement("div");
  submitDock.className = "lf-submit-dock";
  if (status) submitDock.appendChild(status);
  if (submit) {
    submit.classList.add("lf-submit");
    submitDock.appendChild(submit);
  }
  if (submitDock.childElementCount) form.appendChild(submitDock);

  // Keep each transaction's fields inside its own fieldset. In particular, never
  // move assignment inputs out of #assignmentFields: app.js uses that fieldset
  // to hide and disable the whole assignment-only group safely.
  const purpose = form.querySelector('[name="listing_purpose"]');
  const saleFields = byId("saleFields");
  const rentalFields = byId("rentalFields");
  const assignmentFields = byId("assignmentFields");
  const exchangeFields = byId("exchangeFields");
  const pricePlaceholder = byId("transactionPricePlaceholder");
  const priceFields = byId("transactionPriceFields");
  const pricePrompt = byId("transactionPricePrompt");
  const paintPurpose = () => {
    const selected = String(purpose?.value || "");
    const target = selected === "بيع" ? saleFields
      : selected === "إيجار" ? rentalFields
      : selected === "تنازل" ? assignmentFields
      : selected === "استبدال" ? exchangeFields
      : null;

    if (priceFields && target) {
      // Keep the one canonical price control inside the active transaction section.
      // This gives each transaction its own clearly labeled price field without
      // changing the database contract (property_offers.total_price).
      if (target === rentalFields) {
        const periodLabel = rentalFields.querySelector('[name="rental_period"]')?.closest("label");
        if (periodLabel) periodLabel.insertAdjacentElement("afterend", priceFields);
        else {
          const legend = target.querySelector("legend");
          if (legend) legend.insertAdjacentElement("afterend", priceFields);
          else target.appendChild(priceFields);
        }
      } else {
        const legend = target.querySelector("legend");
        if (legend) legend.insertAdjacentElement("afterend", priceFields);
        else target.appendChild(priceFields);
      }
      priceFields.hidden = false;
      if (pricePrompt) pricePrompt.hidden = true;
    } else {
      if (pricePlaceholder && priceFields) pricePlaceholder.appendChild(priceFields);
      if (priceFields) priceFields.hidden = true;
      if (pricePrompt) pricePrompt.hidden = false;
    }

    if (saleFields) saleFields.hidden = selected !== "بيع";
    if (rentalFields) rentalFields.hidden = selected !== "إيجار";
    if (assignmentFields) assignmentFields.hidden = selected !== "تنازل";
    if (exchangeFields) exchangeFields.hidden = selected !== "استبدال";
  };
  purpose?.addEventListener("change", paintPurpose);
  form.addEventListener("reset", () => window.setTimeout(paintPurpose, 0));
  paintPurpose();

  const title = dialog.querySelector(".dialog-header h2");
  if (title) title.textContent = "أضف إعلانك مجانًا";
})();
