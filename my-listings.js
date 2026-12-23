// ASYUT AQAR — «إعلاناتي»: the signed-in owner sees only their own listings and can edit them.
// - Not yet published: the edit goes straight into the request under review.
// - Already published: the published version stays visible; the edit waits for admin approval.
// - Owner actions that apply at once: mark sold/rented (or show again) and delete.
// Ownership is enforced on the server (layan_owner_* RPCs); this page only offers the controls.
document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const $ = id => document.getElementById(id);
  const grid = $("myListingsGrid"), propertyGrid = $("myPropertyOffersGrid"), status = $("myListingsStatus");
  const cfg = window.LAYAN_CONFIG || {}, base = String(cfg.SUPABASE_URL || "").replace(/\/$/, ""), key = cfg.SUPABASE_PUBLISHABLE_KEY || "";
  const auth = window.LAYAN_SUPABASE;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = v => v == null || v === "" ? "—" : Number(v).toLocaleString("ar-EG-u-nu-latn") + " جنيه";
  const withoutRepeatedUnit = (value, unitPattern) => String(value ?? "").replace(new RegExp("^\\s*(?:" + unitPattern + ")\\s*[,،—–-]?\\s*", "i"), "").trim();
  const MAX_OFFER_PHOTOS = 10, MAX_SERVICE_PHOTOS = 5;
  let offers = [], services = [];

  async function api(path, options = {}) {
    const session = await auth.requireAuthenticated();
    const r = await fetch(base + "/rest/v1/" + path, { ...options, headers: { apikey: key, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json", ...(options.headers || {}) } });
    const raw = await r.text(); let data = null; try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
    if (!r.ok) { const e = Error(data?.message || data?.details || "تعذر تنفيذ الطلب."); e.code = data?.code; e.status = r.status; throw e; }
    return data;
  }
  const rpc = (name, body) => api("rpc/" + name, { method: "POST", body: JSON.stringify(body) });
  const notReady = e => e && (e.code === "PGRST202" || e.status === 404);
  const say = text => { status.textContent = text; status.scrollIntoView({ block: "nearest", behavior: "smooth" }); };

  const OFFER_STATUS = { pending: "قيد المراجعة — لم يُنشر بعد", available: "منشور", reserved: "محجوز", sold: "تم البيع / التأجير" };
  const SERVICE_STATUS = { pending: "قيد المراجعة — لم يُنشر بعد", approved: "منشور", rejected: "مرفوض — عدّل البيانات وأعد الإرسال" };

  function editState(x) {
    if (x.update_status === "pending") return '<p class="my-listing-flag is-pending">✎ يوجد تعديل مُرسل للإدارة — يظهر النسخة المنشورة الحالية حتى يتم الاعتماد.</p>';
    if (x.update_status === "rejected") return '<p class="my-listing-note"><strong>لم يُعتمد آخر تعديل:</strong> ' + esc(x.update_notes || "راجع البيانات وأعد الإرسال.") + "</p>";
    return "";
  }
  function photos(list) {
    const imgs = (Array.isArray(list) ? list : []).filter(v => typeof v === "string" && /^(https:|data:image\/)/.test(v)).slice(0, 6);
    return imgs.length ? '<div class="my-listing-photos">' + imgs.map(src => '<img src="' + esc(src) + '" alt="" loading="lazy">').join("") + "</div>" : "";
  }

  function videoPreview(value) {
    if (typeof value !== "string" || !value) return "";
    let parsed;
    try { parsed = new URL(value); } catch (_) { return ""; }
    if (parsed.protocol !== "https:") return "";
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    let id = "";
    if (host === "youtu.be") id = parsed.pathname.split("/").filter(Boolean)[0] || "";
    else if (["youtube.com", "m.youtube.com", "youtube-nocookie.com"].includes(host)) {
      const parts = parsed.pathname.split("/").filter(Boolean);
      id = parsed.pathname === "/watch" ? parsed.searchParams.get("v") || "" :
        ["shorts", "embed"].includes(parts[0]) ? parts[1] || "" : "";
    }
    if (/^[A-Za-z0-9_-]{11}$/.test(id)) {
      return '<a class="my-listing-video-link" href="https://www.youtube.com/watch?v=' + id + '" target="_blank" rel="noopener noreferrer">▶ مشاهدة فيديو العقار على يوتيوب</a>';
    }
    if (parsed.hostname === new URL(base).hostname &&
        /^\/storage\/v1\/object\/public\/layan_property_videos\/offers\/(?:[0-9a-f-]{36}\/videos\/[0-9a-f-]{36}|guest\/[0-9a-f-]{36}\/[0-9a-f-]{36})\.mp4$/i.test(parsed.pathname)) {
      return '<video class="my-listing-video" controls playsinline preload="metadata" src="' + esc(value) + '"></video>';
    }
    return "";
  }
  function offerCard(x) {
    const published = ["available", "reserved", "sold"].includes(x.status);
    const rent = String(x.listing_purpose || "").includes("إيجار");
    const exchange = String(x.listing_purpose || "").includes("استبدال");
    const actions = ['<button type="button" class="btn btn-gold" data-act="edit">تعديل الإعلان</button>'];
    if (x.status === "available") actions.push('<button type="button" class="btn btn-outline" data-act="sold">' + (rent ? "تم التأجير" : exchange ? "تم الاستبدال" : "تم البيع") + "</button>");
    if (x.status === "sold" || x.status === "reserved") actions.push('<button type="button" class="btn btn-outline" data-act="available">إعادة النشر</button>');
    actions.push('<button type="button" class="btn btn-danger-soft" data-act="delete">حذف</button>');
    return '<article class="my-listing-card" data-kind="offer" data-id="' + esc(x.id) + '">' +
      '<div class="my-listing-top"><span class="my-listing-status status-' + esc(x.status) + '">' + esc(x.status === "sold" && exchange ? "تم الاستبدال" : OFFER_STATUS[x.status] || x.status || "غير محدد") + "</span><small>" + esc(x.property_type || "عقار") + " · " + esc(x.listing_purpose || "تنازل") + "</small></div>" +
      "<h2>" + esc(x.title) + "</h2>" + photos(x.image_urls) + videoPreview(x.video_url) +
      '<p><strong>الموقع:</strong> ' + esc(x.city || "أسيوط") + (x.area ? " · " + esc(x.area) : "") + "</p>" +
      "<p><strong>" + (rent ? "الإيجار " + (x.rental_period || "شهري") : exchange ? "فرق السعر للاستبدال" : "السعر") + ":</strong> " + (x.price_on_request === true ? (exchange ? "فرق السعر عند التواصل" : "السعر عند التواصل") : money(x.total_price)) + (x.area_m2 ? " · <strong>المساحة:</strong> " + esc(x.area_m2) + " م²" : "") + ((x.area_details && withoutRepeatedUnit(x.area_details, "(?:م\\s*²|متر(?:\\s*مربع)?)")) ? " · " + esc(withoutRepeatedUnit(x.area_details, "(?:م\\s*²|متر(?:\\s*مربع)?)")) : "") + "</p>" +
      ((x.bedrooms != null || x.bedrooms_details) ? '<p><strong>غرف النوم:</strong> ' + esc([x.bedrooms, x.bedrooms_details].filter(value => value !== null && value !== undefined && String(value).trim() !== "").join(" ")) + "</p>" : "") +
      ((x.price_details && withoutRepeatedUnit(x.price_details, "(?:جنيه(?:\\s*مصري)?|جنيهًا)")) ? '<p><strong>تفاصيل السعر:</strong> ' + esc(withoutRepeatedUnit(x.price_details, "(?:جنيه(?:\\s*مصري)?|جنيهًا)")) + "</p>" : "") +
      (["عمارة", "برج"].includes(x.property_type) ? '<p><strong>بيانات المبنى:</strong> ' + (x.building_floors != null ? esc(x.building_floors) + " دور" : "عدد الأدوار غير محدد") + (x.building_units_count != null ? " · " + esc(x.building_units_count) + " وحدة إجمالًا" : "") + (x.building_available_units_count != null ? " · " + esc(x.building_available_units_count) + " وحدة متاحة" : "") + "</p>" : "") +
      (rent && (x.rental_furnishing || x.rental_security_deposit != null || x.rental_minimum_months != null) ? '<p><strong>تفاصيل الإيجار:</strong> ' + esc(x.rental_furnishing || "حالة التأثيث غير محددة") + (x.rental_security_deposit != null ? " · التأمين: " + money(x.rental_security_deposit) : "") + (x.rental_minimum_months != null ? " · الحد الأدنى: " + esc(x.rental_minimum_months) + " شهر" : "") + "</p>" : "") +
      (x.contact_phone ? '<p><strong>رقم التواصل:</strong> <span dir="ltr">' + esc(x.contact_phone) + "</span></p>" : "") +
      (x.verification_notes ? '<p class="my-listing-note"><strong>ملاحظة المراجعة:</strong> ' + esc(x.verification_notes) + "</p>" : "") +
      editState(x) +
      (published ? "" : '<p class="my-listing-hint">الإعلان لسه في المراجعة — أي تعديل هيتحفظ في نفس الطلب.</p>') +
      '<div class="my-listing-actions">' + actions.join("") + "</div></article>";
  }

  function serviceCard(x) {
    const details = Object.entries(x.details || {}).filter(([, v]) => String(v ?? "").trim()).slice(0, 10);
    const providerId = String(x.provider_link?.directory_entity_id || "");
    const providerSection = providerId
      ? '<p class="my-provider-link-state">مرتبط بملف مقدم الخدمة: <strong>' + esc(providerId ? "ملف مقدم الخدمة" : "") + "</strong></p>" +
        '<a class="my-provider-link-open" href="./company.html?entity_id=' + encodeURIComponent(providerId) + '">عرض ملف مقدم الخدمة ←</a>'
      : '<p class="my-provider-link-hint">ربط إعلان الخدمة بملف النشاط يتم من خلال إدارة أسيوط عقار. <a href="https://wa.me/201024334156?text=%D8%A3%D8%B1%D8%BA%D8%A8%20%D9%81%D9%8A%20%D8%B1%D8%A8%D8%B7%20%D8%A5%D8%B9%D9%84%D8%A7%D9%86%20%D8%AE%D8%AF%D9%85%D8%AA%D9%8A%20%D8%A8%D9%85%D9%84%D9%81%20%D8%A7%D9%84%D9%86%D8%B4%D8%A7%D8%B7" target="_blank" rel="noopener noreferrer">تواصل مع الإدارة</a></p>';
    return '<article class="my-listing-card" data-kind="service" data-id="' + esc(x.id) + '">' +
      '<div class="my-listing-top"><span class="my-listing-status status-' + esc(x.status) + '">' + esc(SERVICE_STATUS[x.status] || x.status) + "</span><small>" + esc(x.category) + " · " + esc(x.listing_type) + "</small></div>" +
      "<h2>" + esc(x.title) + "</h2>" + photos(x.image_urls) + "<p>" + esc(x.description) + "</p>" +
      "<p><strong>الموقع:</strong> " + esc(x.city) + (x.area ? " · " + esc(x.area) : "") + "</p>" +
      "<p><strong>السعر:</strong> " + (x.price == null ? "عند التواصل" : money(x.price) + " " + esc(x.price_period || "")) + "</p>" +
      (details.length ? '<div class="my-listing-detail-chips">' + details.map(([k, v]) => "<span>" + esc(k.replace(/_/g, " ")) + ": " + esc(v) + "</span>").join("") + "</div>" : "") +
      (x.admin_notes ? '<p class="my-listing-note"><strong>ملاحظة الإدارة:</strong> ' + esc(x.admin_notes) + "</p>" : "") +
      providerSection + editState(x) +
      '<div class="my-listing-actions"><button type="button" class="btn btn-gold" data-act="edit">تعديل الإعلان</button><button type="button" class="btn btn-danger-soft" data-act="delete">حذف</button></div></article>';
  }

  async function loadMyServiceProviderLinks() {
    if (!services.length) return;
    const ids = services.map(row => String(row.id)).filter(id => /^[0-9a-f-]{36}$/i.test(id));
    if (!ids.length) return;
    try {
      const links = await api("marketplace_listing_provider_links?select=listing_id,directory_entity_id&listing_id=in.(" + ids.join(",") + ")");
      const byListing = new Map((Array.isArray(links) ? links : []).map(link => [String(link.listing_id), String(link.directory_entity_id)]));
      services.forEach(row => { row.provider_link = byListing.has(String(row.id)) ? { directory_entity_id: byListing.get(String(row.id)) } : null; });
    } catch (error) {
      console.warn("Existing marketplace provider links unavailable:", error);
    }
  }

  // ---------- Edit dialog ----------
  const OFFER_FIELDS = [
    ["title", "عنوان الإعلان", "text", { required: true, maxlength: 160, wide: true }],
    ["listing_purpose", "نوع الإعلان", "select", { options: [["تنازل", "تنازل عقاري"], ["بيع", "بيع مباشر"], ["إيجار", "إيجار"], ["استبدال", "استبدال"]] }],
    ["property_type", "نوع العقار", "select", { options: ["شقة", "عمارة", "برج", "منزل", "فيلا", "محل", "مكتب إداري", "عيادة طبية", "مخزن", "معرض", "مشروع عقاري", "أرض مطروحة للبناء", "أرض تنازل"].map(v => [v, v === "منزل" ? "منزل / بيت" : v]) }],
    ["city", "المدينة / المركز", "text", { list: "asyut-centers" }],
    ["area", "الحي / المنطقة", "text"],
    ["area_m2", "المساحة وتفاصيلها (م²)", "property-area", { maxlength: 240, placeholder: "مثال: ٢٢٠ م²، صافي أو شامل المناور" }],
    ["building_floors", "عدد الأدوار", "int"],
    ["building_units_count", "إجمالي عدد الشقق والوحدات", "int"],
    ["building_available_units_count", "عدد الشقق والوحدات المتاحة", "int"],
    ["bedrooms", "عدد الغرف وتفاصيلها", "property-bedrooms", { maxlength: 240, placeholder: "مثال: ٣ غرف نوم + ريسبشن" }],
    ["bathrooms", "الحمامات", "int"],
    ["total_price", "السعر أو تفاصيله (جنيه)", "property-price", { maxlength: 240, placeholder: "مثال: ١٣٠٠٠٠٠ جنيه أو ١٣ ألف للمتر" }],
    ["video_url", "رابط فيديو يوتيوب (اختياري)", "text", { maxlength: 2048, wide: true }],
    ["price_on_request", "عرض السعر عند التواصل بدلًا من كتابة مبلغ", "checkbox"],
    ["rental_period", "دورية الإيجار", "select", { options: [["شهري", "شهري"], ["سنوي", "سنوي"], ["يومي", "يومي"]] }],
    ["rental_furnishing", "حالة التأثيث", "select", { options: [["", "غير محدد"], ["مفروش", "مفروش"], ["نصف مفروش", "نصف مفروش"], ["غير مفروش", "غير مفروش"]] }],
    ["rental_security_deposit", "تأمين الإيجار (جنيه)", "number"],
    ["rental_minimum_months", "الحد الأدنى لمدة الإيجار (بالشهور)", "int"],
    ["down_payment", "المقدم", "number"],
    ["paid_amount", "إجمالي المدفوع", "number"],
    ["remaining_amount", "المبلغ المتبقي", "number"],
    ["monthly_installment", "القسط الشهري", "number"],
    ["remaining_installments", "عدد الأقساط المتبقية", "int"],
    ["assignment_fee", "رسوم التنازل", "number"],
    ["discount_amount", "قيمة الخصم", "number"],
    ["discount_percent", "نسبة الخصم (%)", "number"],
    ["developer_name", "المطور / الشركة", "text"],
    ["project_name", "اسم المشروع", "text"],
    ["contact_name", "اسم التواصل", "text"],
    ["contact_phone", "رقم التواصل", "tel", { required: true, maxlength: 30 }],
    ["land_area_m2", "مساحة الأرض (م²) — للأراضي", "number"],
    ["land_zoning", "استخدام الأرض — للأراضي", "text"],
    ["description", "الوصف", "textarea", { maxlength: 3000, wide: true }]
  ];
  const SERVICE_FIELDS = [
    ["title", "عنوان الإعلان", "text", { required: true, maxlength: 160, wide: true }],
    ["city", "المدينة / المركز", "text", { list: "asyut-centers" }],
    ["area", "الحي / المنطقة", "text"],
    ["price", "السعر بالجنيه (اتركه فارغًا = عند التواصل)", "number"],
    ["price_period", "فترة السعر (مثال: شهريًا)", "text"],
    ["contact_phone", "رقم التواصل", "tel", { required: true, maxlength: 30 }],
    ["whatsapp", "واتساب", "tel", { maxlength: 30 }],
    ["description", "الوصف", "textarea", { required: true, maxlength: 3000, wide: true }]
  ];

  const dialog = document.createElement("dialog");
  dialog.className = "my-edit-dialog";
  dialog.innerHTML = '<form method="dialog" class="my-edit-form" novalidate><div class="my-edit-head"><h2 id="myEditTitle">تعديل الإعلان</h2><button type="button" class="my-edit-close" data-close aria-label="إغلاق">×</button></div>' +
    '<p class="my-edit-intro" id="myEditIntro"></p><div class="my-edit-fields" id="myEditFields"></div>' +
    '<fieldset class="my-edit-photos"><legend>الصور</legend><div class="my-edit-photo-list" id="myEditPhotos"></div>' +
    '<label class="my-edit-add">＋ إضافة صور جديدة<input type="file" id="myEditFiles" accept="image/*" multiple data-camera-ready="1"></label><small id="myEditPhotoHint"></small></fieldset>' +
    '<fieldset class="my-edit-photos"><legend>فيديو العقار</legend><label class="my-edit-add">＋ اختيار فيديو MP4<input type="file" id="myEditVideoFile" accept="video/mp4,.mp4"></label><small>MP4 بحد أقصى 15 ميجابايت. اختيار ملف جديد يستبدل رابط الفيديو.</small></fieldset>' +
    '<p class="my-edit-status" id="myEditStatus" role="status" aria-live="polite"></p>' +
    '<div class="my-edit-foot"><button type="submit" class="btn btn-gold" id="myEditSave">حفظ التعديل</button><button type="button" class="btn btn-outline" data-close>إلغاء</button></div></form>' +
    '<datalist id="asyut-centers">' + ["مدينة أسيوط", "أسيوط الجديدة", "ديروط", "القوصية", "منفلوط", "أبنوب", "الفتح", "ساحل سليم", "البداري", "أبو تيج", "صدفا", "الغنايم"].map(v => '<option value="' + v + '">').join("") + "</datalist>";
  document.body.appendChild(dialog);
  const form = dialog.querySelector("form"), fieldsBox = $("myEditFields"), photoBox = $("myEditPhotos"), filesInput = $("myEditFiles"), videoInput = $("myEditVideoFile"), editStatus = $("myEditStatus");
  let editing = null; // { kind, row, fields, items:[{src, url?|file?|data?}] } — items[0] is the cover photo

  function fieldHtml([name, label, type, opt = {}], value) {
    const req = opt.required ? " required" : "", max = opt.maxlength ? ' maxlength="' + opt.maxlength + '"' : "";
    let control;
    if (type === "checkbox") {
      const checked = value === true || value === "true" || value === 1;
      control = '<input name="' + name + '" type="checkbox" value="true"' + (checked ? " checked" : "") + '>';
    } else if (type === "select") {
      const opts = opt.options.slice();
      if (value && !opts.some(([v]) => v === value)) opts.unshift([value, value]);
      control = '<select name="' + name + '"' + req + ">" + opts.map(([v, t]) => '<option value="' + esc(v) + '"' + (v === value ? " selected" : "") + ">" + esc(t) + "</option>").join("") + "</select>";
    } else if (type === "textarea") {
      control = '<textarea name="' + name + '" rows="4"' + req + max + ">" + esc(value) + "</textarea>";
    } else {
      const propertyKind = type.startsWith("property-") ? type.slice("property-".length) : "";
      const inputType = propertyKind ? "text" : type === "int" || type === "number" ? "number" : type;
      const step = type === "int" ? ' step="1" min="0"' : type === "number" ? ' step="any" min="0" inputmode="decimal"' : "";
      const inputmode = propertyKind ? ' inputmode="text"' : "";
      const detailsTarget = propertyKind === "area" ? "area_details" : propertyKind === "bedrooms" ? "bedrooms_details" : propertyKind === "price" ? "price_details" : "";
      const propertyAttrs = propertyKind ? ' data-property-text-field="' + propertyKind + '" data-details-target="' + detailsTarget + '"' : "";
      const placeholder = opt.placeholder ? ' placeholder="' + esc(opt.placeholder) + '"' : "";
      const hiddenDetails = detailsTarget ? '<input type="hidden" name="' + detailsTarget + '">' : "";
      control = '<input name="' + name + '" type="' + inputType + '"' + step + inputmode + propertyAttrs + placeholder + req + max + (opt.list ? ' list="' + opt.list + '"' : "") + (type === "tel" ? ' dir="ltr" inputmode="tel"' : "") + ' value="' + esc(value) + '">' + hiddenDetails;
    }
    return '<label class="' + (opt.wide ? "is-wide" : "") + '" data-field="' + name + '">' + esc(label) + control + "</label>";
  }

  function renderPhotos() {
    const max = editing.kind === "offer" ? MAX_OFFER_PHOTOS : MAX_SERVICE_PHOTOS;
    const all = editing.items;
    photoBox.innerHTML = all.length ? all.map((p, i) => '<figure class="' + (i === 0 ? "is-cover" : "") + '"><img src="' + esc(p.src) + '" alt="">' +
      '<button type="button" class="my-edit-remove" data-remove="' + i + '" aria-label="حذف الصورة">×</button>' +
      (i === 0 ? '<figcaption class="my-edit-cover-tag">★ صورة الغلاف</figcaption>' : '<button type="button" class="my-edit-cover" data-cover="' + i + '">اجعلها الغلاف</button>') +
      (p.url ? "" : '<span class="my-edit-new">جديدة</span>') + "</figure>").join("") : '<p class="my-edit-empty">لا توجد صور.</p>';
    $("myEditPhotoHint").textContent = all.length + " / " + max + " صور — «صورة الغلاف» هي اللي بتظهر في مربع الإعلان الخارجي. اضغط «اجعلها الغلاف» لتغييرها، و× للحذف.";
    filesInput.disabled = all.length >= max;
  }

  // Bedrooms only for homes; bathrooms not for land/projects (same rule as the add form).
  function syncTypeFields() {
    const typeSel = fieldsBox.querySelector('[name="property_type"]');
    if (!typeSel) return;
    const t = String(typeSel.value || "");
    const kind = window.LAYAN_PROPERTY_KIND ? window.LAYAN_PROPERTY_KIND(t)
      : /مشروع|كمبوند|طرح/.test(t) ? "project" : /أرض|ارض/.test(t) ? "land"
      : /عمارة|برج/.test(t) ? "building"
      : /شقة|فيلا|دوبلكس|دوبليكس|روف|استوديو|ستوديو|منزل|بيت|شاليه|سكني/.test(t) ? "residential" : "commercial";
    const beds = fieldsBox.querySelectorAll('[data-field="bedrooms"], [data-field="bedrooms_details"]'), bath = fieldsBox.querySelector('[data-field="bathrooms"]');
    beds.forEach(bed => { bed.hidden = kind !== "residential"; if (bed.hidden) { const input = bed.querySelector("input"); if (input) input.value = ""; } });
    if (bath) bath.hidden = kind === "land" || kind === "project" || kind === "building";
    const building = fieldsBox.querySelectorAll('[data-field="building_floors"], [data-field="building_units_count"], [data-field="building_available_units_count"]');
    building.forEach(label => {
      label.hidden = kind !== "building";
      const control = label.querySelector("input, select, textarea");
      if (control) {
        control.disabled = kind !== "building";
        if (kind !== "building") control.value = "";
      }
    });
    const land = fieldsBox.querySelectorAll('[data-field="land_area_m2"], [data-field="land_zoning"]');
    land.forEach(n => { n.hidden = kind !== "land"; });
  }
  function syncPurposeFields() {
    const purpose = fieldsBox.querySelector('[name="listing_purpose"]')?.value || "";
    const groups = [
      { fields: ["discount_amount", "discount_percent"], visible: purpose === "بيع" },
      { fields: ["rental_period", "rental_furnishing", "rental_security_deposit", "rental_minimum_months"], visible: purpose === "إيجار" },
      { fields: ["down_payment", "paid_amount", "remaining_amount", "monthly_installment", "remaining_installments", "assignment_fee"], visible: purpose === "تنازل" }
    ];
    groups.forEach(group => group.fields.forEach(name => {
      const label = fieldsBox.querySelector('[data-field="' + name + '"]');
      const control = label?.querySelector("input, select, textarea");
      if (label) label.hidden = !group.visible;
      if (control) control.disabled = !group.visible;
    }));
    const priceLabel = fieldsBox.querySelector('[data-field="total_price"]')?.firstChild;
    if (priceLabel?.nodeType === 3) priceLabel.textContent = purpose === "استبدال" ? "فرق السعر المطلوب (جنيه)" : "السعر أو تفاصيله (جنيه)";
    const priceRequestLabel = fieldsBox.querySelector('[data-field="price_on_request"]')?.firstChild;
    if (priceRequestLabel?.nodeType === 3) priceRequestLabel.textContent = purpose === "استبدال" ? "عرض فرق السعر عند التواصل بدلًا من كتابة مبلغ" : "عرض السعر عند التواصل بدلًا من كتابة مبلغ";
  }
  fieldsBox.addEventListener("change", e => {
    if (e.target.name === "property_type") syncTypeFields();
    if (e.target.name === "listing_purpose") syncPurposeFields();
  });

  function openEdit(kind, row) {
    const fields = kind === "offer" ? OFFER_FIELDS : SERVICE_FIELDS;
    const source = row.update_status === "pending" && row.pending_update ? { ...row, ...row.pending_update } : row;
    editing = { kind, row, source, fields, items: (Array.isArray(source.image_urls) ? source.image_urls : []).filter(v => typeof v === "string").map(u => ({ src: u, url: u })), videoFile: null };
    $("myEditTitle").textContent = "تعديل: " + (row.title || "الإعلان");
    const published = kind === "offer" ? ["available", "reserved", "sold"].includes(row.status) : row.status === "approved";
    $("myEditIntro").textContent = published
      ? "إعلانك منشور. التعديل هيتبعت للإدارة للمراجعة، والنسخة الحالية هتفضل ظاهرة للناس لحد ما يتم الاعتماد."
      : "إعلانك لسه في المراجعة. التعديل هيتحفظ في نفس الطلب قبل النشر.";
    const propertyText = window.ASYUT_PROPERTY_TEXT_FIELDS;
    const editValue = name => name === "area_m2" ? (propertyText?.compose(source.area_m2, source.area_details) ?? source.area_m2 ?? "")
      : name === "bedrooms" ? (propertyText?.compose(source.bedrooms, source.bedrooms_details) ?? source.bedrooms ?? "")
      : name === "total_price" ? (propertyText?.compose(source.total_price, source.price_details) ?? source.total_price ?? "")
      : source[name] ?? "";
    fieldsBox.innerHTML = fields.map(f => fieldHtml(f, editValue(f[0]))).join("");
    editStatus.textContent = "";
    filesInput.value = "";
    if (videoInput) videoInput.value = "";
    editStatus.textContent = "";
    renderPhotos();
    syncTypeFields();
    syncPurposeFields();
    $("myEditSave").disabled = false;
    dialog.showModal();
  }

  async function serviceDataUrl(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
    if (typeof window.LAYAN_WATERMARK === "function") window.LAYAN_WATERMARK(ctx, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", .68);
    if (data.length > 380000) throw Error("إحدى الصور كبيرة بعد الضغط؛ اختر صورة أصغر.");
    return data;
  }

  filesInput.addEventListener("change", async () => {
    if (!editing) return;
    const max = editing.kind === "offer" ? MAX_OFFER_PHOTOS : MAX_SERVICE_PHOTOS;
    const files = Array.from(filesInput.files || []);
    filesInput.value = "";
    for (const file of files) {
      if (editing.items.length >= max) { editStatus.textContent = "وصلت للحد الأقصى (" + max + " صور)."; break; }
      if (file.size > 15 * 1024 * 1024) { editStatus.textContent = "حجم الصورة يجب ألا يتجاوز 15 ميجابايت."; continue; }
      try {
        if (editing.kind === "offer") {
          const jpg = typeof window.LAYAN_TO_JPEG === "function" ? await window.LAYAN_TO_JPEG(file) : file;
          editing.items.push({ file: jpg, src: URL.createObjectURL(jpg) });
        } else {
          const data = await serviceDataUrl(file);
          editing.items.push({ data, src: data });
        }
      } catch (e) { editStatus.textContent = e.message || "تعذر قراءة الصورة. جرّب صورة أخرى."; }
    }
    renderPhotos();
  });
  videoInput?.addEventListener("change", async () => {
    if (!editing || editing.kind !== "offer") return;
    const file = videoInput.files?.[0] || null;
    editing.videoFile = null;
    if (!file) return;
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (file.type !== "video/mp4" || file.size < 12 || file.size > 15 * 1024 * 1024 ||
        String.fromCharCode(...head.slice(4, 8)) !== "ftyp") {
      videoInput.value = "";
      editStatus.textContent = "اختر فيديو MP4 سليمًا لا يتجاوز 15 ميجابايت.";
      return;
    }
    editing.videoFile = file;
    editStatus.textContent = "سيُرفع الفيديو الجديد عند حفظ التعديل، ويستبدل الرابط الحالي.";
  });
  photoBox.addEventListener("click", e => {
    if (!editing) return;
    const rm = e.target.closest("[data-remove]"), cv = e.target.closest("[data-cover]");
    if (rm) editing.items.splice(Number(rm.dataset.remove), 1);
    else if (cv) editing.items.unshift(editing.items.splice(Number(cv.dataset.cover), 1)[0]);
    else return;
    renderPhotos();
  });
  dialog.addEventListener("click", e => { if (e.target.closest("[data-close]")) dialog.close(); });

  function readChanges() {
    const fd = new FormData(form), changes = {};
    const propertyDetails = {};
    let parsedPrice = null;
    for (const [name, label, type, opt = {}] of editing.fields) {
      let v = type === "checkbox"
        ? Boolean(form.elements.namedItem(name)?.checked)
        : String(fd.get(name) ?? "").trim();
      if (type !== "checkbox" && opt.required && !v) throw Error("املأ خانة «" + label + "».");
      if (type.startsWith("property-")) {
        const kind = type.slice("property-".length);
        const parsed = window.ASYUT_PROPERTY_TEXT_FIELDS?.parse(v, kind) || { number: v === "" ? null : Number(v), details: null };
        const detailsName = kind === "area" ? "area_details" : kind === "bedrooms" ? "bedrooms_details" : "price_details";
        propertyDetails[detailsName] = parsed.details || null;
        if (kind === "price") parsedPrice = parsed;
        v = kind === "price" ? (parsed.number ?? 0) : parsed.number;
      } else if (type === "number" || type === "int") {
        if (v === "") v = null;
        else { const n = Number(v); if (!Number.isFinite(n) || n < 0) throw Error("قيمة غير صحيحة في «" + label + "»."); v = type === "int" ? Math.round(n) : n; }
      } else if (type !== "checkbox" && v === "" && !opt.required) v = null;
      const old = editing.row[name] ?? (type === "checkbox" ? false : null);
      const same = old === v || (old != null && v != null && String(old) === String(v));
      if (!same) changes[name] = v;
    }
    Object.entries(propertyDetails).forEach(([name, value]) => {
      const old = editing.row[name] ?? null;
      const same = old === value || (old != null && value != null && String(old) === String(value));
      if (!same) changes[name] = value;
    });
    if (parsedPrice) {
      const requested = parsedPrice.number === null || Boolean(form.elements.namedItem("price_on_request")?.checked);
      const old = editing.row.price_on_request === true;
      if (old !== requested) changes.price_on_request = requested;
    }
    if (editing.kind === "offer") {
      if (changes.video_url !== undefined) changes.video_staging_path = null;
      else if (editing.source?.video_staging_path) changes.video_staging_path = editing.source.video_staging_path;
    }
    if (changes.title !== undefined && String(changes.title).length < 3) throw Error("العنوان قصير جدًا.");
    const editedType = String(fieldsBox.querySelector('[name="property_type"]')?.value || "");
    if (editedType === "عمارة" || editedType === "برج") {
      const getInt = name => {
        const raw = String(fd.get(name) ?? "").trim();
        return raw === "" ? null : Number(raw);
      };
      const floors = getInt("building_floors");
      const total = getInt("building_units_count");
      const available = getInt("building_available_units_count");
      if (floors !== null && (!Number.isInteger(floors) || floors < 1 || floors > 200)) throw Error("عدد الأدوار يجب أن يكون من 1 إلى 200.");
      if (total !== null && (!Number.isInteger(total) || total < 1 || total > 10000)) throw Error("إجمالي عدد الوحدات يجب أن يكون من 1 إلى 10000.");
      if (available !== null && (!Number.isInteger(available) || available < 0 || available > 10000)) throw Error("عدد الوحدات المتاحة يجب أن يكون رقمًا صحيحًا.");
      if (available !== null && total !== null && available > total) throw Error("عدد الوحدات المتاحة لا يمكن أن يتجاوز إجمالي عدد الوحدات.");
    }
    return changes;
  }

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!editing) return;
    const button = $("myEditSave");
    let uploaded = [], uploadedVideo = null, saveAttempted = false, updateSaved = false;
    try {
      const changes = readChanges();
      button.disabled = true;
      if (editing.kind === "offer") {
        if (editing.videoFile) {
          editStatus.textContent = "جارٍ رفع فيديو العقار الجديد...";
          uploadedVideo = await auth.uploadPropertyVideo(editing.videoFile);
          changes.video_staging_path = uploadedVideo;
          changes.video_url = null;
        }
        const fresh = editing.items.filter(it => it.file);
        if (fresh.length) {
          editStatus.textContent = "جارٍ رفع الصور الجديدة...";
          uploaded = await auth.uploadImages(fresh.map(it => it.file));
        }
        let n = 0;
        const images = editing.items.map(it => it.url || (it.file ? uploaded[n++] : null)).filter(Boolean);
        if (JSON.stringify(images) !== JSON.stringify(editing.row.image_urls || [])) changes.image_urls = images;
      } else {
        const images = editing.items.map(it => it.url || it.data).filter(Boolean);
        if (JSON.stringify(images) !== JSON.stringify(editing.row.image_urls || [])) changes.image_urls = images;
      }
      if (!Object.keys(changes).length) { editStatus.textContent = "لم تغيّر أي بيانات."; button.disabled = false; return; }
      editStatus.textContent = "جارٍ حفظ التعديل...";
      // A lost network response can leave the server-side update committed.
      // From this point, retain newly uploaded media unless the server confirms
      // a definite HTTP rejection; never risk deleting a file a pending edit uses.
      saveAttempted = true;
      const result = editing.kind === "offer"
        ? await rpc("layan_owner_update_offer", { p_id: Number(editing.row.id), p_changes: changes })
        : await rpc("layan_owner_update_service", { p_id: editing.row.id, p_changes: changes });
      // Once the server confirms the update, uploaded media may be referenced by
      // the pending edit. A later UI refresh failure must never delete that media.
      updateSaved = true;
      dialog.close();
      say(result === "pending"
        ? "تم إرسال التعديل للإدارة ✓ — النسخة المنشورة هتفضل ظاهرة لحد ما يتم الاعتماد."
        : result === "unchanged" ? "لم تتغير أي بيانات." : "تم حفظ التعديل ✓ — الإعلان في انتظار المراجعة قبل النشر.");
      await load({ preserveOnError: true });
    } catch (err) {
      const definiteRejection = Number(err?.status) >= 400 && Number(err?.status) < 500;
      if ((!saveAttempted || definiteRejection) && !updateSaved && uploadedVideo) auth.deleteUploadedPropertyVideo?.(uploadedVideo).catch(() => {});
      if ((!saveAttempted || definiteRejection) && !updateSaved && uploaded.length) auth.deleteUploadedImages?.(uploaded).catch(() => {});
      if (updateSaved) {
        say("تم حفظ التعديل بالفعل، لكن تعذر تحديث الشاشة. حدّث الصفحة لمشاهدة البيانات الجديدة.");
      } else {
        editStatus.textContent = notReady(err) ? "خاصية التعديل قيد التفعيل الآن — جرّب بعد قليل." : (err.message || "تعذر حفظ التعديل.");
      }
      button.disabled = false;
    }
  });

  // ---------- Card actions ----------
  async function onAction(e) {
    const btn = e.target.closest("[data-act]"); if (!btn) return;
    const card = btn.closest("[data-id]"), kind = card.dataset.kind, id = card.dataset.id;
    const row = (kind === "offer" ? offers : services).find(x => String(x.id) === id);
    if (!row) return;
    const act = btn.dataset.act;
    if (act === "edit") return openEdit(kind, row);
    if (act === "delete" && btn.dataset.confirm !== "1") {
      btn.dataset.confirm = "1"; btn.textContent = "اضغط مرة تانية لتأكيد الحذف";
      setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = ""; btn.textContent = "حذف"; } }, 5000);
      return;
    }
    btn.disabled = true;
    try {
      if (act === "delete") {
        await rpc(kind === "offer" ? "layan_owner_delete_offer" : "layan_owner_delete_service", { p_id: kind === "offer" ? Number(id) : id });
        say("تم حذف الإعلان.");
      } else {
        await rpc("layan_owner_set_offer_status", { p_id: Number(id), p_status: act });
        say(act === "sold" ? "تم تعليم الإعلان «تم البيع / التأجير» واختفى من العروض المتاحة." : "تمت إعادة نشر الإعلان.");
      }
      await load();
    } catch (err) {
      say(notReady(err) ? "هذه الخاصية قيد التفعيل الآن — جرّب بعد قليل." : (err.message || "تعذر تنفيذ الطلب."));
      btn.disabled = false;
    }
  }
  grid.addEventListener("click", onAction);
  propertyGrid?.addEventListener("click", onAction);

  // ---------- Loading ----------
  const EXTRA = ",pending_update,update_status,update_notes";
  const SERVICE_COLS = "id,category,listing_type,title,description,city,area,price,price_period,contact_phone,whatsapp,status,admin_notes,details,image_urls,created_at";
  const OFFER_COLS = "id,title,property_type,listing_purpose,city,area,area_m2,area_details,bedrooms_details,price_details,video_url,video_staging_path,building_floors,building_units_count,building_available_units_count,bedrooms,bathrooms,total_price,price_on_request,down_payment,paid_amount,remaining_amount,monthly_installment,remaining_installments,assignment_fee,discount_amount,discount_percent,developer_name,project_name,contact_name,contact_phone,land_area_m2,land_zoning,rental_period,rental_furnishing,rental_security_deposit,rental_minimum_months,description,image_urls,status,verification_notes,created_at";
  async function fetchMine(table, cols, owner) {
    const q = c => table + "?select=" + c + "&owner_id=eq." + owner + "&order=created_at.desc";
    const legacyCols = cols.split(",").filter(name =>
      !["rental_period", "rental_furnishing", "rental_security_deposit", "rental_minimum_months", "building_floors", "building_units_count", "building_available_units_count", "area_details", "bedrooms_details", "price_details", "video_url", "video_staging_path"].includes(name)
    ).join(",");
    let lastError;
    for (const selected of [cols + EXTRA, cols, legacyCols + EXTRA, legacyCols]) {
      try { return await api(q(selected)); }
      catch (e) {
        lastError = e;
        if (!(e.code === "42703" || e.status === 400 || /column .* does not exist|schema cache|PGRST204/i.test(String(e.message || e)))) throw e;
      }
    }
    throw lastError;
  }
  async function load(options = {}) {
    const preserveOnError = options.preserveOnError === true;
    try {
      const session = await auth.requireAuthenticated();
      const owner = encodeURIComponent(session.user.id);
      [services, offers] = await Promise.all([fetchMine("marketplace_listings", SERVICE_COLS, owner), fetchMine("property_offers", OFFER_COLS, owner)]);
      await loadMyServiceProviderLinks();
      grid.innerHTML = services.length ? services.map(serviceCard).join("") : '<p class="my-listings-empty">لا توجد إعلانات في سوق الخدمات حتى الآن. <a href="./marketplace.html">أضف خدمة</a></p>';
      if (propertyGrid) propertyGrid.innerHTML = offers.length ? offers.map(offerCard).join("") : '<p class="my-listings-empty">لا توجد إعلانات عقارية مرتبطة بحسابك حتى الآن. <a href="./?add=1">أضف عقارك</a></p>';
      if (!/✓|تم /.test(status.textContent)) status.textContent = "دي إعلاناتك أنت بس — تقدر تعدّلها أو تحذفها في أي وقت.";
    } catch (e) {
      if (preserveOnError) {
        say("تم حفظ التعديل، لكن تعذر تحديث القائمة الآن. حدّث الصفحة لمشاهدة النسخة المحدّثة.");
        return;
      }
      status.textContent = e.message || "سجّل الدخول من الصفحة الرئيسية ثم افتح إعلاناتي مرة أخرى.";
      grid.innerHTML = '<a class="btn btn-gold" href="./">تسجيل الدخول</a>';
      if (propertyGrid) propertyGrid.innerHTML = "";
    }
  }

  async function loadBusinessRequests() {
    const supplierGrid = $("mySupplierRequestsGrid");
    if (!supplierGrid) return;
    try {
      const session = await auth.requireAuthenticated(), owner = encodeURIComponent(session.user.id);
      const suppliers = await api("supplier_ads?select=id,business_name,category,title,status,created_at&owner_id=eq." + owner + "&order=created_at.desc");
      const labels = { pending: "قيد المراجعة", active: "منشور", approved: "منشور", needs_changes: "مطلوب استكمال البيانات", rejected: "مرفوض", paused: "موقوف" };
      supplierGrid.innerHTML = suppliers?.length ? suppliers.map(x => '<article class="my-listing-card"><div class="my-listing-top"><span class="my-listing-status">' + esc(labels[x.status] || x.status || "غير محدد") + "</span><small>" + esc(x.category || "") + "</small></div><h2>" + esc(x.title) + "</h2><p><strong>النشاط:</strong> " + esc(x.business_name) + "</p></article>").join("") : '<p class="my-listings-empty">لا توجد طلبات إعلانات موردين مرتبطة بحسابك.</p>';
    } catch (e) {
      supplierGrid.innerHTML = '<p class="my-listings-empty">تعذر تحميل طلبات إعلانات الموردين الآن. ' + esc(e.message || "حاول تحديث الصفحة.") + "</p>";
    }
  }

  load();
  loadBusinessRequests();
});
