// ASYUT AQAR admin — «الرعاة والإعلانات الممولة»
// 1) Official sponsors (public.platform_sponsors): add, edit, show/hide, order, delete.
// 2) Sponsored ads (public.supplier_ads): add on behalf of a business, activate/pause/renew, edit, delete.
// Rights are enforced by the database (RLS + admin RPCs). Deletions by added admins wait for owner approval.
(() => {
  "use strict";
  let A = null;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const req = (path, opt = {}) => A.request("/rest/v1/" + path, opt);
  const rpc = (name, body = {}) => req("rpc/" + name, { method: "POST", body: JSON.stringify(body) });
  const say = msg => A?.setStatus?.(msg);
  const httpUrl = v => { try { const u = new URL(String(v || "")); return ["https:", "http:"].includes(u.protocol) ? u.href : ""; } catch (_) { return ""; } };
  const logoSrc = v => (/^\.\/assets\/[\w./?=-]+$/.test(String(v || "")) ? v : httpUrl(v));
  const fmtDate = v => v ? new Date(v).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" }) : "";
  const toLocalInput = v => { if (!v) return ""; const d = new Date(v); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const notReady = e => /platform_sponsors|PGRST20[02]|404|does not exist|Could not find/i.test(String(e?.message || ""));
  const isPendingApproval = e => /PENDING_APPROVAL|تم إرسال طلبك إلى المدير للموافقة/.test(String(e?.message || ""));
  const MIGRATION_NOTE = '<p class="admin-empty admin-pending">تحتاج هذه الخاصية تطبيق تحديث قاعدة البيانات «الرعاة والإعلانات الممولة» (20261110120000).</p>';

  // ---------- Image upload (no watermark; JPEG into the admin's own folder, publicly readable) ----------
  async function uploadImage(file, prefix, ownerId) {
    const cfg = window.LAYAN_CONFIG || {}, auth = window.LAYAN_SUPABASE;
    const session = auth?.getSession?.();
    if (!session?.access_token || !session?.user?.id) throw new Error("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.");
    if (file.size > 10 * 1024 * 1024) throw new Error("حجم الصورة يجب ألا يتجاوز 10 ميجابايت.");
    const jpg = typeof window.LAYAN_TO_JPEG === "function" ? await window.LAYAN_TO_JPEG(file) : file;
    if (jpg.type !== "image/jpeg") throw new Error("تعذر تحويل الصورة إلى JPG. جرّب صورة أخرى.");
    const base = String(cfg.SUPABASE_URL || "").replace(/\/$/, "");
    const id = (crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2));
    const path = "offers/" + (ownerId || session.user.id) + "/" + prefix + "-" + id + ".jpg";
    const target = base + "/storage/v1/object/layan_real_estat/" + path;
    const r = typeof auth.authedFetch === "function"
      ? await auth.authedFetch(target, { method: "POST", headers: { "Content-Type": "image/jpeg", "x-upsert": "false" }, body: jpg })
      : await fetch(target, {
          method: "POST",
          headers: { apikey: cfg.SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + session.access_token, "Content-Type": "image/jpeg", "x-upsert": "false" },
          body: jpg
        });
    if (!r.ok) { const t = await r.text(); throw new Error("تعذر رفع الصورة: " + (t.match(/"message":"([^"]+)/)?.[1] || r.status)); }
    return base + "/storage/v1/object/public/layan_real_estat/" + path;
  }

  // ===================== Official sponsors =====================
  let sponsors = [];
  function sponsorRow(s, i) {
    const logo = logoSrc(s.logo_url);
    const live = s.is_active && (!s.starts_at || new Date(s.starts_at) <= new Date()) && (!s.ends_at || new Date(s.ends_at) > new Date());
    const period = (s.starts_at || s.ends_at) ? '<small>' + (s.starts_at ? "من " + fmtDate(s.starts_at) : "") + (s.ends_at ? " حتى " + fmtDate(s.ends_at) : "") + '</small>' : "";
    return '<article class="as-item" data-sponsor-id="' + esc(s.id) + '">' +
      '<span class="as-logo">' + (logo ? '<img src="' + esc(logo) + '" alt="" loading="lazy">' : esc(s.name.slice(0, 1))) + '</span>' +
      '<div class="as-info"><strong>' + esc(s.name) + '</strong>' +
        '<span class="as-chips"><b class="as-chip ' + (s.tier === "partner" ? "is-partner" : "is-official") + '">' + (s.tier === "partner" ? "شريك" : "راعٍ رسمي") + '</b>' +
        '<b class="as-chip ' + (live ? "is-live" : "is-off") + '">' + (live ? "ظاهر للزوار" : (s.is_active ? "مجدول / منتهي" : "مخفي")) + '</b></span>' +
        (s.tagline ? '<small>' + esc(s.tagline) + '</small>' : "") + period + '</div>' +
      '<div class="as-actions">' +
        '<button type="button" class="as-icon" data-sp="up" ' + (i === 0 ? "disabled" : "") + ' aria-label="لأعلى">▲</button>' +
        '<button type="button" class="as-icon" data-sp="down" ' + (i === sponsors.length - 1 ? "disabled" : "") + ' aria-label="لأسفل">▼</button>' +
        '<button type="button" class="btn btn-outline-dark" data-sp="toggle">' + (s.is_active ? "إخفاء" : "إظهار") + '</button>' +
        '<button type="button" class="btn btn-gold" data-sp="edit">تعديل</button>' +
        '<button type="button" class="btn as-danger" data-sp="delete">حذف</button>' +
      '</div></article>';
  }
  async function loadSponsors() {
    const box = $("adminSponsorsList");
    if (!box) return;
    try {
      sponsors = await req("platform_sponsors?select=*&order=sort_order.asc,created_at.asc") || [];
      box.innerHTML = sponsors.length ? sponsors.map(sponsorRow).join("") : '<p class="admin-empty">لا يوجد رعاة. أضف أول راعٍ رسمي من الزر أعلاه.</p>';
    } catch (e) { box.innerHTML = notReady(e) ? MIGRATION_NOTE : '<p class="admin-empty">' + esc(e.message) + "</p>"; }
  }

  const sponsorDialog = document.createElement("dialog");
  sponsorDialog.className = "as-dialog";
  sponsorDialog.innerHTML = '<form class="as-form" novalidate>' +
    '<div class="as-dialog-head"><h2 data-title>إضافة راعٍ رسمي</h2><button type="button" class="as-close" data-close aria-label="إغلاق">×</button></div>' +
    '<div class="as-grid">' +
      '<label class="is-wide">اسم الراعي *<input name="name" required minlength="2" maxlength="80"></label>' +
      '<label>نوع الرعاية<select name="tier"><option value="official">راعٍ رسمي (البطاقة الكبيرة)</option><option value="partner">شريك نجاح (شريط الشركاء)</option></select></label>' +
      '<label>الترتيب<input name="sort_order" type="number" step="1" value="0"></label>' +
      '<label class="is-wide">العبارة فوق الاسم<input name="kicker" maxlength="80" placeholder="الراعي الرسمي لمنصة أسيوط عقار"></label>' +
      '<label class="is-wide">وصف مختصر<input name="tagline" maxlength="220" placeholder="شركة مصرية تقدم حلولًا هندسية متكاملة."></label>' +
      '<label class="is-wide">سطر إضافي (اختياري)<input name="subline" maxlength="160" placeholder="Integrated Engineering Solutions · Eng. ..."></label>' +
      '<label>رابط الراعي<input name="link_url" type="url" maxlength="1000" placeholder="https://"></label>' +
      '<label>نص زر الرابط<input name="link_label" maxlength="60" placeholder="زيارة صفحة الشركة"></label>' +
      '<label>يبدأ الظهور (اختياري)<input name="starts_at" type="date"></label>' +
      '<label>ينتهي الظهور (اختياري)<input name="ends_at" type="date"></label>' +
      '<div class="as-logo-field is-wide"><span class="as-logo-preview" data-logo-preview>—</span><div>' +
        '<label class="as-upload">رفع الشعار (صورة)<input type="file" accept="image/*" data-logo-file></label>' +
        '<label>أو رابط الشعار<input name="logo_url" maxlength="1000" placeholder="https:// أو ./assets/..."></label>' +
        '<small>يفضّل شعار مربع بخلفية فاتحة. يظهر داخل دائرة بيضاء.</small></div></div>' +
      '<label class="as-check is-wide"><input type="checkbox" name="is_active" checked> ظاهر للزوار</label>' +
    '</div>' +
    '<p class="as-status" data-status role="status"></p>' +
    '<div class="as-foot"><button type="submit" class="btn btn-gold">حفظ</button><button type="button" class="btn btn-outline-dark" data-close>إلغاء</button></div></form>';
  document.body.appendChild(sponsorDialog);
  const sForm = sponsorDialog.querySelector("form");
  let editingSponsor = null, pendingLogoFile = null;
  const paintLogo = src => { sponsorDialog.querySelector("[data-logo-preview]").innerHTML = src ? '<img src="' + esc(src) + '" alt="">' : "—"; };
  sponsorDialog.addEventListener("click", e => { if (e.target.closest("[data-close]") || e.target === sponsorDialog) sponsorDialog.close(); });
  sponsorDialog.querySelector("[data-logo-file]").addEventListener("change", e => {
    pendingLogoFile = e.target.files?.[0] || null;
    if (pendingLogoFile) paintLogo(URL.createObjectURL(pendingLogoFile));
  });
  sForm.logo_url.addEventListener("input", () => { if (!pendingLogoFile) paintLogo(logoSrc(sForm.logo_url.value)); });

  function openSponsor(s) {
    editingSponsor = s || null; pendingLogoFile = null;
    sForm.reset();
    sponsorDialog.querySelector("[data-title]").textContent = s ? "تعديل: " + s.name : "إضافة راعٍ رسمي";
    if (s) {
      ["name", "tier", "kicker", "tagline", "subline", "link_url", "link_label", "logo_url"].forEach(k => { sForm[k].value = s[k] ?? ""; });
      sForm.sort_order.value = s.sort_order ?? 0;
      sForm.starts_at.value = toLocalInput(s.starts_at); sForm.ends_at.value = toLocalInput(s.ends_at);
      sForm.is_active.checked = !!s.is_active;
    } else {
      sForm.sort_order.value = sponsors.length ? Math.max(...sponsors.map(x => x.sort_order || 0)) + 1 : 0;
      sForm.kicker.value = "الراعي الرسمي لمنصة أسيوط عقار";
    }
    paintLogo(s ? logoSrc(s.logo_url) : "");
    sponsorDialog.querySelector("[data-status]").textContent = "";
    sponsorDialog.showModal();
  }
  sForm.addEventListener("submit", async e => {
    e.preventDefault();
    const status = sponsorDialog.querySelector("[data-status]"), btn = sForm.querySelector('[type="submit"]');
    const name = sForm.name.value.trim();
    if (name.length < 2) { status.textContent = "اكتب اسم الراعي."; return; }
    const link = sForm.link_url.value.trim();
    if (link && !httpUrl(link)) { status.textContent = "رابط الراعي غير صحيح."; return; }
    btn.disabled = true;
    try {
      let logo = sForm.logo_url.value.trim();
      if (pendingLogoFile) { status.textContent = "جارٍ رفع الشعار..."; logo = await uploadImage(pendingLogoFile, "sponsor-logo"); }
      if (!logoSrc(logo)) throw new Error("ارفع شعار الراعي أو اكتب رابطه.");
      const day = (v, end) => v ? new Date(v + (end ? "T23:59:59" : "T00:00:00")).toISOString() : null;
      const row = {
        name, tier: sForm.tier.value, kicker: sForm.kicker.value.trim() || null, tagline: sForm.tagline.value.trim() || null,
        subline: sForm.subline.value.trim() || null, link_url: link || null, link_label: sForm.link_label.value.trim() || null,
        logo_url: logo, sort_order: Number(sForm.sort_order.value) || 0, is_active: sForm.is_active.checked,
        starts_at: day(sForm.starts_at.value), ends_at: day(sForm.ends_at.value, true)
      };
      status.textContent = "جارٍ الحفظ...";
      if (editingSponsor) await req("platform_sponsors?id=eq." + encodeURIComponent(editingSponsor.id), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(row) });
      else await req("platform_sponsors", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(row) });
      sponsorDialog.close();
      say(editingSponsor ? "تم تحديث بيانات الراعي." : "تمت إضافة الراعي، ويظهر في الصفحة الرئيسية فورًا.");
      loadSponsors();
    } catch (err) { status.textContent = notReady(err) ? "طبّق تحديث قاعدة البيانات أولًا (20261110120000)." : (err.message || "تعذر الحفظ."); }
    finally { btn.disabled = false; }
  });

  async function sponsorAction(btn) {
    const item = btn.closest("[data-sponsor-id]"); const s = sponsors.find(x => x.id === item?.dataset.sponsorId); if (!s) return;
    const act = btn.dataset.sp;
    if (act === "edit") return openSponsor(s);
    btn.disabled = true;
    try {
      if (act === "toggle") {
        await req("platform_sponsors?id=eq." + s.id, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ is_active: !s.is_active }) });
        say(s.is_active ? "تم إخفاء الراعي من الموقع." : "الراعي ظاهر الآن في الموقع.");
      } else if (act === "up" || act === "down") {
        const i = sponsors.indexOf(s), j = act === "up" ? i - 1 : i + 1; const other = sponsors[j]; if (!other) return;
        const a = Number.isFinite(s.sort_order) ? s.sort_order : i, b = Number.isFinite(other.sort_order) ? other.sort_order : j;
        const [na, nb] = a === b ? [j, i] : [b, a];
        await req("platform_sponsors?id=eq." + s.id, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ sort_order: na }) });
        await req("platform_sponsors?id=eq." + other.id, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ sort_order: nb }) });
      } else if (act === "delete") {
        if (!window.confirm("حذف الراعي «" + s.name + "» نهائيًا؟ (يمكنك بدلًا من ذلك «إخفاء»)")) return;
        const r = await rpc("layan_admin_delete_sponsor", { p_id: s.id });
        say(r === "pending" ? "تم إرسال طلب الحذف لاعتماد المدير." : "تم حذف الراعي.");
      }
      await loadSponsors();
    } catch (err) { say(err.message || "تعذر تنفيذ الإجراء."); }
    finally { btn.disabled = false; }
  }

  // ===================== Sponsored ads =====================
  let ads = [];
  let placementsSchemaReady = false;
  let placementOrderSchemaReady = false;
  let companyLinksSchemaReady = false;
  let companyLinksSchemaChecked = false;
  let sponsoredCompanies = [];
  let sponsoredCompaniesLoaded = false;
  let sponsoredCompaniesLoadError = "";
  const PLACEMENT_OPTIONS = [
    { key: "home", label: "الصفحة الرئيسية" },
    { key: "offers", label: "صفحة العقارات" },
    { key: "marketplace", label: "سوق الخدمات" },
    { key: "featured", label: "صفحة الإعلانات المميزة" },
    { key: "property_details", label: "داخل صفحة تفاصيل العقار" },
    { key: "company_directory", label: "صفحة الشركات" }
  ];
  const DEFAULT_PLACEMENTS = PLACEMENT_OPTIONS.filter(item => !["property_details", "company_directory"].includes(item.key)).map(item => item.key);
  const placementLabel = keys => (Array.isArray(keys) ? keys : DEFAULT_PLACEMENTS)
    .map(key => PLACEMENT_OPTIONS.find(item => item.key === key)?.label)
    .filter(Boolean)
    .join(" · ");
  const STATUS = { pending: ["بانتظار التفعيل", "is-wait"], active: ["منشور", "is-live"], paused: ["موقوف مؤقتًا", "is-off"], expired: ["منتهي", "is-off"], rejected: ["مرفوض", "is-off"] };
  function adState(a) {
    if (a.status === "active" && a.ends_at && new Date(a.ends_at) <= new Date()) return "expired";
    return a.status;
  }
  const companyRecordValue = (type, id) => type && id ? type + ":" + id : "";
  const companyRecordParts = value => {
    const split = String(value || "").split(":");
    return split.length === 2 && ["company_profile", "directory_entity"].includes(split[0]) && split[1]
      ? { type: split[0], id: split[1] }
      : { type: "", id: "" };
  };
  const normalizeCompanyName = value => String(value || "").normalize("NFKC").toLocaleLowerCase("ar")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/[ ._-]/g, "");
  async function loadSponsoredCompanies(force = false) {
    if (!companyLinksSchemaReady) return [];
    if (sponsoredCompaniesLoaded && !force) return sponsoredCompanies;
    sponsoredCompaniesLoadError = "";
    try {
      const rows = await rpc("layan_admin_companies_for_sponsored_ads", {}) || [];
      const priority = row => row.source_type === "company_profile" ? 0 : 1;
      const seen = new Set();
      sponsoredCompanies = rows.slice().sort((a, b) => priority(a) - priority(b))
        .filter(row => {
          const nameKey = normalizeCompanyName(row.company_name);
          if (!row.id || !row.source_type || !nameKey || seen.has(nameKey)) return false;
          seen.add(nameKey);
          return true;
        });
      sponsoredCompaniesLoaded = true;
    } catch (error) {
      sponsoredCompaniesLoadError = error?.message || "تعذر تحميل ملفات الشركات.";
      sponsoredCompaniesLoaded = false;
      throw error;
    }
    return sponsoredCompanies;
  }
  function renderSponsoredCompanyOptions(selectedValue = "") {
    const select = aForm.company_record;
    if (!select) return;
    const options = ['<option value="">إعلان مستقل — بدون ربط بملف</option>'];
    sponsoredCompanies.forEach(company => {
      const value = companyRecordValue(company.source_type, company.id);
      const kind = company.source_type === "directory_entity" ? "ملف الدليل" : "ملف الشركة";
      options.push('<option value="' + esc(value) + '">' + esc(company.company_name) + " — " + kind + '</option>');
    });
    if (selectedValue && !sponsoredCompanies.some(company =>
      companyRecordValue(company.source_type, company.id) === selectedValue
    )) {
      options.push('<option value="' + esc(selectedValue) + '">الملف المرتبط حاليًا (غير متاح في قائمة الملفات النشطة)</option>');
    }
    select.innerHTML = options.join("");
    select.value = selectedValue;
  }
  function fillFromSponsoredCompany(company) {
    if (!company) return;
    aForm.business_name.value = company.company_name || "";
    if (company.category) {
      if (![...aForm.category.options].some(option => option.value === company.category)) {
        aForm.category.add(new Option(company.category, company.category));
      }
      aForm.category.value = company.category;
    }
    if (company.description) aForm.description.value = String(company.description).slice(0, 500);
    if (company.contact_phone) aForm.contact_phone.value = company.contact_phone;
    const recordUrl = company.source_type === "directory_entity"
      ? new URL("./company.html?entity_id=" + encodeURIComponent(company.id), window.location.href).href
      : new URL("./company.html?id=" + encodeURIComponent(company.id), window.location.href).href;
    aForm.target_url.value = recordUrl;
    if (company.image_url && httpUrl(company.image_url)) {
      aForm.image_url.value = company.image_url;
      pendingAdFile = null;
      paintAd(company.image_url);
    }
    if (!aForm.title.value.trim()) aForm.title.value = company.company_name || "";
  }
  function adRow(a) {
    const st = adState(a), [label, cls] = STATUS[st] || [st, ""];
    const img = httpUrl(a.image_url);
    const buttons = [];
    if (st === "pending") buttons.push('<button type="button" class="btn btn-gold" data-ad="activate">تفعيل ونشر</button>', '<button type="button" class="btn btn-outline-dark" data-ad="reject">رفض</button>');
    if (st === "active") buttons.push('<button type="button" class="btn btn-outline-dark" data-ad="pause">إيقاف مؤقت</button>', '<button type="button" class="btn btn-outline-dark" data-ad="extend">تمديد المدة</button>');
    if (st === "paused") buttons.push('<button type="button" class="btn btn-gold" data-ad="resume">إعادة النشر</button>');
    if (st === "expired" || st === "rejected") buttons.push('<button type="button" class="btn btn-gold" data-ad="renew">تجديد ونشر</button>');
    buttons.push('<button type="button" class="btn btn-outline-dark" data-ad="edit">تعديل</button>', '<button type="button" class="btn as-danger" data-ad="delete">حذف</button>');
    return '<article class="as-item as-ad" data-ad-id="' + esc(a.id) + '">' +
      '<span class="as-thumb">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : esc(String(a.business_name || "؟").slice(0, 1))) + '</span>' +
      '<div class="as-info"><strong>' + esc(a.title) + '</strong><span class="as-chips"><b class="as-chip ' + cls + '">' + esc(label) + '</b><b class="as-chip">' + esc(a.category) + '</b></span>' +
        '<small>' + esc(a.business_name) + ' · <span dir="ltr">' + esc(a.contact_phone) + '</span></small>' +
        '<small>' + (a.starts_at ? "من " + fmtDate(a.starts_at) : "أُرسل " + fmtDate(a.created_at)) + (a.ends_at ? " حتى " + fmtDate(a.ends_at) : "") + (Number(a.price) ? " · " + Number(a.price).toLocaleString("ar-EG") + " جنيه" : "") + '</small>' +
        '<small class="as-ad-placements">أماكن الظهور: ' + esc(placementLabel(a.placement_keys) || "غير محدد") + '</small>' +
        (a.company_profile_id || a.directory_entity_id ? '<small class="as-ad-company-link">مرتبط بملف شركة موجود</small>' : '') + '</div>' +
      '<div class="as-actions">' + buttons.join("") + '</div></article>';
  }
  function orderedAdsForPlacement(key) {
    return ads.filter(ad =>
      adState(ad) === "active" &&
      (Array.isArray(ad.placement_keys) ? ad.placement_keys.includes(key) : DEFAULT_PLACEMENTS.includes(key))
    ).slice().sort((a, b) => {
      const aHas = Object.prototype.hasOwnProperty.call(a.placement_order || {}, key);
      const bHas = Object.prototype.hasOwnProperty.call(b.placement_order || {}, key);
      const aOrder = aHas ? Number(a.placement_order[key]) : Number.POSITIVE_INFINITY;
      const bOrder = bHas ? Number(b.placement_order[key]) : Number.POSITIVE_INFINITY;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });
  }

  function renderAdsOrderPanel() {
    const box = $("adminSponsoredAdsOrderList");
    if (!box) return;
    if (!placementOrderSchemaReady) {
      box.innerHTML = '<p class="admin-empty admin-pending">الترتيب اليدوي ينتظر تطبيق تحديث قاعدة البيانات الخاص بترتيب الإعلانات. لن يتغير ترتيب العرض الحالي قبل تطبيقه.</p>';
      return;
    }
    const key = $("adminSponsoredPlacementOrderFilter")?.value || "marketplace";
    const rows = orderedAdsForPlacement(key);
    if (!rows.length) {
      box.innerHTML = '<p class="admin-empty">لا توجد إعلانات نشطة في هذه المساحة حاليًا. الإعلانات الموقوفة أو قيد المراجعة لا تظهر للزوار.</p>';
      return;
    }
    box.innerHTML = rows.map((ad, index) =>
      '<article class="as-item" data-order-ad-id="' + esc(ad.id) + '">' +
        '<div class="as-info"><strong>' + esc(ad.title) + '</strong>' +
          '<small>' + esc(ad.business_name) + ' · ' + esc(ad.category) + '</small>' +
          '<small>الترتيب الحالي: ' + (index + 1) + '</small></div>' +
        '<div class="as-actions">' +
          '<button type="button" class="as-icon" data-ad-order="up" ' + (index === 0 ? "disabled" : "") + ' aria-label="تقديم الإعلان">▲</button>' +
          '<button type="button" class="as-icon" data-ad-order="down" ' + (index === rows.length - 1 ? "disabled" : "") + ' aria-label="تأخير الإعلان">▼</button>' +
        '</div></article>'
    ).join("");
  }

  async function loadAds() {
    const box = $("adminSponsoredAdsList");
    if (!box) return;
    try {
      const baseSelect = "id,owner_id,business_name,category,title,description,image_url,target_url,contact_phone,status,price,starts_at,ends_at,created_at";
      try {
        ads = await req("supplier_ads?select=" + baseSelect + ",placement_keys,placement_order&order=created_at.desc") || [];
        placementsSchemaReady = true;
        placementOrderSchemaReady = true;
      } catch (schemaError) {
        const message = String(schemaError?.message || schemaError || "");
        if (/placement_order|PGRST204|42703/i.test(message)) {
          placementOrderSchemaReady = false;
          try {
            ads = await req("supplier_ads?select=" + baseSelect + ",placement_keys&order=created_at.desc") || [];
            ads = ads.map(item => ({ ...item, placement_order: {} }));
            placementsSchemaReady = true;
          } catch (placementError) {
            const placementMessage = String(placementError?.message || placementError || "");
            if (!/placement_keys|PGRST204|42703/i.test(placementMessage)) throw placementError;
            ads = await req("supplier_ads?select=" + baseSelect + "&order=created_at.desc") || [];
            ads = ads.map(item => ({ ...item, placement_keys: DEFAULT_PLACEMENTS, placement_order: {} }));
            placementsSchemaReady = false;
          }
        } else if (/placement_keys|PGRST204|42703/i.test(message)) {
          ads = await req("supplier_ads?select=" + baseSelect + "&order=created_at.desc") || [];
          ads = ads.map(item => ({ ...item, placement_keys: DEFAULT_PLACEMENTS, placement_order: {} }));
          placementsSchemaReady = false;
          placementOrderSchemaReady = false;
        } else {
          throw schemaError;
        }
      }
      const order = { active: 0, pending: 1, paused: 2, expired: 3, rejected: 4 };
      // Link columns are optional until the additive migration is applied; keep older deployments usable.
      try {
        const links = await req("supplier_ad_company_links?select=supplier_ad_id,company_profile_id,directory_entity_id");
        const byId = new Map((links || []).map(row => [row.supplier_ad_id, row]));
        ads = ads.map(ad => ({ ...ad, ...(byId.get(ad.id) || {}) }));
        companyLinksSchemaReady = true;
        companyLinksSchemaChecked = true;
      } catch (_) {
        companyLinksSchemaReady = false;
        companyLinksSchemaChecked = true;
        ads = ads.map(ad => ({ ...ad, company_profile_id: null, directory_entity_id: null }));
      }
      ads.sort((x, y) => (order[adState(x)] ?? 9) - (order[adState(y)] ?? 9));
      box.innerHTML = ads.length ? ads.map(adRow).join("") : '<p class="admin-empty">لا توجد إعلانات ممولة بعد. أضف إعلانًا من الزر أعلاه.</p>';
      renderAdsOrderPanel();
    } catch (e) {
      box.innerHTML = '<p class="admin-empty">' + esc(e.message) + "</p>";
      const orderBox = $("adminSponsoredAdsOrderList");
      if (orderBox) orderBox.innerHTML = '<p class="admin-empty">' + esc(e.message) + "</p>";
    }
  }

  async function moveSponsoredAd(btn) {
    const key = $("adminSponsoredPlacementOrderFilter")?.value || "marketplace";
    const rows = orderedAdsForPlacement(key);
    const item = btn.closest("[data-order-ad-id]");
    const currentIndex = rows.findIndex(ad => ad.id === item?.dataset.orderAdId);
    if (currentIndex < 0) return;
    const nextIndex = currentIndex + (btn.dataset.adOrder === "up" ? -1 : 1);
    if (nextIndex < 0 || nextIndex >= rows.length) return;
    const reordered = rows.slice();
    [reordered[currentIndex], reordered[nextIndex]] = [reordered[nextIndex], reordered[currentIndex]];
    btn.disabled = true;
    try {
      await rpc("layan_reorder_supplier_ads", {
        p_placement_key: key,
        p_ordered_ad_ids: reordered.map(ad => ad.id)
      });
      say("تم حفظ ترتيب إعلانات هذه المساحة.");
      await loadAds();
    } catch (error) {
      say(/Could not find|PGRST202/.test(error.message || "")
        ? "تحتاج هذه الخاصية تطبيق تحديث قاعدة البيانات الخاص بالترتيب اليدوي."
        : (error.message || "تعذر حفظ ترتيب الإعلانات."));
    } finally {
      if (btn.isConnected) btn.disabled = false;
    }
  }

  $("adminSponsoredPlacementOrderFilter")?.addEventListener("change", renderAdsOrderPanel);

  const CATEGORIES = ["مواد بناء", "تشطيبات", "سيراميك وبورسلين", "دهانات", "أبواب وشبابيك", "مطابخ وأثاث", "ستائر ومفروشات", "أدوات صحية", "كهرباء وسباكة", "مقاولات", "مطور عقاري / مشروع", "أخرى", "مواد البناء والتشطيب", "الأثاث والفرش وتجهيز الوحدات", "الصيانة وإدارة العقارات", "الاستشارات والخدمات العقارية", "مكاتب التصميم الهندسي", "مهندسو الديكور والتصميم الداخلي", "السيراميك والبورسلين والأدوات الصحية", "الإضاءة ووحدات الإنارة", "الستائر والمفروشات"];
  const adDialog = document.createElement("dialog");
  adDialog.className = "as-dialog";
  adDialog.innerHTML = '<form class="as-form" novalidate>' +
    '<div class="as-dialog-head"><h2 data-title>إضافة إعلان ممول</h2><button type="button" class="as-close" data-close aria-label="إغلاق">×</button></div>' +
    '<div class="as-grid">' +
      '<label>اسم النشاط *<input name="business_name" required minlength="2" maxlength="120"></label>' +
      '<label class="is-wide">ربط بملف شركة موجود (اختياري)<select name="company_record"><option value="">إعلان مستقل — بدون ربط بملف</option></select><small data-company-help>اختيار ملف موجود يسحب بيانات النشاط ويربط الإعلان به دون إنشاء ملف جديد.</small></label>' +
      '<label data-new-only>بريد العميل (اختياري)<input name="owner_email" type="email" maxlength="255" placeholder="اتركه فارغًا لحساب الإدارة"><small>اكتب بريد العميل لربط الإعلان بحسابه، أو اتركه فارغًا لو الإعلان تابع لحساب الإدارة.</small></label>' +
      '<label>المجال *<select name="category" required>' + CATEGORIES.map(c => "<option>" + c + "</option>").join("") + '</select></label>' +
      '<fieldset class="as-placement-field is-wide" data-placement-set>' +
        '<legend>أماكن ظهور الإعلان *</legend>' +
        '<div class="as-placement-options">' + PLACEMENT_OPTIONS.map(item => '<label class="as-check"><input type="checkbox" name="placement_keys" value="' + item.key + '"><span>' + item.label + '</span></label>').join("") + '</div>' +
        '<small data-placement-help>اختر مكانًا واحدًا على الأقل. يمكن اختيار أكثر من مكان.</small>' +
        '<small>يظهر الإعلان داخل تفاصيل العقارات المنشورة عند اختيار هذا الموضع، في مساحة مستقلة عن بيانات العقار.</small>' +
      '</fieldset>' +
      '<label class="is-wide">عنوان الإعلان *<input name="title" required minlength="3" maxlength="140"></label>' +
      '<label class="is-wide">الوصف *<textarea name="description" required minlength="5" maxlength="500" rows="3"></textarea></label>' +
      '<label>رقم التواصل *<input name="contact_phone" type="tel" dir="ltr" required minlength="7" maxlength="30"></label>' +
      '<label>رابط النشاط (اختياري)<input name="target_url" type="url" maxlength="1000" placeholder="https://"></label>' +
      '<div class="as-logo-field is-wide"><span class="as-logo-preview as-wide-preview" data-ad-preview>—</span><div>' +
        '<label class="as-upload">رفع صورة الإعلان<input type="file" accept="image/*" data-ad-file></label>' +
        '<label>أو رابط الصورة<input name="image_url" type="url" maxlength="1000" placeholder="https://"></label>' +
        '<small>صورة عرضية (16:10) تظهر أعلى البطاقة. بدونها يظهر تصميم بحرف النشاط.</small></div></div>' +
      '<label data-new-only>مدة النشر (أيام) *<input name="days" type="number" min="1" max="365" value="30"></label>' +
      '<label data-new-only>المبلغ المتفق عليه (جنيه)<input name="price" type="number" min="0" value="0"></label>' +
    '</div>' +
    '<p class="as-status" data-status role="status"></p>' +
    '<div class="as-foot"><button type="submit" class="btn btn-gold">حفظ</button><button type="button" class="btn btn-outline-dark" data-close>إلغاء</button></div></form>';
  document.body.appendChild(adDialog);
  const aForm = adDialog.querySelector("form");
  const placementFieldset = adDialog.querySelector("[data-placement-set]");
  const placementHelp = adDialog.querySelector("[data-placement-help]");
  let editingAd = null, pendingAdFile = null;
  const paintAd = src => { adDialog.querySelector("[data-ad-preview]").innerHTML = src ? '<img src="' + esc(src) + '" alt="">' : "—"; };
  adDialog.addEventListener("click", e => { if (e.target.closest("[data-close]") || e.target === adDialog) adDialog.close(); });
  adDialog.querySelector("[data-ad-file]").addEventListener("change", e => { pendingAdFile = e.target.files?.[0] || null; if (pendingAdFile) paintAd(URL.createObjectURL(pendingAdFile)); });
  aForm.image_url.addEventListener("input", () => { if (!pendingAdFile) paintAd(httpUrl(aForm.image_url.value)); });
  aForm.company_record.addEventListener("change", () => {
    const selected = companyRecordParts(aForm.company_record.value);
    const company = sponsoredCompanies.find(row => row.id === selected.id && row.source_type === selected.type);
    if (company) fillFromSponsoredCompany(company);
  });

  async function openAd(a) {
    editingAd = a || null; pendingAdFile = null; aForm.reset();
    adDialog.querySelector("[data-title]").textContent = a ? "تعديل إعلان: " + a.title : "إضافة إعلان ممول";
    adDialog.querySelectorAll("[data-new-only]").forEach(n => { n.hidden = !!a; });
    if (a) {
      ["business_name", "title", "description", "contact_phone", "target_url", "image_url"].forEach(k => { aForm[k].value = a[k] ?? ""; });
      if (![...aForm.category.options].some(o => o.value === a.category)) aForm.category.insertAdjacentHTML("afterbegin", "<option>" + esc(a.category) + "</option>");
      aForm.category.value = a.category;
    }
    if (!a) aForm.owner_email.value = "";
    const selectedCompanyValue = a?.company_profile_id
      ? companyRecordValue("company_profile", a.company_profile_id)
      : a?.directory_entity_id ? companyRecordValue("directory_entity", a.directory_entity_id) : "";
    const companySelect = aForm.company_record;
    const companyHelp = adDialog.querySelector("[data-company-help]");
    if (!companyLinksSchemaChecked) await loadAds();
    companySelect.disabled = !companyLinksSchemaReady;
    if (companyLinksSchemaReady) {
      try {
        await loadSponsoredCompanies();
        renderSponsoredCompanyOptions(selectedCompanyValue);
        companyHelp.textContent = sponsoredCompanies.length
          ? "اختيار ملف موجود يسحب بيانات النشاط ويربط الإعلان به دون إنشاء ملف جديد."
          : "لا توجد ملفات شركات منشورة/نشطة متاحة للربط حاليًا.";
      } catch (_) {
        renderSponsoredCompanyOptions("");
        companySelect.disabled = true;
        companyHelp.textContent = sponsoredCompaniesLoadError || "تعذر تحميل ملفات الشركات. يمكنك إنشاء إعلان مستقل.";
      }
    } else {
      renderSponsoredCompanyOptions("");
      companySelect.disabled = true;
      companyHelp.textContent = "ربط ملفات الشركات يحتاج تحديث قاعدة البيانات أولًا. يمكنك استخدام الإعلان المستقل مؤقتًا.";
    }
    const selectedPlacements = Array.isArray(a?.placement_keys) ? a.placement_keys : (placementsSchemaReady ? [] : DEFAULT_PLACEMENTS);
    aForm.querySelectorAll("input[name='placement_keys']").forEach(input => {
      input.checked = selectedPlacements.includes(input.value);
    });
    placementFieldset.disabled = !placementsSchemaReady;
    placementHelp.textContent = placementsSchemaReady
      ? "اختر مكانًا واحدًا على الأقل. يمكن اختيار أكثر من مكان."
      : "اختيار مواضع الظهور يحتاج تحديث قاعدة البيانات؛ الإعلانات الحالية تواصل الظهور بالطريقة السابقة.";
    paintAd(a ? httpUrl(a.image_url) : "");
    adDialog.querySelector("[data-status]").textContent = "";
    adDialog.showModal();
  }
  aForm.addEventListener("submit", async e => {
    e.preventDefault();
    const status = adDialog.querySelector("[data-status]"), btn = aForm.querySelector('[type="submit"]');
    if (!aForm.reportValidity()) return;
    const target = aForm.target_url.value.trim();
    if (target && !httpUrl(target)) { status.textContent = "رابط النشاط غير صحيح."; return; }
    const selectedPlacements = Array.from(aForm.querySelectorAll("input[name='placement_keys']:checked")).map(input => input.value);
    if (placementsSchemaReady && !selectedPlacements.length) {
      status.textContent = "اختر مكان ظهور واحدًا على الأقل للإعلان.";
      return;
    }
    btn.disabled = true;
    try {
      let ownerId = editingAd?.owner_id || "";
      if (!editingAd) {
        const ownerEmail = aForm.owner_email.value.trim();
        if (ownerEmail) {
          status.textContent = "جارٍ التحقق من حساب صاحب الإعلان...";
          ownerId = await rpc("layan_admin_resolve_user", { p_email: ownerEmail });
          if (typeof ownerId !== "string" || !ownerId) throw new Error("تعذر تحديد حساب صاحب الإعلان.");
        } else {
          ownerId = window.LAYAN_SUPABASE?.getSession?.()?.user?.id || "";
          if (!ownerId) throw new Error("تعذر تحديد حساب الإدارة الحالي.");
        }
      }
      let image = aForm.image_url.value.trim();
      if (pendingAdFile) { status.textContent = "جارٍ رفع الصورة..."; image = await uploadImage(pendingAdFile, "sponsored-ad", ownerId); }
      if (image && !httpUrl(image)) throw new Error("رابط الصورة غير صحيح.");
      const row = {
        business_name: aForm.business_name.value.trim(), category: aForm.category.value, title: aForm.title.value.trim(),
        description: aForm.description.value.trim(), contact_phone: aForm.contact_phone.value.trim(),
        target_url: target || null, image_url: image || null,
        ...(placementsSchemaReady ? { placement_keys: selectedPlacements } : {})
      };
      const linkedCompany = companyRecordParts(aForm.company_record.value);
      if (editingAd) {
        let adUpdatePending = false;
        try {
          await req("supplier_ads?id=eq." + editingAd.id, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...row, updated_at: new Date().toISOString() }) });
        } catch (error) {
          if (!isPendingApproval(error)) throw error;
          adUpdatePending = true;
        }
        const currentCompany = editingAd.company_profile_id
          ? { type: "company_profile", id: editingAd.company_profile_id }
          : editingAd.directory_entity_id ? { type: "directory_entity", id: editingAd.directory_entity_id } : { type: "", id: "" };
        const linkChanged = linkedCompany.type !== currentCompany.type || linkedCompany.id !== currentCompany.id;
        let linkPending = false;
        if (companyLinksSchemaReady && linkChanged && (linkedCompany.type || currentCompany.type)) {
          const linkResult = await rpc("layan_admin_set_supplier_ad_company_link", {
            p_supplier_ad_id: editingAd.id,
            p_company_profile_id: linkedCompany.type === "company_profile" ? linkedCompany.id : null,
            p_directory_entity_id: linkedCompany.type === "directory_entity" ? linkedCompany.id : null
          });
          linkPending = linkResult === "pending";
        }
        if (adUpdatePending || linkPending) {
          const requested = [];
          if (adUpdatePending) requested.push("تعديل بيانات الإعلان");
          if (linkPending) requested.push("ربط ملف الشركة");
          say("تم إرسال " + requested.join(" و") + " إلى المدير للموافقة. سيُنفذ بعد اعتماده.");
        } else if (linkChanged && (linkedCompany.type || currentCompany.type)) {
          say("تم تحديث الإعلان وربطه بملف الشركة المختار.");
        } else {
          say("تم تحديث الإعلان الممول.");
        }
      } else {
        const days = Math.round(Number(aForm.days.value)), price = Math.max(0, Number(aForm.price.value) || 0);
        if (!(days >= 1 && days <= 365)) throw new Error("مدة النشر من يوم إلى 365 يومًا.");
        status.textContent = "جارٍ إنشاء الإعلان...";
        let created;
        try {
          created = await req("supplier_ads?select=id", { method: "POST", headers: { Prefer: "return=representation" },
            body: JSON.stringify({ ...row, owner_id: ownerId, status: "pending", plan_code: "custom", requested_days: days, requested_price: price, price: 0 }) });
        } catch (error) {
          if (!isPendingApproval(error)) throw error;
          say(linkedCompany.type
            ? "تم إرسال طلب إنشاء الإعلان للمدير للموافقة. بعد اعتماده افتح الإعلان من التعديل لربطه بملف الشركة."
            : "تم إرسال طلب إنشاء الإعلان للمدير للموافقة.");
          adDialog.close();
          loadAds();
          return;
        }
        const id = Array.isArray(created) ? created[0]?.id : created?.id;
        let linkNote = "";
        if (companyLinksSchemaReady && (linkedCompany.type === "company_profile" || linkedCompany.type === "directory_entity")) {
          const linkResult = await rpc("layan_admin_set_supplier_ad_company_link", {
            p_supplier_ad_id: id,
            p_company_profile_id: linkedCompany.type === "company_profile" ? linkedCompany.id : null,
            p_directory_entity_id: linkedCompany.type === "directory_entity" ? linkedCompany.id : null
          });
          linkNote = linkResult === "pending" ? " وربط ملف الشركة ينتظر اعتماد المدير" : " وتم ربطه بملف الشركة الموجود";
        }
        try {
          await rpc("layan_activate_supplier_ad", { p_ad_id: id, p_days: days, p_price: price });
          say("تم نشر الإعلان الممول لمدة " + days + " يومًا، ويظهر للزوار الآن." + linkNote);
        } catch (err) {
          say("تم حفظ الإعلان، وينتظر تفعيل أحد المُلّاك (" + (err.message || "") + ")." + linkNote);
        }
      }
      adDialog.close();
      loadAds();
    } catch (err) { status.textContent = err.message || "تعذر الحفظ."; }
    finally { btn.disabled = false; }
  });

  async function adAction(btn) {
    const item = btn.closest("[data-ad-id]"); const a = ads.find(x => x.id === item?.dataset.adId); if (!a) return;
    const act = btn.dataset.ad;
    if (act === "edit") return openAd(a);
    const patch = body => req("supplier_ads?id=eq." + a.id, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...body, updated_at: new Date().toISOString() }) });
    const askDays = (msg, def) => { const v = window.prompt(msg, String(def)); if (v === null) return null; const n = Math.round(Number(v)); if (!(n >= 1 && n <= 365)) { say("المدة من يوم إلى 365 يومًا."); return null; } return n; };
    btn.disabled = true;
    try {
      if (act === "activate") {
        const days = askDays("مدة نشر الإعلان بالأيام:", 30); if (!days) return;
        const priceText = window.prompt("المبلغ المتفق عليه بالجنيه (0 لو مجاني):", "0"); if (priceText === null) return;
        await rpc("layan_activate_supplier_ad", { p_ad_id: a.id, p_days: days, p_price: Math.max(0, Number(priceText) || 0) });
        say("تم تفعيل الإعلان ونشره.");
      } else if (act === "reject") {
        const reason = window.prompt("سبب الرفض:"); if (!reason || reason.trim().length < 3) return;
        await rpc("layan_reject_supplier_ad", { p_ad_id: a.id, p_reason: reason.trim() });
        say("تم رفض الإعلان.");
      } else if (act === "pause") {
        await patch({ status: "paused" }); say("تم إيقاف الإعلان مؤقتًا.");
      } else if (act === "resume") {
        if (a.ends_at && new Date(a.ends_at) <= new Date()) { const d = askDays("انتهت المدة. مدة النشر الجديدة بالأيام:", 30); if (!d) return; await patch({ status: "active", ends_at: new Date(Date.now() + d * 864e5).toISOString() }); }
        else await patch({ status: "active" });
        say("الإعلان منشور الآن.");
      } else if (act === "extend" || act === "renew") {
        const d = askDays("عدد الأيام" + (act === "extend" ? " الإضافية:" : " للنشر من اليوم:"), 30); if (!d) return;
        const from = act === "extend" && a.ends_at && new Date(a.ends_at) > new Date() ? new Date(a.ends_at).getTime() : Date.now();
        await patch({ status: "active", starts_at: act === "renew" ? new Date().toISOString() : a.starts_at || new Date().toISOString(), ends_at: new Date(from + d * 864e5).toISOString() });
        say("تم " + (act === "extend" ? "تمديد" : "تجديد") + " الإعلان.");
      } else if (act === "delete") {
        if (!window.confirm("حذف الإعلان الممول «" + a.title + "» نهائيًا؟")) return;
        const r = await rpc("layan_admin_delete_supplier_ad", { p_id: a.id });
        say(r === "pending" ? "تم إرسال طلب الحذف لاعتماد المدير." : "تم حذف الإعلان.");
      }
      await loadAds();
    } catch (err) {
      say(/Could not find|PGRST202/.test(err.message || "") ? "تحتاج هذه الخاصية تطبيق تحديث قاعدة البيانات (20261110120000)." : (err.message || "تعذر تنفيذ الإجراء."));
    } finally { btn.disabled = false; }
  }

  document.addEventListener("click", e => {
    const orderButton = e.target.closest("[data-ad-order]");
    if (orderButton && orderButton.closest("#adminSponsoredAdsOrderList")) return moveSponsoredAd(orderButton);
    const b = e.target.closest("[data-sp]"); if (b && b.closest("#adminSponsorsList")) return sponsorAction(b);
    const c = e.target.closest("[data-ad]"); if (c && c.closest("#adminSponsoredAdsList")) return adAction(c);
    if (e.target.closest("#addSponsorBtn")) return openSponsor(null);
    if (e.target.closest("#addSponsoredAdBtn")) return openAd(null);
    if (e.target.closest("#adminRefreshAll")) setTimeout(() => { loadSponsors(); loadAds(); }, 400);
  });
  window.addEventListener("asyut:admin-ready", () => { A = window.AsyutAdmin; loadSponsors(); loadAds(); });
})();
