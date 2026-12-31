// ASYUT AQAR — unified admin control for public content placement and priority.
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
  const dateInput = value => {
    if (!value) return "";
    const d = new Date(value);
    if (!Number.isFinite(d.getTime())) return "";
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  };
  const dateStart = value => value ? new Date(value + "T00:00:00").toISOString() : null;
  const dateEnd = value => value ? new Date(value + "T23:59:59.999").toISOString() : null;

  const ORGANIC_SLOTS = {
    home_properties: "الرئيسية — العقارات",
    offers: "صفحة العقارات",
    marketplace: "سوق الخدمات",
    featured_properties: "الإعلانات المميزة — العقارات",
    featured_services: "الإعلانات المميزة — الخدمات",
    company_directory: "دليل الشركات",
    marketplace_profiles: "مقدمو الخدمات",
    directory_entities: "الجهات العقارية",
    directory_projects: "المشروعات",
    directory_areas: "المناطق",
    directory_opportunities: "الطروحات والفرص"
  };
  const SUPPLIER_SLOTS = {
    home: "الصفحة الرئيسية",
    offers: "صفحة العقارات",
    marketplace: "سوق الخدمات",
    featured: "صفحة الإعلانات المميزة",
    property_details: "داخل تفاصيل العقار",
    company_directory: "صفحة الشركات"
  };
  const TYPE_FIELD = {
    property_offer: "property_offer_id",
    marketplace_listing: "marketplace_listing_id",
    company_profile: "company_profile_id",
    directory_entity: "directory_entity_id",
    directory_project: "directory_project_id",
    directory_area: "directory_area_id",
    directory_opportunity: "directory_opportunity_id"
  };
  const PAGE_SIZE = 12;
  const placementOrder = window.AsyutContentPlacementOrder;
  const saveFeedback = new Map();

  let admin = null;
  let organic = [];
  let placements = [];
  let suppliers = [];
  let sponsors = [];
  let page = 0;
  let loadErrors = [];
  let ready = false;

  function setStatus(message, isError = false) {
    const node = $("contentPlacementsStatus");
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("is-error", !!isError);
  }

  function request(path, options = {}) {
    if (!admin?.request) throw new Error("جلسة الإدارة غير جاهزة.");
    return admin.request("/rest/v1/" + path, options);
  }

  function placementId(type, id) {
    return String(type) + ":" + String(id ?? "");
  }

  function rowType(row) {
    for (const [type, field] of Object.entries(TYPE_FIELD)) {
      if (row?.[field] !== null && row?.[field] !== undefined) return type;
    }
    return "";
  }

  function placementsFor(type, id) {
    const field = TYPE_FIELD[type];
    return field ? placements.filter(row => String(row[field]) === String(id)) : [];
  }

  function organicPlacementRows(key) {
    return placements.filter(row => {
      if (row.placement_key !== key || !isPlacementCurrent(row)) return false;
      const type = rowType(row);
      const field = TYPE_FIELD[type];
      return !!field && organic.some(item =>
        item.type === type && String(item.id) === String(row[field])
      );
    });
  }

  function isPlacementCurrent(row) {
    const now = Date.now();
    if (row?.is_active !== true) return false;
    const start = row.starts_at ? Date.parse(row.starts_at) : NaN;
    const end = row.ends_at ? Date.parse(row.ends_at) : NaN;
    const highlightEnd = row.highlight_until ? Date.parse(row.highlight_until) : NaN;
    const highlightExpired = row.is_highlighted === true &&
      Number.isFinite(highlightEnd) && highlightEnd <= now;
    return (!Number.isFinite(start) || start <= now) &&
      (!Number.isFinite(end) || end > now) &&
      !highlightExpired;
  }

  function allowedSlots(item) {
    if (item.type === "property_offer") return ["home_properties", "offers", "featured_properties"];
    if (item.type === "marketplace_listing") return ["marketplace", "featured_services"];
    if (item.type === "company_profile") return ["company_directory"];
    if (item.type === "directory_entity") {
      const out = [];
      const companyKinds = ["marketing", "brokerage", "developer", "sales_office"];
      const companyCategories = ["real_estate_marketing", "real_estate_brokerage", "real_estate_sales", "real_estate_development"];
      if (companyKinds.includes(item.entity_type) || companyCategories.includes(item.service_category)) out.push("company_directory");
      if (item.service_category || item.marketplace_category || ["contractor", "consultant"].includes(item.entity_type)) out.push("marketplace_profiles");
      if (["developer", "public_authority"].includes(item.entity_type) || item.service_category === "real_estate_development") out.push("directory_entities");
      return [...new Set(out)];
    }
    if (item.type === "directory_project") return ["directory_projects"];
    if (item.type === "directory_area") return ["directory_areas"];
    if (item.type === "directory_opportunity") return ["directory_opportunities"];
    return [];
  }

  function titleOf(item) {
    return item.title || item.name_ar || item.company_name || "محتوى منشور";
  }

  function subtitleOf(item) {
    const bits = [];
    if (item.category) bits.push(item.category);
    if (item.entity_type) bits.push(item.entity_type);
    if (item.service_category) bits.push(item.service_category);
    if (item.project_type) bits.push(item.project_type);
    if (item.city) bits.push(item.city);
    if (item.area) bits.push(item.area);
    if (item.status) bits.push("الحالة: " + item.status);
    return bits.join(" · ");
  }

  function renderOrganicSlot(item, key) {
    const row = placementsFor(item.type, item.id).find(p => p.placement_key === key);
    const selected = !!row;
    const active = row ? row.is_active === true : true;
    const slotRows = organicPlacementRows(key);
    const order = row
      ? (placementOrder.positionFor(slotRows, TYPE_FIELD[item.type], item.id) || 1)
      : 1;
    const featuredSlot = key.startsWith("featured_");
    const highlighted = featuredSlot || row?.is_highlighted === true;
    return '<div class="cp-slot" data-cp-slot="' + esc(key) + '">' +
      '<label class="cp-slot-select"><input type="checkbox" data-cp-selected ' + (selected ? "checked" : "") + '><span>' + esc(ORGANIC_SLOTS[key]) + '</span></label>' +
      '<label>الترتيب داخل المكان<input type="number" step="1" min="1" max="100000" data-cp-order value="' + order + '" ' + (!selected ? "disabled" : "") + '></label>' +
      '<label class="cp-inline-check"><input type="checkbox" data-cp-active ' + (active ? "checked" : "") + ' ' + (!selected ? "disabled" : "") + '> ظاهر للزوار</label>' +
      '<label class="cp-inline-check"><input type="checkbox" data-cp-highlight ' + (highlighted ? "checked" : "") + ' ' + (!selected || featuredSlot ? "disabled" : "") + '>' + (featuredSlot ? 'مميز تلقائيًا بهذه المساحة' : 'مميز في هذا المكان') + '</label>' +
      '<label>بداية الظهور<input type="date" data-cp-start value="' + esc(dateInput(row?.starts_at)) + '" ' + (!selected ? "disabled" : "") + '></label>' +
      '<label>نهاية الظهور<input type="date" data-cp-end value="' + esc(dateInput(row?.ends_at)) + '" ' + (!selected ? "disabled" : "") + '></label>' +
      '<label>انتهاء التمييز<input type="date" data-cp-highlight-end value="' + esc(dateInput(row?.highlight_until)) + '" ' + (!selected ? "disabled" : "") + '></label>' +
      '</div>';
  }

  function renderOrganicCard(item) {
    const slots = allowedSlots(item);
    const current = placementsFor(item.type, item.id);
    const active = current.filter(isPlacementCurrent).length;
    return '<article class="cp-card" data-cp-card data-kind="' + esc(item.type) + '" data-id="' + esc(item.id) + '">' +
      '<div class="cp-card-head"><div><span class="cp-kind">' + esc(item.label) + '</span><h3>' + esc(titleOf(item)) + '</h3><p>' + esc(subtitleOf(item)) + '</p></div>' +
      '<span class="cp-state ' + (active ? "is-live" : current.length ? "is-hidden" : "is-empty") + '">' +
      (active ? active + " مواضع نشطة" : current.length ? "مخفي" : "بدون ترتيب") + '</span></div>' +
      (slots.length ? '<div class="cp-slot-grid">' + slots.map(key => renderOrganicSlot(item, key)).join("") + '</div>' :
        '<p class="cp-note">لا توجد مساحة عرض معرفة لهذا التصنيف حتى الآن.</p>') +
      '<div class="cp-card-foot"><small>معرّف السجل: <code>' + esc(item.id) + '</code></small><button type="button" class="btn btn-gold" data-cp-save>حفظ إعدادات الظهور</button></div>' +
      (saveFeedback.has(placementId(item.type, item.id)) ? '<p class="cp-card-feedback ' + (saveFeedback.get(placementId(item.type, item.id)).isError ? "is-error" : "is-success") + '" data-cp-card-feedback role="status" aria-live="polite">' + esc(saveFeedback.get(placementId(item.type, item.id)).message) + '</p>' : '<p class="cp-card-feedback" data-cp-card-feedback role="status" aria-live="polite" hidden></p>') +
      '</article>';
  }

  function supplierOrder(ad, key, index) {
    const order = ad.placement_order && Object.prototype.hasOwnProperty.call(ad.placement_order, key)
      ? Number(ad.placement_order[key]) : index;
    return Number.isFinite(order) ? order : index;
  }

  function renderSupplierCard(ad, index) {
    const selected = Array.isArray(ad.placement_keys) ? ad.placement_keys : ["home", "offers", "marketplace", "featured"];
    const labels = (selected || []).map(key => SUPPLIER_SLOTS[key]).filter(Boolean);
    return '<article class="cp-card" data-cp-supplier data-id="' + esc(ad.id) + '">' +
      '<div class="cp-card-head"><div><span class="cp-kind">إعلان ممول · ' + esc(ad.status) + '</span><h3>' + esc(ad.title) + '</h3><p>' + esc(ad.business_name) + ' · ' + esc(ad.category) + '</p><small>الأماكن الحالية: ' + esc(labels.join(" · ") || "غير محددة") + '</small></div>' +
      '<span class="cp-state ' + (ad.status === "active" ? "is-live" : "is-hidden") + '">' + esc(ad.status) + '</span></div>' +
      '<div class="cp-supplier-grid">' + Object.entries(SUPPLIER_SLOTS).map(([key, label]) =>
        '<div class="cp-supplier-slot"><label class="cp-slot-select"><input type="checkbox" data-cp-supplier-slot value="' + esc(key) + '" ' + (selected.includes(key) ? "checked" : "") + '><span>' + esc(label) + '</span></label>' +
        '<label>الترتيب<input type="number" step="1" data-cp-supplier-order="' + esc(key) + '" value="' + supplierOrder(ad, key, index) + '" ' + (!selected.includes(key) ? "disabled" : "") + '></label></div>'
      ).join("") + '</div>' +
      '<div class="cp-card-foot"><small>يحافظ على حالة الإعلان ومدته؛ يتم تعديل أماكن الظهور وترتيبها فقط.</small><button type="button" class="btn btn-gold" data-cp-save-supplier>حفظ أماكن الإعلان</button></div>' +
      '</article>';
  }

  function renderSponsorCard(sponsor) {
    const tierLabel = sponsor.tier === "partner" ? "شركاء النجاح" : "الراعي الرسمي";
    return '<article class="cp-card" data-cp-sponsor data-id="' + esc(sponsor.id) + '">' +
      '<div class="cp-card-head"><div><span class="cp-kind">راعٍ / شريك</span><h3>' + esc(sponsor.name) + '</h3><p>' + esc(tierLabel) + '</p></div>' +
      '<span class="cp-state ' + (sponsor.is_active ? "is-live" : "is-hidden") + '">' + (sponsor.is_active ? "مفعّل" : "مخفي") + '</span></div>' +
      '<div class="cp-sponsor-grid">' +
      '<label>مكان الظهور<select data-cp-sponsor-tier><option value="official" ' + (sponsor.tier === "official" ? "selected" : "") + '>الراعي الرسمي في الرئيسية</option><option value="partner" ' + (sponsor.tier === "partner" ? "selected" : "") + '>شريك النجاح</option></select></label>' +
      '<label>الترتيب<input type="number" step="1" data-cp-sponsor-order value="' + (Number(sponsor.sort_order) || 0) + '"></label>' +
      '<label class="cp-inline-check"><input type="checkbox" data-cp-sponsor-active ' + (sponsor.is_active ? "checked" : "") + '> مفعّل للزوار</label>' +
      '<label>بداية الظهور<input type="date" data-cp-sponsor-start value="' + esc(dateInput(sponsor.starts_at)) + '"></label>' +
      '<label>نهاية الظهور<input type="date" data-cp-sponsor-end value="' + esc(dateInput(sponsor.ends_at)) + '"></label>' +
      '</div><div class="cp-card-foot"><small>يظل الشعار والرابط والنصوص كما هي؛ هذه الشاشة تتحكم في موقعه وترتيبه وظهوره فقط.</small><button type="button" class="btn btn-gold" data-cp-save-sponsor>حفظ إعداد الراعي</button></div>' +
      '</article>';
  }

  function allItems() {
    return [
      ...organic,
      ...suppliers.map(row => ({ ...row, type: "supplier_ad", label: "إعلان ممول" })),
      ...sponsors.map(row => ({ ...row, type: "platform_sponsor", label: "راعٍ / شريك" }))
    ];
  }

  function isPlaced(item) {
    if (item.type === "supplier_ad") return Array.isArray(item.placement_keys) && item.placement_keys.length > 0;
    if (item.type === "platform_sponsor") return !!item.tier;
    return placementsFor(item.type, item.id).length > 0;
  }

  function isHidden(item) {
    if (item.type === "supplier_ad") return item.status !== "active";
    if (item.type === "platform_sponsor") return !item.is_active;
    const rows = placementsFor(item.type, item.id);
    return rows.length > 0 && rows.every(row => !isPlacementCurrent(row));
  }

  function renderSummary() {
    const total = organic.reduce((sum, item) => sum + placementsFor(item.type, item.id).filter(isPlacementCurrent).length, 0);
    const properties = organic.filter(x => x.type === "property_offer").length;
    const services = organic.filter(x => x.type === "marketplace_listing").length;
    const profiles = organic.filter(x => ["company_profile", "directory_entity", "directory_project", "directory_area", "directory_opportunity"].includes(x.type)).length;
    const box = $("contentPlacementsSummary");
    if (box) box.innerHTML =
      '<div><strong>' + properties + '</strong><span>العقارات المنشورة</span></div>' +
      '<div><strong>' + services + '</strong><span>الخدمات المنشورة</span></div>' +
      '<div><strong>' + profiles + '</strong><span>ملفات الشركات والدليل</span></div>' +
      '<div><strong>' + total + '</strong><span>المواضع النشطة</span></div>';
  }

  function matchesFilter(item) {
    const query = ($("contentPlacementsSearch")?.value || "").trim().toLocaleLowerCase("ar");
    const type = $("contentPlacementsType")?.value || "all";
    const visibility = $("contentPlacementsVisibility")?.value || "all";
    if (type !== "all" && item.type !== type) return false;
    if (visibility === "placed" && !isPlaced(item)) return false;
    if (visibility === "unplaced" && isPlaced(item)) return false;
    if (visibility === "hidden" && !isHidden(item)) return false;
    const text = [titleOf(item), item.business_name, item.category, item.city, item.area, item.entity_type, item.service_category, item.project_type, item.tier]
      .filter(Boolean).join(" ").toLocaleLowerCase("ar");
    return !query || text.includes(query);
  }

  function render() {
    const box = $("contentPlacementsList");
    if (!box) return;
    const filtered = allItems().filter(matchesFilter);
    const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    page = Math.min(page, pages - 1);
    const rows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    box.innerHTML = rows.map(item => {
      if (item.type === "supplier_ad") return renderSupplierCard(item, suppliers.findIndex(source => String(source.id) === String(item.id)));
      if (item.type === "platform_sponsor") return renderSponsorCard(item);
      return renderOrganicCard(item);
    }).join("") || '<p class="admin-empty">لا توجد نتائج مطابقة للبحث أو الفلتر.</p>';
    $("contentPlacementsPage").textContent = "صفحة " + (page + 1) + " من " + pages + " · " + filtered.length + " سجل";
    $("contentPlacementsPrev").disabled = page <= 0;
    $("contentPlacementsNext").disabled = page >= pages - 1;
    renderSummary();
  }

  async function loadOrganic() {
    const jobs = [
      ["property_offer", "عقار", "property_offers?select=id,title,city,area,status,created_at,is_featured,featured_until&status=eq.available&order=created_at.desc&limit=500"],
      ["marketplace_listing", "خدمة", "marketplace_listings?select=id,title,category,city,area,status,created_at,is_featured,featured_until&status=eq.approved&order=created_at.desc&limit=500"],
      ["company_profile", "ملف شركة", "rpc/layan_admin_company_profiles_for_placements"],
      ["directory_entity", "شركة / مقدم خدمة", "directory_entities?select=id,name_ar,name_en,entity_type,service_category,marketplace_category,verification_status,public_visible,created_at&public_visible=eq.true&verification_status=eq.published&order=name_ar.asc&limit=500"],
      ["directory_project", "مشروع", "directory_projects?select=id,name_ar,project_type,verification_status,public_visible,created_at&public_visible=eq.true&verification_status=eq.published&order=name_ar.asc&limit=500"],
      ["directory_area", "منطقة", "directory_areas?select=id,name_ar,area_type,verification_status,public_visible,is_active,created_at&is_active=eq.true&public_visible=eq.true&verification_status=eq.published&order=name_ar.asc&limit=500"],
      ["directory_opportunity", "طرح / فرصة", "directory_opportunities?select=id,name_ar,opportunity_type,announcement_date,verification_status,public_visible,created_at&public_visible=eq.true&verification_status=eq.published&order=announcement_date.desc&limit=500"]
    ];
    const results = await Promise.all(jobs.map(async ([type, label, query]) => {
      const requestOptions = type === "company_profile"
        ? { method: "POST", body: "{}" }
        : undefined;
      const rows = await request(query, requestOptions);
      return (rows || []).map(row => ({ ...row, type, label }));
    }));
    organic = results.flat().filter(item => allowedSlots(item).length > 0);
  }

  async function loadAll() {
    if (!admin) return;
    const list = $("contentPlacementsList");
    if (list) list.innerHTML = '<p class="admin-empty">جارٍ تحميل بيانات الظهور...</p>';
    setStatus("جارٍ تحميل المحتوى المنشور وإعدادات الظهور الحالية...");
    loadErrors = [];
    const tasks = await Promise.allSettled([
      loadOrganic(),
      request("content_placements?select=placement_key,property_offer_id,marketplace_listing_id,company_profile_id,directory_entity_id,directory_project_id,directory_area_id,directory_opportunity_id,sort_order,is_active,starts_at,ends_at,is_highlighted,highlight_until,updated_at&order=placement_key.asc,sort_order.asc,property_offer_id.asc,marketplace_listing_id.asc,company_profile_id.asc,directory_entity_id.asc,directory_project_id.asc,directory_area_id.asc,directory_opportunity_id.asc"),
      request("supplier_ads?select=id,business_name,title,category,status,placement_keys,placement_order,starts_at,ends_at,created_at&order=created_at.desc&limit=300"),
      request("platform_sponsors?select=id,name,tier,sort_order,is_active,starts_at,ends_at,created_at&order=sort_order.asc,created_at.asc")
    ]);
    if (tasks[1].status === "fulfilled") placements = tasks[1].value || [];
    else { placements = []; loadErrors.push("تعذر قراءة جدول أماكن الظهور: " + (tasks[1].reason?.message || "")); }
    if (tasks[2].status === "fulfilled") suppliers = tasks[2].value || [];
    else { suppliers = []; loadErrors.push("تعذر قراءة الإعلانات الممولة: " + (tasks[2].reason?.message || "")); }
    if (tasks[3].status === "fulfilled") sponsors = tasks[3].value || [];
    else { sponsors = []; loadErrors.push("تعذر قراءة الرعاة: " + (tasks[3].reason?.message || "")); }
    if (tasks[0].status === "rejected") loadErrors.push("تعذر تحميل بعض أنواع المحتوى: " + (tasks[0].reason?.message || ""));
    render();
    if (loadErrors.length) setStatus(loadErrors.join(" — "), true);
    else setStatus("تم تحميل المحتوى المنشور. اختر أماكن الظهور والترتيب ثم احفظ كل سجل على حدة.");
    ready = true;
  }

  function organicPayload(card) {
    const type = card.dataset.kind;
    const id = card.dataset.id;
    const rows = [];
    card.querySelectorAll("[data-cp-slot]").forEach(slot => {
      const checked = slot.querySelector("[data-cp-selected]")?.checked;
      if (!checked) return;
      const date = selector => slot.querySelector(selector)?.value || "";
      const existing = placementsFor(type, id).find(row => row.placement_key === slot.dataset.cpSlot);
      const orderInput = slot.querySelector("[data-cp-order]");
      const enteredPosition = Number(orderInput?.value);
      const sortOrder = orderInput?.dataset.cpOrderTouched === "true" &&
        Number.isInteger(enteredPosition) && enteredPosition >= 1
        ? enteredPosition - 1
        : Number(existing?.sort_order) || 0;
      rows.push({
        placement_key: slot.dataset.cpSlot,
        sort_order: sortOrder,
        is_active: !!slot.querySelector("[data-cp-active]")?.checked,
        starts_at: dateStart(date("[data-cp-start]")),
        ends_at: dateEnd(date("[data-cp-end]")),
        is_highlighted: slot.dataset.cpSlot.startsWith("featured_") || !!slot.querySelector("[data-cp-highlight]")?.checked,
        highlight_until: dateEnd(date("[data-cp-highlight-end]"))
      });
    });
    return { p_content_type: type, p_content_id: id, p_placements: rows };
  }

  function placementItemPayload(type, id) {
    return {
      p_content_type: type,
      p_content_id: String(id),
      p_placements: placementsFor(type, id).map(row => ({
        placement_key: row.placement_key,
        sort_order: Number(row.sort_order) || 0,
        is_active: row.is_active === true,
        starts_at: row.starts_at || null,
        ends_at: row.ends_at || null,
        is_highlighted: row.is_highlighted === true,
        highlight_until: row.highlight_until || null
      }))
    };
  }

  function buildOrganicSaveQueue(card, targetPayload) {
    const type = targetPayload.p_content_type;
    const id = String(targetPayload.p_content_id);
    const field = TYPE_FIELD[type];
    const targetKey = placementId(type, id);
    const payloads = new Map([[targetKey, targetPayload]]);
    const targetPlacements = new Map(targetPayload.p_placements.map(row => [row.placement_key, row]));
    const changedSlots = [];

    card.querySelectorAll("[data-cp-slot]").forEach(slot => {
      const key = slot.dataset.cpSlot;
      const selected = !!slot.querySelector("[data-cp-selected]")?.checked;
      const date = selector => slot.querySelector(selector)?.value || "";
      const current = placementsFor(type, id).find(row => row.placement_key === key);
      const selectionChanged = selected !== !!current;
      const orderInput = slot.querySelector("[data-cp-order]");
      const orderTouched = orderInput?.dataset.cpOrderTouched === "true";
      const slotRows = organicPlacementRows(key);
      const currentPosition = current ? placementOrder.positionFor(slotRows, field, id) : null;
      const enteredPosition = Number(orderInput?.value);
      const orderChanged = orderTouched && enteredPosition !== currentPosition;
      const selectedIsCurrent = selected && isPlacementCurrent({
        is_active: !!slot.querySelector("[data-cp-active]")?.checked,
        starts_at: dateStart(date("[data-cp-start]")),
        ends_at: dateEnd(date("[data-cp-end]")),
        is_highlighted: key.startsWith("featured_") || !!slot.querySelector("[data-cp-highlight]")?.checked,
        highlight_until: dateEnd(date("[data-cp-highlight-end]"))
      });
      const currentWasCurrent = current ? isPlacementCurrent(current) : false;
      const activityChanged = selectedIsCurrent !== currentWasCurrent;

      if (!selectionChanged && !orderChanged && !activityChanged) return;
      if (selected && orderTouched && (!Number.isInteger(enteredPosition) || enteredPosition < 1)) {
        throw new Error("اكتب رقم ترتيب صحيحًا يبدأ من 1.");
      }

      let assignments = [];
      if (selected && selectedIsCurrent) {
        const desiredPosition = orderTouched && Number.isInteger(enteredPosition) && enteredPosition >= 1
          ? enteredPosition
          : (currentPosition || 1);
        const targetRow = current || { [field]: id, sort_order: 0 };
        assignments = placementOrder.moveToPosition(slotRows, field, id, desiredPosition, targetRow);
      } else if (currentWasCurrent) {
        assignments = placementOrder.removeAndReindex(slotRows, field, id);
      } else {
        // Scheduled, disabled and expired placements are saved but never consume
        // a position in the active public sequence.
        changedSlots.push(key);
        return;
      }

      for (const assignment of assignments) {
        const row = assignment.row;
        const itemType = rowType(row);
        const itemField = TYPE_FIELD[itemType];
        if (!itemType || !itemField) continue;
        const itemId = String(row[itemField]);

        if (itemType === type && itemId === id) {
          const targetPlacement = targetPlacements.get(key);
          if (selected && targetPlacement) targetPlacement.sort_order = assignment.sort_order;
          continue;
        }

        if ((Number(row.sort_order) || 0) === assignment.sort_order) continue;
        const itemKey = placementId(itemType, itemId);
        let itemPayload = payloads.get(itemKey);
        if (!itemPayload) {
          itemPayload = placementItemPayload(itemType, itemId);
          payloads.set(itemKey, itemPayload);
        }
        const itemPlacement = itemPayload.p_placements.find(entry => entry.placement_key === key);
        if (itemPlacement) itemPlacement.sort_order = assignment.sort_order;
      }
      changedSlots.push(key);
    });

    const entries = [...payloads.entries()];
    const ordered = entries.filter(([key]) => key !== targetKey);
    const target = entries.find(([key]) => key === targetKey);
    if (target) ordered.push(target);
    return {
      payloads: ordered.map(([, payload]) => payload),
      changedSlots
    };
  }

  function setCardFeedback(card, message, isError = false) {
    const node = card?.querySelector("[data-cp-card-feedback]");
    if (!node) return;
    node.hidden = !message;
    node.textContent = message || "";
    node.classList.toggle("is-error", !!isError);
    node.classList.toggle("is-success", !!message && !isError);
  }

  async function saveOrganic(button) {
    const card = button.closest("[data-cp-card]");
    if (!card) return;
    const targetPayload = organicPayload(card);
    const item = organic.find(row =>
      row.type === targetPayload.p_content_type && String(row.id) === targetPayload.p_content_id
    ) || {};
    let queue;
    try {
      queue = buildOrganicSaveQueue(card, targetPayload);
    } catch (error) {
      setCardFeedback(card, error.message || "راجع أرقام الترتيب.", true);
      return;
    }

    button.disabled = true;
    let savedCount = 0;
    const total = queue.payloads.length;
    setCardFeedback(card, "جارٍ حفظ الإعدادات وإعادة ترقيم المساحات التي تغيرت...");
    setStatus("جارٍ حفظ «" + titleOf(item) + "» وتحديث ترتيب العناصر المتأثرة...");
    try {
      for (let offset = 0; offset < queue.payloads.length; offset += 5) {
        const batch = queue.payloads.slice(offset, offset + 5);
        const results = await Promise.allSettled(batch.map(payload => request("rpc/admin_save_content_placements", {
          method: "POST",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify(payload)
        })));
        savedCount += results.filter(result => result.status === "fulfilled").length;
        const failed = results.find(result => result.status === "rejected");
        if (failed) {
          const reason = failed.reason?.message || "تعذر حفظ أحد السجلات.";
          throw new Error("تم حفظ " + savedCount + " من " + total + " سجلًا فقط. " + reason + " اضغط تحديث لإظهار الترتيب الحالي ثم أعد المحاولة.");
        }
      }

      const message = queue.changedSlots.length
        ? "تم الحفظ بنجاح، وإعادة ترقيم " + queue.changedSlots.map(key => ORGANIC_SLOTS[key]).join(" و") + " دون أرقام مكررة."
        : "تم الحفظ بنجاح. لم يتم تغيير ترتيب المساحات.";
      saveFeedback.set(placementId(targetPayload.p_content_type, targetPayload.p_content_id), { message, isError: false });
      await loadAll();
      if (loadErrors.length) {
        const refreshMessage = "تم حفظ الإعدادات، لكن تعذر تحديث القائمة: " + loadErrors.join(" — ");
        saveFeedback.set(placementId(targetPayload.p_content_type, targetPayload.p_content_id), { message: refreshMessage, isError: true });
        render();
        setStatus(refreshMessage, true);
        return;
      }
      setStatus(message);
    } catch (error) {
      const message = error.message || "تعذر حفظ أماكن الظهور والترتيب.";
      saveFeedback.set(placementId(targetPayload.p_content_type, targetPayload.p_content_id), { message, isError: true });
      try { await loadAll(); } catch { /* Keep the original save error visible. */ }
      setStatus(message, true);
    } finally {
      button.disabled = false;
    }
  }

  async function saveSupplier(button) {
    const card = button.closest("[data-cp-supplier]");
    const ad = suppliers.find(item => String(item.id) === card?.dataset.id);
    if (!ad) return;
    const keys = [...card.querySelectorAll("[data-cp-supplier-slot]:checked")].map(input => input.value);
    if (!keys.length) { setStatus("يجب أن يحتفظ الإعلان الممول بمكان ظهور واحد على الأقل. أوقف الإعلان من قسم الإعلانات الممولة إذا أردت إخفاءه بالكامل.", true); return; }
    if (keys.length > 6) { setStatus("الحد الأقصى ستة أماكن ظهور للإعلان الممول.", true); return; }
    const order = { ...(ad.placement_order || {}) };
    for (const key of Object.keys(SUPPLIER_SLOTS)) {
      const input = card.querySelector('[data-cp-supplier-order="' + key + '"]');
      if (keys.includes(key)) order[key] = Number(input?.value) || 0;
      else delete order[key];
    }
    button.disabled = true;
    try {
      await request("supplier_ads?id=eq." + encodeURIComponent(ad.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ placement_keys: keys, placement_order: order, updated_at: new Date().toISOString() })
      });
      await loadAll();
      setStatus("تم تحديث أماكن الإعلان الممول وترتيبه داخل كل مساحة. لم تتغير حالته أو مدته.");
    } catch (error) { setStatus(error.message || "تعذر تحديث الإعلان الممول.", true); }
    finally { button.disabled = false; }
  }

  async function saveSponsor(button) {
    const card = button.closest("[data-cp-sponsor]");
    const sponsor = sponsors.find(item => String(item.id) === card?.dataset.id);
    if (!sponsor) return;
    const start = card.querySelector("[data-cp-sponsor-start]")?.value || "";
    const end = card.querySelector("[data-cp-sponsor-end]")?.value || "";
    if (start && end && end < start) { setStatus("تاريخ نهاية ظهور الراعي يجب أن يكون بعد تاريخ البداية.", true); return; }
    const body = {
      tier: card.querySelector("[data-cp-sponsor-tier]")?.value || sponsor.tier,
      sort_order: Number(card.querySelector("[data-cp-sponsor-order]")?.value) || 0,
      is_active: !!card.querySelector("[data-cp-sponsor-active]")?.checked,
      starts_at: dateStart(start),
      ends_at: dateEnd(end)
    };
    button.disabled = true;
    try {
      await request("platform_sponsors?id=eq." + encodeURIComponent(sponsor.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ ...body, updated_at: new Date().toISOString() })
      });
      await loadAll();
      setStatus("تم حفظ مكان الراعي وترتيبه وموعد ظهوره. بقي الشعار والنص والرابط كما هي.");
    } catch (error) { setStatus(error.message || "تعذر تحديث الراعي.", true); }
    finally { button.disabled = false; }
  }

  document.addEventListener("change", event => {
    const orderInput = event.target.closest("[data-cp-order]");
    if (orderInput) orderInput.dataset.cpOrderTouched = "true";
    const selected = event.target.closest("[data-cp-selected]");
    if (selected) {
      const slot = selected.closest("[data-cp-slot]");
      slot?.querySelectorAll("input:not([data-cp-selected])").forEach(input => {
        input.disabled = !selected.checked;
        if (input.matches("[data-cp-active]") && selected.checked && !input.dataset.touched) input.checked = true;
      });
    }
    const supplierCheck = event.target.closest("[data-cp-supplier-slot]");
    if (supplierCheck) {
      const order = supplierCheck.closest(".cp-supplier-slot")?.querySelector("[data-cp-supplier-order]");
      if (order) order.disabled = !supplierCheck.checked;
    }
  });

  document.addEventListener("click", event => {
    const save = event.target.closest("[data-cp-save]");
    if (save && save.closest("#contentPlacementsList")) return saveOrganic(save);
    const supplier = event.target.closest("[data-cp-save-supplier]");
    if (supplier && supplier.closest("#contentPlacementsList")) return saveSupplier(supplier);
    const sponsor = event.target.closest("[data-cp-save-sponsor]");
    if (sponsor && sponsor.closest("#contentPlacementsList")) return saveSponsor(sponsor);
    if (event.target.closest("#contentPlacementsRefresh")) return loadAll();
    if (event.target.closest("#contentPlacementsPrev")) { page = Math.max(0, page - 1); return render(); }
    if (event.target.closest("#contentPlacementsNext")) { page += 1; return render(); }
  });

  ["contentPlacementsSearch", "contentPlacementsType", "contentPlacementsVisibility"].forEach(id => {
    $(id)?.addEventListener("input", () => { page = 0; render(); });
    $(id)?.addEventListener("change", () => { page = 0; render(); });
  });

  window.addEventListener("asyut:admin-ready", () => {
    admin = window.AsyutAdmin;
    if (admin?.request && !ready) loadAll();
  });
  window.addEventListener("asyut:admin-view", event => {
    if (event.detail?.name === "published" && admin?.request && !ready) loadAll();
  });
  document.addEventListener("click", event => {
    if (event.target.closest("#adminRefreshAll") && admin?.request) setTimeout(loadAll, 500);
  });
})();
