// Anti-clickjacking: GitHub Pages cannot send X-Frame-Options, so the admin page refuses to run inside a frame.
if (window.top !== window.self) { document.documentElement.style.display = "none"; try { window.top.location = window.self.location.href; } catch (_) {} }
document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const config = window.LAYAN_CONFIG || {};
  const base = String(config.SUPABASE_URL || "").replace(/\/$/, "");
  const key = config.SUPABASE_PUBLISHABLE_KEY || "";
  const list = document.getElementById("pendingAds");
  const propertyDocsList = document.getElementById("pendingPropertyDocuments");
  const companyProfilesList = document.getElementById("pendingCompanyProfiles");
  const companyClaimsList = document.getElementById("pendingCompanyClaims");
  const companyEntityUpdatesList = document.getElementById("pendingCompanyEntityUpdates");
  const marketplaceList = document.getElementById("pendingMarketplaceListings");
  const companyAdsList = document.getElementById("pendingCompanyAds");
  const adSlotsList = document.getElementById("pendingAdSlots");
  const usersList = document.getElementById("adminUsers");
  const status = document.getElementById("adminStatus");
  const login = document.getElementById("adminLogin");
  const email = document.getElementById("adminEmail");
  const authPanel = document.getElementById("authPanel");
  const adminConsole = document.getElementById("adminConsole");
  const reviewPanel = document.getElementById("reviewPanel");
  const otpField = document.getElementById("adminOtpField");
  const otpCode = document.getElementById("adminOtpCode");
  const otpHint = document.getElementById("adminOtpHint");
  const resendOtp = document.getElementById("adminResendOtp");
  const changeEmail = document.getElementById("adminChangeEmail");
  const loginSubmit = login?.querySelector("#adminLoginSubmit");
  let otpRequested = false;
  // The admin page uses the same verified Supabase session as every other platform page.
  const auth = window.LAYAN_SUPABASE;
  let session = auth?.getSession?.() || null;
  const setStatus = message => { status.textContent = message || ""; };
  async function ownerVideoAction(payload) {
    await ensureFreshSession();
    const response = await fetch(base + "/functions/v1/guest-intake", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
      body: JSON.stringify(payload), redirect: "error"
    });
    const raw = await response.text(); let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
    if (!response.ok) throw new Error(data?.error || "تعذر تنفيذ إجراء فيديو العقار.");
    return data;
  }
  async function loadOwnerVideoPreviews(rows) {
    await Promise.all((rows || []).filter(row => row.video_staging_path).map(async row => {
      const card = Array.from(document.querySelectorAll("#pendingPropertyOffers [data-property-offer-id]")).find(node => node.dataset.propertyOfferId === String(row.id));
      const target = card?.querySelector("[data-owner-video-preview]");
      if (!target) return;
      try {
        const preview = await ownerVideoAction({ action: "admin-preview-owner-video", kind: "new", id: row.id });
        const video = document.createElement("video");
        video.controls = true; video.playsInline = true; video.preload = "metadata";
        video.style.cssText = "display:block;width:min(100%,520px);max-height:260px;margin:10px 0;background:#17120f";
        video.src = preview.preview_url; target.replaceChildren(video);
      } catch (error) { target.textContent = error.message || "تعذرت معاينة الفيديو الخاص."; }
    }));
  }
  async function ensureFreshSession() {
    if (!session?.access_token) session = auth?.getSession?.() || null;
    if (!session?.access_token) throw new Error("سجّل الدخول إلى حساب الإدارة أولًا.");
    const expiresAt = Number(session.expires_at || 0);
    if (expiresAt > Math.floor(Date.now() / 1000) + 60) return;
    try {
      if (!auth?.requireAuthenticated) throw new Error("خدمة التحقق من الجلسة غير جاهزة.");
      session = await auth.requireAuthenticated();
    } catch (_) {
      session = null;
      showState(false);
      throw new Error("انتهت جلسة الإدارة. سجّل الدخول مرة أخرى.");
    }
  }
  async function request(path, options = {}) {
    if (!base || !key) throw new Error("إعدادات قاعدة البيانات غير مكتملة.");
    const isAuthEndpoint = path.startsWith("/auth/v1/");
    if (!isAuthEndpoint) await ensureFreshSession();
    let response;
    try {
      const isAuthEndpoint = path.startsWith("/auth/v1/");
      response = await fetch(base + path, {
        ...options,
        headers: {
          apikey: key,
          Authorization: "Bearer " + (isAuthEndpoint ? key : (session?.access_token || key)),
          "Content-Type": "application/json",
          ...(options.headers || {})
        }
      });
    } catch (networkError) {
      throw new Error("تعذر الاتصال بخدمة Supabase. تحقق من الإنترنت وإعدادات عنوان المشروع والمفتاح العام ثم أعد المحاولة.");
    }
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) { data = raw; }
    if (!response.ok) {
      const detail = data?.message || data?.error_description || data?.msg || data?.error || data?.details || data?.hint;
      if (response.status === 401 && !isAuthEndpoint) {
        session = null;
        showState(false);
        throw new Error("انتهت جلسة الإدارة أو لم تعد صالحة. سجّل الدخول مرة أخرى.");
      }
      if (response.status === 400 && path.startsWith("/auth/v1/token")) {
        throw new Error(detail || "بيانات الدخول غير صحيحة أو لم يتم تفعيل تأكيد البريد في حساب Supabase.");
      }
      throw new Error(detail || ("تعذر تنفيذ الطلب (HTTP " + response.status + ")."));
    }
    return data;
  }
  async function requestOneRow(path, options = {}) {
    const rows = await request(path, {
      ...options,
      headers: { ...(options.headers || {}), Prefer: "return=representation" }
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error("لم يؤكد الخادم تحديث السجل المطلوب. ربما تغيّرت حالته أو لم يعد متاحًا للمراجعة؛ حدّث القائمة وحاول مرة أخرى.");
    }
    return rows[0];
  }
  async function sendEmailAnnouncement(recordType, recordId) {
    await ensureFreshSession();
    const response = await fetch(base + "/functions/v1/email-notifications", {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "dispatch",
        record_type: recordType,
        record_id: String(recordId)
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر إرسال تنبيه البريد.");
    return data;
  }
  function emailDispatchMessage(result) {
    if (!result) return "";
    if (result.sent > 0) {
      return " تم إرسال إشعار البريد إلى " + result.sent + " مشترك" +
        (result.failed ? "، وتعذر الإرسال إلى " + result.failed : "") + ".";
    }
    if (result.failed > 0) return " تعذر إرسال إشعار البريد إلى " + result.failed + " مشترك.";
    return " لا يوجد مشترك مفعّل بإشعارات البريد لهذا التحديث.";
  }
  async function tryEmailAnnouncement(recordType, recordId) {
    if (recordType === "property_offer") {
      return " سيتم إدراج العقار في ملخص البريد اليومي الساعة 11 مساءً.";
    }
    try { return emailDispatchMessage(await sendEmailAnnouncement(recordType, recordId)); }
    catch (error) {
      console.warn("ASYUT AQAR email announcement failed:", recordType, recordId, error);
      return " تعذر إرسال إشعار البريد، لكن تم حفظ النشر أو التفعيل.";
    }
  }

  function setAdminOtpStep(showCode) {
    otpRequested = Boolean(showCode);
    if (otpField) otpField.hidden = !otpRequested;
    if (otpHint) otpHint.hidden = !otpRequested;
    if (otpCode) {
      otpCode.required = otpRequested;
      otpCode.value = "";
    }
    if (email) email.readOnly = otpRequested;
    if (resendOtp) resendOtp.hidden = !otpRequested;
    if (changeEmail) changeEmail.hidden = !otpRequested;
    if (loginSubmit) loginSubmit.textContent = otpRequested ? "تأكيد الكود والدخول" : "إرسال كود الدخول";
  }

  function showState(isLoggedIn) {
    authPanel.hidden = isLoggedIn;
    if (adminConsole) adminConsole.hidden = !isLoggedIn;
    reviewPanel.hidden = !isLoggedIn;
    if (!isLoggedIn) setAdminOtpStep(false);
  }
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
  }
  // Only http/https links are ever rendered as clickable; anything else (javascript:, data:, ...) is disabled.
  const safeUrl = value => { try { const u = new URL(String(value || "")); return ["https:", "http:"].includes(u.protocol) ? u.href : ""; } catch (_) { return ""; } };
  const linkHtml = (url, label) => {
    if (!url) return "";
    const s = safeUrl(url);
    return s ? '<a href="' + esc(s) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>'
             : '<span class="admin-chip">رابط غير آمن تم تعطيله (' + label + ')</span>';
  };
  function render(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      list.innerHTML = '<p class="admin-empty">لا توجد إعلانات قيد المراجعة حاليًا.</p>';
      return;
    }
    list.innerHTML = rows.map(ad => '<article class="admin-ad" data-ad-id="' + esc(ad.id) + '">' +
      '<div><span class="admin-chip">' + esc(ad.category) + '</span><h2>' + esc(ad.title) + '</h2>' +
      '<p><strong>النشاط:</strong> ' + esc(ad.business_name) + '</p><p>' + esc(ad.description) + '</p>' +
      '<p><strong>الهاتف:</strong> ' + esc(ad.contact_phone) + '</p><p><strong>نوع الطلب:</strong> ' + 'طلب إعلان مخصص' + '</p>' +
      '<p><strong>المدة:</strong> ' + (Number(ad.requested_days) > 0 ? esc(ad.requested_days) + ' يومًا (مبدئية)' : 'تُحدد بعد الاتفاق') + '</p>' +
      (ad.image_url ? '<p>' + linkHtml(ad.image_url, 'عرض صورة الإعلان') + '</p>' : '') +
      (ad.target_url ? '<p>' + linkHtml(ad.target_url, 'رابط النشاط') + '</p>' : '') +
      '</div><div class="admin-actions">' +
      '<div class="admin-activation-fields"><label>المدة المتفق عليها (يومًا)<input type="number" min="1" max="365" step="1" value="' + esc(ad.requested_days > 0 ? ad.requested_days : "") + '" data-agreed-days></label>' +
      '<label>السعر المتفق عليه (جنيه)<input type="number" min="0" step="1" placeholder="اكتب السعر بعد الاتفاق" data-agreed-price></label></div>' +
      '<button type="button" class="btn btn-gold" data-action="activate">تفعيل بعد تأكيد الاتفاق</button>' +
      '<button type="button" class="btn btn-outline-dark" data-action="reject">رفض الطلب</button></div></article>').join("");
  }
  async function loadPendingPropertyOffers() {
    const target = document.getElementById("pendingPropertyOffers");
    if (!target) return;
    target.innerHTML = '<p class="admin-empty">جارٍ تحميل تفاصيل التنازلات والعقارات...</p>';
    try {
      const baseColumns = "id,title,owner_id,property_type,listing_purpose,city,area,area_m2,area_details,bedrooms_details,price_details,video_url,video_staging_path,building_floors,building_units_count,building_available_units_count,total_price,price_on_request,rental_period,rental_furnishing,rental_security_deposit,rental_minimum_months,down_payment,paid_amount,remaining_amount,monthly_installment,assignment_fee,discount_amount,developer_name,project_name,contact_name,contact_phone,description,verification_status,developer_approval_status,verification_notes,created_at";
      const legacyColumns = baseColumns.split(",").filter(name =>
        !["owner_id", "rental_period", "rental_furnishing", "rental_security_deposit", "rental_minimum_months", "building_floors", "building_units_count", "building_available_units_count", "area_details", "bedrooms_details", "price_details", "video_url", "video_staging_path"].includes(name)
      ).join(",");
      const filters = "&status=eq.pending&or=(verification_status.eq.pending,verification_status.eq.under_review)&order=created_at.asc";
      let rows;
      try { rows = await request("/rest/v1/property_offers?select=" + baseColumns + filters); }
      catch (error) {
        if (!/rental_period|rental_furnishing|rental_security_deposit|rental_minimum_months|building_floors|building_units_count|building_available_units_count|area_details|bedrooms_details|price_details|video_url|video_staging_path|column .* does not exist|schema cache|PGRST204/i.test(String(error.message || error)) && !/HTTP 400/.test(String(error.message || error))) throw error;
        rows = await request("/rest/v1/property_offers?select=" + legacyColumns + filters);
      }
      if (!Array.isArray(rows) || !rows.length) { target.innerHTML = '<p class="admin-empty">لا توجد إعلانات عقارية معلقة.</p>'; return; }
      target.innerHTML = rows.map(x => '<article class="admin-ad" data-property-offer-id="' + esc(x.id) + '"' + (x.video_staging_path ? ' data-owner-video-staged="1"' : '') + '><div><span class="admin-chip">' + esc(x.property_type || "عقار") + ' · ' + esc(x.listing_purpose || "بيع") + '</span><h2>' + esc(x.title) + '</h2><p><strong>الموقع:</strong> ' + esc(x.city || "أسيوط") + (x.area ? " · " + esc(x.area) : "") + '</p><p><strong>المساحة:</strong> ' + (x.area_m2 == null ? "غير محددة" : esc(x.area_m2) + " م²") + '</p>' + (x.area_details ? '<p><strong>تفاصيل المساحة:</strong> ' + esc(x.area_details) + '</p>' : '') + (x.bedrooms_details ? '<p><strong>تفاصيل الغرف:</strong> ' + esc(x.bedrooms_details) + '</p>' : '') + (["عمارة", "برج"].includes(x.property_type) ? '<p><strong>بيانات المبنى:</strong> ' + (x.building_floors != null ? esc(x.building_floors) + " دور" : "عدد الأدوار غير محدد") + (x.building_units_count != null ? " · " + esc(x.building_units_count) + " وحدة إجمالًا" : "") + (x.building_available_units_count != null ? " · " + esc(x.building_available_units_count) + " وحدة متاحة" : "") + '</p>' : '') + '<p><strong>' + (x.listing_purpose === "استبدال" ? "فرق السعر للاستبدال" : "السعر") + ':</strong> ' + (x.price_on_request ? "عند التواصل" : Number(x.total_price || 0).toLocaleString("ar-EG-u-nu-latn") + " جنيه") + '</p>' + (x.price_details ? '<p><strong>تفاصيل السعر:</strong> ' + esc(x.price_details) + '</p>' : '') + (x.video_url ? (/youtube|youtu\\.be/i.test(x.video_url) ? '<p><a href="' + esc(x.video_url) + '" target="_blank" rel="noopener noreferrer">مشاهدة فيديو يوتيوب</a></p>' : '<video controls playsinline preload="metadata" style="display:block;width:min(100%,520px);max-height:260px;margin:10px 0;background:#17120f" src="' + esc(x.video_url) + '"></video>') : '') + (x.video_staging_path ? '<div data-owner-video-preview>جارٍ تجهيز معاينة الفيديو الخاص...</div>' : '') + (x.listing_purpose === "إيجار" ? '<p><strong>تفاصيل الإيجار:</strong> ' + esc(x.rental_period || "شهري") + ' · ' + esc(x.rental_furnishing || "حالة التأثيث غير محددة") + (x.rental_security_deposit != null ? ' · التأمين: ' + Number(x.rental_security_deposit).toLocaleString("ar-EG-u-nu-latn") + ' جنيه' : '') + (x.rental_minimum_months != null ? ' · الحد الأدنى: ' + esc(x.rental_minimum_months) + ' شهر' : '') + '</p>' : '') + '<p><strong>المقدم:</strong> ' + Number(x.down_payment || 0).toLocaleString("ar-EG-u-nu-latn") + ' جنيه · <strong>المدفوع:</strong> ' + Number(x.paid_amount || 0).toLocaleString("ar-EG-u-nu-latn") + ' جنيه</p><p><strong>المتبقي:</strong> ' + Number(x.remaining_amount || 0).toLocaleString("ar-EG-u-nu-latn") + ' جنيه · <strong>القسط:</strong> ' + Number(x.monthly_installment || 0).toLocaleString("ar-EG-u-nu-latn") + ' جنيه</p><p><strong>رسوم التنازل:</strong> ' + Number(x.assignment_fee || 0).toLocaleString("ar-EG-u-nu-latn") + ' جنيه · <strong>الخصم:</strong> ' + Number(x.discount_amount || 0).toLocaleString("ar-EG-u-nu-latn") + ' جنيه</p><p><strong>المطور/المشروع:</strong> ' + esc(x.developer_name || "غير مسجل") + ' / ' + esc(x.project_name || "غير مسجل") + '</p><p><strong>صاحب الإعلان:</strong> ' + esc(x.contact_name || "غير مسجل") + ' · ' + esc(x.contact_phone || "لا يوجد هاتف") + '</p><p>' + esc(x.description || "") + '</p><p><strong>حالة التحقق:</strong> ' + esc(x.verification_status || "غير محددة") + ' · <strong>موافقة المطور:</strong> ' + esc(x.developer_approval_status || "غير محددة") + '</p>' + (x.verification_notes ? '<p class="admin-chip">' + esc(x.verification_notes) + '</p>' : '') + '<div class="admin-actions"><button type="button" class="btn btn-gold" data-property-action="approve">اعتماد ونشر</button><button type="button" class="btn btn-outline-dark" data-property-action="reject">رفض مع السبب</button></div></div></article>').join("");
      await loadOwnerVideoPreviews(rows);
    } catch (error) { target.innerHTML = '<p class="admin-empty">' + esc(error.message || "تعذر تحميل الإعلانات العقارية.") + '</p>'; }
  }
  async function loadTrustBadgeOffers() {
    const target = document.getElementById("trustBadgeOffers");
    if (!target) return;
    target.innerHTML = '<p class="admin-empty">جارٍ تحميل الإعلانات المنشورة...</p>';
    try {
      const rows = await request("/rest/v1/property_offers?select=id,title,city,area,contact_name,contact_phone,developer_name,trust_badge,trust_badge_at&status=eq.available&order=created_at.desc&limit=300");
      if (!Array.isArray(rows) || !rows.length) { target.innerHTML = '<p class="admin-empty">لا توجد إعلانات منشورة حاليًا.</p>'; return; }
      const option = (value, label, current) => '<option value="' + value + '"' + ((current || "") === value ? " selected" : "") + '>' + label + '</option>';
      target.innerHTML = rows.map(x => '<article class="admin-ad" data-trust-offer-id="' + esc(x.id) + '"><div><span class="admin-chip">ASY-' + esc(String(x.id).padStart(4, "0")) + '</span><h2>' + esc(x.title) + '</h2>' +
        '<p><strong>الموقع:</strong> ' + esc(x.city || "أسيوط") + (x.area ? " · " + esc(x.area) : "") + ' · <strong>المعلن:</strong> ' + esc(x.contact_name || x.developer_name || "غير مسجل") + ' · ' + esc(x.contact_phone || "") + '</p>' +
        '<div class="admin-actions"><label>الشارة <select data-trust-badge>' + option("", "بدون توثيق", x.trust_badge) + option("owner", "مالك موثّق", x.trust_badge) + option("company", "شركة موثّقة", x.trust_badge) + '</select></label>' +
        '<button type="button" class="btn btn-gold" data-trust-save>حفظ الشارة</button></div></div></article>').join("");
    } catch (error) {
      const message = /trust_badge/.test(String(error.message || "")) ? "يلزم تطبيق تحديث قاعدة البيانات الخاص بشارات التوثيق أولًا." : (error.message || "تعذر تحميل الإعلانات المنشورة.");
      target.innerHTML = '<p class="admin-empty">' + esc(message) + '</p>';
      throw new Error(message);
    }
  }
  document.getElementById("trustBadgeOffers")?.addEventListener("click", async event => {
    const button = event.target.closest("[data-trust-save]");
    const card = button?.closest("[data-trust-offer-id]");
    if (!button || !card) return;
    const badge = card.querySelector("[data-trust-badge]")?.value || "";
    button.disabled = true;
    try {
      await request("/rest/v1/rpc/layan_admin_set_offer_trust_badge", { method: "POST", body: JSON.stringify({ p_id: Number(card.dataset.trustOfferId), p_badge: badge || null }) });
      setStatus(badge ? "تم حفظ شارة التوثيق للإعلان." : "تمت إزالة شارة التوثيق من الإعلان.");
    } catch (error) {
      setStatus(error.message || "تعذر حفظ شارة التوثيق.");
    } finally { button.disabled = false; }
  });
  async function loadPendingPropertyDocuments() {
    if (!propertyDocsList) return;
    propertyDocsList.innerHTML = '<p class="admin-empty">جارٍ تحميل مستندات العقارات...</p>';
    try {
      const rows = await request("/rest/v1/property_offers?select=id,title,developer_name,project_name,document_urls,created_at&status=eq.pending&order=created_at.asc");
      const documentCount = Array.isArray(rows) ? rows.reduce((total, offer) => total + (Array.isArray(offer.document_urls) ? offer.document_urls.filter(path => typeof path === "string" && path.startsWith("documents/")).length : 0), 0) : 0;
      const documentCountEl = document.getElementById("statPendingDocuments");
      if (documentCountEl) documentCountEl.textContent = String(documentCount);
      if (!Array.isArray(rows) || !rows.length) {
        propertyDocsList.innerHTML = '<p class="admin-empty">لا توجد مستندات عقارات معلقة للمراجعة حاليًا.</p>';
        return;
      }
      const cards = [];
      for (const offer of rows) {
        const docs = Array.isArray(offer.document_urls) ? offer.document_urls.filter(path => typeof path === "string" && path.startsWith("documents/")) : [];
        // Do not show an empty document card for an offer that has no attached files.
        if (!docs.length) continue;
        const links = [];
        for (const path of docs) {
          if (typeof path !== "string" || !path.startsWith("documents/")) continue;
          const response = await fetch(base + "/storage/v1/object/sign/layan-property-documents/" + path.split("/").map(encodeURIComponent).join("/"), {
            method:"POST",headers:{apikey:key,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({expiresIn:600})
          });
          const result = await response.json().catch(()=>({}));
          if (!response.ok || !result.signedURL) continue;
          const href = safeUrl(result.signedURL.startsWith("http") ? result.signedURL : base + "/storage/v1" + result.signedURL);
          if (!href) continue;
          links.push('<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">فتح مستند خاص</a>');
        }
        cards.push('<article class="admin-ad"><div><h3>'+esc(offer.title)+'</h3><p><strong>المطور:</strong> '+esc(offer.developer_name || "غير مسجل")+'</p><p><strong>المشروع:</strong> '+esc(offer.project_name || "غير مسجل")+'</p><p><strong>المستندات:</strong> '+links.length+' من '+docs.length+'</p>'+ (links.length ? links.join(" · ") : '<span>تعذر إنشاء روابط العرض المؤقتة.</span>') +'</div></article>');
      }
      propertyDocsList.innerHTML = cards.length ? cards.join("") : '<p class="admin-empty">لا توجد مستندات مرفقة بعقارات قيد المراجعة حاليًا.</p>';
    } catch (error) {
      const documentCountEl = document.getElementById("statPendingDocuments");
      if (documentCountEl) documentCountEl.textContent = "—";
      propertyDocsList.innerHTML = '<p class="admin-empty">'+esc(error.message || "تعذر تحميل مستندات العقارات.")+'</p>';
      throw error;
    }
  }
  let companyDraftSupported = false;
  async function loadPendingCompanyProfiles() {
    if (!companyProfilesList) return;
    companyProfilesList.innerHTML = '<p class="admin-empty">جارٍ تحميل طلبات ملفات الشركات...</p>';
    let rows;
    try {
      // Scoped SECURITY DEFINER RPC returns the review queue only after checking layan_is_admin().
      rows = await request("/rest/v1/rpc/layan_admin_list_company_profiles", { method: "POST", body: "{}" });
      companyDraftSupported = true;
    } catch (error) {
      companyDraftSupported = false;
      throw new Error("تعذر تحميل طلبات الشركات عبر قناة الإدارة الآمنة: " + (error.message || "تحقق من تطبيق تحديث قاعدة البيانات."));
    }
    if (!Array.isArray(rows) || !rows.length) {
      companyProfilesList.innerHTML = '<p class="admin-empty">لا توجد طلبات ملفات شركات معلقة.</p>';
      return;
    }
    companyProfilesList.innerHTML = rows.map(row => {
      const isUpdate = companyDraftSupported && row.status === "active" && row.update_status === "pending" && row.pending_update && typeof row.pending_update === "object";
      const c = isUpdate ? Object.assign({}, row, row.pending_update) : row;
      const services = Array.isArray(c.services) ? c.services : [];
      const projects = Array.isArray(c.projects) ? c.projects : [];
      const gallery = Array.isArray(c.gallery_urls) ? c.gallery_urls : [];
      return '<article class="admin-ad" data-company-profile-id="' + esc(row.id) + '" data-company-kind="' + (isUpdate ? "update" : "new") + '">' +
        '<div class="company-review-details" data-company-details hidden>' +
        '<span class="admin-chip">' + esc(c.category) + '</span> <span class="admin-chip">' + (isUpdate ? "طلب تعديل على ملف منشور — النسخة المنشورة ما زالت ظاهرة" : "طلب جديد أو إعادة إرسال") + '</span>' +
        '<h2>' + esc(c.company_name) + '</h2><p>' + esc(c.description) + '</p>' +
        '<p><strong>المدينة:</strong> ' + esc(c.city || "أسيوط") + (c.address ? ' — <strong>العنوان:</strong> ' + esc(c.address) : '') + '</p>' +
        '<p><strong>الهاتف:</strong> ' + esc(c.phone) + (c.whatsapp ? ' — <strong>واتساب:</strong> ' + esc(c.whatsapp) : '') + '</p>' +
        '<p><strong>ممثل الشركة:</strong> ' + esc(row.representative_name || "لم تُسجّل بيانات الممثل") + (row.representative_role ? ' · ' + esc(row.representative_role) : '') + '</p>' +
        (row.evidence_description ? '<p><strong>دليل الصفة:</strong> ' + esc(row.evidence_description) + '</p>' : '') +
        (row.evidence_url ? '<p>' + linkHtml(row.evidence_url, 'رابط صفحة أو موقع رسمي') + '</p>' : '') +
        '<p><strong>الخدمات:</strong> ' + esc(services.join("، ")) + '</p>' +
        '<p><strong>المشروعات:</strong> ' + esc(projects.map(p => (p && p.title) || "").filter(Boolean).join("، ") || "لم تُضف") + '</p>' +
        (c.website ? '<p>' + linkHtml(c.website, 'الموقع الإلكتروني') + '</p>' : '') +
        (c.logo_url ? '<p>' + linkHtml(c.logo_url, 'شعار الشركة') + '</p>' : '') +
        '<p><strong>صور الأعمال:</strong> ' + gallery.length + '</p>' + gallery.map((u, i) => linkHtml(u, 'صورة ' + (i + 1))).join(' · ') +
        '</div>' + (!isUpdate ?
          '<div class="admin-verification-controls"><label>وسيلة التحقق من ممثل الشركة<select data-company-verification-method><option value="">اختر وسيلة التحقق</option><option value="official_phone">اتصال بالهاتف</option><option value="official_website">التحقق من الموقع أو الصفحة الرسمية</option><option value="authorization_letter">مراجعة تفويض من الشركة</option><option value="registration_document">مراجعة مستند تسجيل النشاط</option><option value="in_person">تحقق مباشر بالحضور</option></select></label><label>ملخص التحقق<textarea data-company-verification-note rows="2" maxlength="500" placeholder="اذكر وسيلة التواصل وما الذي تأكدت منه."></textarea></label></div>' :
          '<p class="admin-chip">الممثل سبق التحقق منه؛ هذا الطلب خاص بتحديث بيانات الملف.</p>') +
        '<div class="admin-actions"><button type="button" class="btn btn-outline-dark" data-company-action="review" aria-expanded="false">مراجعة البيانات</button>' +
        '<button type="button" class="btn btn-gold" data-company-action="approve">اعتماد ونشر الملف</button>' +
        '<button type="button" class="btn btn-outline-dark" data-company-action="request_changes">طلب استكمال البيانات</button>' +
        '<button type="button" class="btn btn-outline-dark" data-company-action="reject">رفض الطلب</button></div></article>';
    }).join("");
  }

  async function loadPendingCompanyClaims() {
    if (!companyClaimsList) return;
    companyClaimsList.innerHTML = '<p class="admin-empty">جارٍ تحميل طلبات استلام ملفات الجهات...</p>';
    try {
      const rows = await request("/rest/v1/rpc/company_claim_admin_list", { method: "POST", body: "{}" });
      const count = Array.isArray(rows) ? rows.length : 0;
      const countEl = document.getElementById("statPendingCompanyClaims");
      if (countEl) countEl.textContent = String(count);
      if (!count) {
        companyClaimsList.innerHTML = '<p class="admin-empty">لا توجد طلبات استلام ملفات معلقة.</p>';
        return;
      }
      const entityIds = [...new Set(rows.map(row => String(row.directory_entity_id || "")).filter(id => /^[0-9a-f-]{36}$/i.test(id)))];
      const entityDetailsById = new Map();
      if (entityIds.length) {
        try {
          const filter = encodeURIComponent("(" + entityIds.join(",") + ")");
          let entities;
          try {
            entities = await request("/rest/v1/directory_entities?select=id,entity_type,service_category&id=in." + filter);
          } catch (_) {
            entities = await request("/rest/v1/directory_entities?select=id,entity_type&id=in." + filter);
          }
          if (Array.isArray(entities)) entities.forEach(entity => entityDetailsById.set(String(entity.id), entity));
        } catch (error) {
          console.warn("تعذر تحميل تصنيفات ملفات طلبات الاستلام؛ ستظل المراجعة متاحة:", error);
        }
      }
      const serviceCategoryLabels = {
        contracting_construction: "مقاولات وإنشاءات",
        real_estate_marketing: "تسويق عقاري",
        real_estate_brokerage: "وساطة ومكتب عقاري",
        building_materials: "مواد بناء وتشطيب",
        finishing_decoration: "تشطيب وديكور",
        furniture_furnishings: "أثاث وفرش وتجهيز وحدات",
        engineering_design: "مكاتب هندسية وتصميم معماري",
        maintenance_property_management: "صيانة وإدارة عقارات",
        real_estate_consultancy: "استشارات عقارية",
        real_estate_development: "تطوير ومشروعات عقارية",
        real_estate_sales: "مبيعات عقارية",
        other_real_estate_services: "خدمات عقارية مساندة"
      };
      const legacyEntityLabels = {
        developer: "مطور عقاري", marketing: "تسويق عقاري", brokerage: "وساطة عقارية",
        contractor: "مقاولات", public_authority: "جهة عامة", sales_office: "مكتب مبيعات",
        consultant: "استشارات عقارية", other: "جهة أخرى"
      };
      companyClaimsList.innerHTML = rows.map(row => {
        const entity = entityDetailsById.get(String(row.directory_entity_id)) || {};
        const entityCategory = serviceCategoryLabels[entity.service_category] || legacyEntityLabels[entity.entity_type] || "ملف جهة";
        const phone = String(row.contact_phone || "");
        const phoneDigits = phone.replace(/[^0-9]/g, "");
        const createdAt = row.created_at ? new Date(row.created_at).toLocaleString("ar-EG-u-nu-latn") : "—";
        const profileUrl = "./company.html?entity_id=" + encodeURIComponent(row.directory_entity_id);
        const waText = "مرحبًا " + String(row.representative_name || "") + "، بخصوص طلب استلام ملف " + String(row.company_name || "") + " على أسيوط عقار: " + String(row.admin_notes || "نحتاج استكمال التحقق من الصفة والتفويض.");
        const whatsappNumber = phoneDigits.startsWith("0") ? "20" + phoneDigits.slice(1) : phoneDigits;
        const whatsapp = whatsappNumber.length >= 10
          ? '<a class="btn btn-outline-dark" href="https://wa.me/' + esc(whatsappNumber) + '?text=' + encodeURIComponent(waText) + '" target="_blank" rel="noopener noreferrer">مراسلة واتساب</a>'
          : "";
        return '<article class="admin-ad" data-company-claim-id="' + esc(row.id) + '">' +
          '<div><span class="admin-chip">طلب استلام ملف · قيد المراجعة</span><span class="admin-chip">' + esc(entityCategory) + '</span>' +
          '<h2>' + esc(row.company_name || "جهة غير محددة") + '</h2>' +
          '<p><strong>ممثل الجهة:</strong> ' + esc(row.representative_name) + ' — ' + esc(row.representative_role) + '</p>' +
          '<p><strong>رقم التواصل:</strong> <a href="tel:' + esc(phoneDigits) + '">' + esc(phone) + '</a>' +
          (row.contact_email ? ' — <strong>البريد:</strong> ' + esc(row.contact_email) : '') + '</p>' +
          (row.notes ? '<p><strong>ملاحظات الممثل:</strong> ' + esc(row.notes) + '</p>' : '') +
          (row.evidence_description ? '<p><strong>وصف دليل الصفة:</strong> ' + esc(row.evidence_description) + '</p>' : '') +
          (row.evidence_url ? '<p><strong>رابط دليل الصفة:</strong> <a href="' + esc(row.evidence_url) + '" target="_blank" rel="noopener noreferrer">فتح الرابط الرسمي ↗</a></p>' : '') +
          (row.official_phone ? '<p><strong>هاتف الجهة المسجل بالدليل:</strong> ' + esc(row.official_phone) + '</p>' : '') +
          (row.official_email ? '<p><strong>بريد الجهة المسجل بالدليل:</strong> ' + esc(row.official_email) + '</p>' : '') +
          (row.official_website ? '<p><strong>موقع الجهة المسجل بالدليل:</strong> <a href="' + esc(row.official_website) + '" target="_blank" rel="noopener noreferrer">فتح الموقع ↗</a></p>' : '') +
          (row.admin_notes ? '<p><strong>ملاحظات الإدارة:</strong> ' + esc(row.admin_notes) + '</p>' : '') +
          '<p><strong>تاريخ الطلب:</strong> ' + esc(createdAt) + '</p>' +
          '<p><a href="' + esc(profileUrl) + '" target="_blank" rel="noopener noreferrer">فتح ملف الجهة</a> · <span>معرّف حساب مقدم الطلب: ' + esc(row.requester_user_id) + '</span></p></div>' +
          '<div class="admin-verification-controls">' +
          '<label>وسيلة التحقق التي راجعتها الإدارة<select data-verification-method><option value="">اختر وسيلة التحقق قبل الاعتماد</option><option value="official_phone">اتصال بالهاتف الرسمي المسجل</option><option value="official_email">تأكيد من البريد الرسمي</option><option value="official_website">التحقق من الموقع أو الصفحة الرسمية</option><option value="authorization_letter">مراجعة تفويض من الجهة</option><option value="registration_document">مراجعة مستند تسجيل النشاط</option><option value="in_person">تحقق مباشر بالحضور</option></select></label>' +
          '<label>ملخص التحقق الذي قمت به<textarea data-verification-note rows="2" maxlength="500" placeholder="مثال: تم الاتصال بالرقم الرسمي المسجل وتأكدت صفة المدير والتفويض."></textarea></label>' +
          '</div><div class="admin-actions">' + whatsapp +
          '<button type="button" class="btn btn-gold" data-company-claim-action="approve">اعتماد بعد التحقق</button>' +
          '<button type="button" class="btn btn-outline-dark" data-company-claim-action="request_info">طلب استكمال البيانات</button>' +
          '<button type="button" class="btn btn-outline-dark" data-company-claim-action="reject">رفض الطلب</button>' +
          '</div></article>';
      }).join("");
    } catch (error) {
      companyClaimsList.innerHTML = '<p class="admin-empty">' + esc(error.message || "تعذر تحميل طلبات استلام الملفات.") + '</p>';
      const countEl = document.getElementById("statPendingCompanyClaims");
      if (countEl) countEl.textContent = "—";
      throw error;
    }
  }

  async function loadPendingCompanyEntityUpdates() {
    if (!companyEntityUpdatesList) return;
    companyEntityUpdatesList.innerHTML = '<p class="admin-empty">جارٍ تحميل تعديلات ملفات الجهات...</p>';
    try {
      const rows = await request("/rest/v1/rpc/company_entity_profile_update_admin_list", { method: "POST", body: "{}" });
      const count = Array.isArray(rows) ? rows.length : 0;
      const countEl = document.getElementById("statPendingCompanyEntityUpdates");
      if (countEl) countEl.textContent = String(count);
      if (!count) {
        companyEntityUpdatesList.innerHTML = '<p class="admin-empty">لا توجد تعديلات ملفات معلقة.</p>';
        return;
      }
      const labels = {
        name_ar:"اسم الجهة",name_en:"الاسم بالإنجليزية",description:"وصف النشاط",
        website_url:"الموقع الإلكتروني",public_phone:"الهاتف",public_whatsapp:"واتساب",
        public_email:"البريد الإلكتروني",public_address:"العنوان",service_category:"مجال الخدمة",
        public_logo_url:"الشعار",public_business_hours:"مواعيد العمل",
        public_services:"الخدمات",public_gallery_urls:"صور الأعمال",public_coverage_areas:"مناطق التغطية"
      };
      companyEntityUpdatesList.innerHTML = rows.map(row => {
        const payload = row.payload && typeof row.payload === "object" ? row.payload : {};
        const details = Object.entries(payload).map(([key,value]) => {
          const formatted = Array.isArray(value) ? value.join("، ") : (value == null ? "مسح القيمة" : String(value));
          return '<p><strong>' + esc(labels[key] || key) + ':</strong> ' + esc(formatted) + '</p>';
        }).join("");
        const profileUrl = "./company.html?entity_id=" + encodeURIComponent(row.directory_entity_id);
        const date = row.created_at ? new Date(row.created_at).toLocaleString("ar-EG-u-nu-latn") : "—";
        return '<article class="admin-ad" data-company-entity-update-id="' + esc(row.id) + '">' +
          '<div><span class="admin-chip">تعديل ملف جهة · قيد المراجعة</span><h2>' + esc(row.company_name || "جهة غير محددة") + '</h2>' +
          '<p><strong>نوع الملف:</strong> ' + esc(row.service_category || row.entity_type || "غير مصنف") + '</p>' +
          '<p><strong>معرّف الحساب:</strong> ' + esc(row.requester_user_id) + ' · <strong>تاريخ الطلب:</strong> ' + esc(date) + '</p>' +
          '<p><a href="' + esc(profileUrl) + '" target="_blank" rel="noopener noreferrer">فتح الملف العام</a></p><div class="company-review-details">' + details + '</div>' +
          (row.admin_notes ? '<p><strong>ملاحظات الإدارة السابقة:</strong> ' + esc(row.admin_notes) + '</p>' : '') +
          '</div><div class="admin-actions">' +
          '<button type="button" class="btn btn-gold" data-entity-profile-update-action="approve">اعتماد التعديلات</button>' +
          '<button type="button" class="btn btn-outline-dark" data-entity-profile-update-action="request_changes">طلب استكمال</button>' +
          '<button type="button" class="btn btn-outline-dark" data-entity-profile-update-action="reject">رفض التعديلات</button>' +
          '</div></article>';
      }).join("");
    } catch (error) {
      companyEntityUpdatesList.innerHTML = '<p class="admin-empty">' + esc(error.message || "تعذر تحميل تعديلات ملفات الجهات.") + '</p>';
      const countEl = document.getElementById("statPendingCompanyEntityUpdates");
      if (countEl) countEl.textContent = "—";
      throw error;
    }
  }

  async function loadPendingMarketplaceListings() {
    if (!marketplaceList) return;
    marketplaceList.innerHTML = '<p class="admin-empty">جارٍ تحميل طلبات سوق الخدمات...</p>';
    const rows = await request("/rest/v1/marketplace_listings?select=id,category,listing_type,title,description,city,area,price,price_period,contact_phone,whatsapp,image_urls,details,created_at&status=eq.pending&order=created_at.asc");
    if (!Array.isArray(rows) || !rows.length) {
      marketplaceList.innerHTML = '<p class="admin-empty">لا توجد طلبات جديدة في سوق الخدمات.</p>';
      return;
    }
    marketplaceList.innerHTML = rows.map(row => '<article class="admin-ad" data-marketplace-id="' + esc(row.id) + '"><div><span class="admin-chip">' + esc(row.category) + ' · ' + esc(row.listing_type) + '</span><h2>' + esc(row.title) + '</h2><p>' + esc(row.description) + '</p><p><strong>الموقع:</strong> ' + esc(row.city) + (row.area ? ' — ' + esc(row.area) : '') + '</p><p><strong>السعر:</strong> ' + (row.price === null ? 'عند التواصل' : esc(row.price) + ' جنيه ' + esc(row.price_period || '')) + '</p><p><strong>الهاتف:</strong> ' + esc(row.contact_phone) + (row.whatsapp ? ' · واتساب: ' + esc(row.whatsapp) : '') + '</p>' + (row.details && typeof row.details === 'object' ? '<p><strong>تفاصيل القسم:</strong> ' + Object.entries(row.details).filter(([,v])=>String(v||'').trim()).map(([k,v])=>esc(k.replace(/_/g,' '))+': '+esc(v)).join(' · ') + '</p>' : '') + (Array.isArray(row.image_urls) ? row.image_urls.map((u,i)=>linkHtml(u,'صورة '+(i+1))).join(' · ') : '') + '</div><div class="admin-actions"><button type="button" class="btn btn-gold" data-marketplace-action="approve">اعتماد ونشر</button><button type="button" class="btn btn-outline-dark" data-marketplace-action="reject">رفض الطلب</button></div></article>').join("");
  }


  async function loadPendingCompanyAds() {
    if (!companyAdsList) return;
    companyAdsList.innerHTML = '<p class="admin-empty">جارٍ تحميل إعلانات الشركات...</p>';
    try {
      const rows = await request("/rest/v1/company_property_ads?select=id,business_name,plan_code,status,starts_at,ends_at,created_at&status=eq.pending&order=created_at.asc");
      const countEl = document.getElementById("statPendingCompanyAds");
      if (countEl) countEl.textContent = String(Array.isArray(rows) ? rows.length : 0);
      if (!Array.isArray(rows) || !rows.length) {
        companyAdsList.innerHTML = '<p class="admin-empty">لا توجد طلبات إعلانات شركات معلّقة.</p>';
        return;
      }
      companyAdsList.innerHTML = rows.map(row =>
        '<article class="admin-ad" data-company-ad-id="' + esc(row.id) + '"><div><span class="admin-chip">' + esc(row.plan_code) + '</span><h2>' + esc(row.business_name) + '</h2><p>تاريخ الطلب: ' + esc(new Date(row.created_at).toLocaleString("ar-EG-u-nu-latn")) + '</p></div><div class="admin-actions"><button type="button" class="btn btn-gold" data-company-ad-action="activate">تفعيل 30 يومًا</button><button type="button" class="btn btn-outline-dark" data-company-ad-action="reject">رفض الطلب</button></div></article>'
      ).join("");
    } catch (error) {
      const countEl = document.getElementById("statPendingCompanyAds");
      if (countEl) countEl.textContent = "—";
      companyAdsList.innerHTML = '<p class="admin-empty">' + esc(error.message || "تعذر تحميل إعلانات الشركات.") + '</p>';
      throw error;
    }
  }

  async function loadPendingAdSlots() {
    if (!adSlotsList) return;
    adSlotsList.innerHTML = '<p class="admin-empty">جارٍ تحميل المساحات الإعلانية...</p>';
    try {
      const rows = await request("/rest/v1/partner_ad_slots?select=id,slot_key,category,title,description,is_free_trial,status,display_order&order=display_order.asc");
      if (!Array.isArray(rows) || !rows.length) {
        adSlotsList.innerHTML = '<p class="admin-empty">لا توجد مساحات إعلانية مسجلة.</p>';
        return;
      }
      adSlotsList.innerHTML = rows.map(row =>
        '<article class="admin-ad" data-ad-slot-id="' + esc(row.id) + '"><div><span class="admin-chip">' + esc(row.category) + '</span><h2>' + esc(row.title) + '</h2><p>' + esc(row.description || "") + '</p><p>المعرّف: ' + esc(row.slot_key) + ' · الحالة: ' + (row.status === "active" ? "مفعّلة" : "متوقفة") + (row.is_free_trial ? " · تجربة مجانية" : "") + '</p></div><div class="admin-actions"><button type="button" class="btn btn-outline-dark" data-slot-action="' + (row.status === "active" ? "disable" : "enable") + '">' + (row.status === "active" ? "إيقاف المساحة" : "تفعيل المساحة") + '</button></div></article>'
      ).join("");
    } catch (error) {
      adSlotsList.innerHTML = '<p class="admin-empty">' + esc(error.message || "تعذر تحميل المساحات الإعلانية.") + '</p>';
      throw error;
    }
  }

  async function loadAdminUsers() {
    if (!usersList) return;
    usersList.innerHTML = '<p class="admin-empty">جارٍ تحميل حسابات المستخدمين...</p>';
    try {
      await ensureFreshSession();
      const response = await fetch(base + "/functions/v1/asyut-admin", {
        method: "POST",
        headers: { apikey: key, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list_users", page: 1, perPage: 100 })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر تحميل حسابات المستخدمين.");
      const rows = Array.isArray(data.users) ? data.users : [];
      if (!rows.length) {
        usersList.innerHTML = '<p class="admin-empty">لا توجد حسابات مسجلة في قاعدة البيانات.</p>';
        return;
      }
      usersList.innerHTML = '<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr><th style="text-align:right;padding:10px">البريد الإلكتروني</th><th style="text-align:right;padding:10px">تاريخ التسجيل</th><th style="text-align:right;padding:10px">آخر دخول</th><th style="text-align:right;padding:10px">تأكيد البريد</th><th style="text-align:right;padding:10px">الحالة</th></tr></thead><tbody>' +
        rows.map(user => '<tr><td style="padding:10px;border-top:1px solid #e5e8ee">' + esc(user.email || "—") + '</td><td style="padding:10px;border-top:1px solid #e5e8ee">' + esc(user.created_at ? new Date(user.created_at).toLocaleString("ar-EG-u-nu-latn") : "—") + '</td><td style="padding:10px;border-top:1px solid #e5e8ee">' + esc(user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString("ar-EG-u-nu-latn") : "لم يسجل دخولًا") + '</td><td style="padding:10px;border-top:1px solid #e5e8ee">' + (user.email_confirmed_at ? "مؤكد" : "غير مؤكد") + '</td><td style="padding:10px;border-top:1px solid #e5e8ee">' + (user.banned_until ? "موقوف مؤقتًا" : "نشط") + '</td></tr>').join("") +
        '</tbody></table></div><p class="admin-empty">يتم عرض أول 100 حساب. لا تتوفر من هذه الشاشة إجراءات حذف أو تغيير كلمات المرور.</p>';
    } catch (error) {
      usersList.innerHTML = '<p class="admin-empty">' + esc(error.message || "تعذر تحميل حسابات المستخدمين.") + '</p>';
      throw error;
    }
  }

  async function loadAdminStats() {
    const panel = document.getElementById("adminStats");
    const set = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(value);
    };
    const results = await Promise.allSettled([
      request("/rest/v1/property_offers?select=id&status=eq.pending&or=(verification_status.eq.pending,verification_status.eq.under_review)"),
      request("/rest/v1/marketplace_listings?select=id&status=eq.pending"),
      request("/rest/v1/rpc/layan_admin_pending_company_profile_count", { method: "POST", body: "{}" }),
      request("/rest/v1/marketplace_listings?select=id&status=eq.approved")
    ]);

    const sessionFailure = results.find(result =>
      result.status === "rejected" &&
      /HTTP 401|انتهت جلسة الإدارة|سجّل الدخول إلى حساب الإدارة/i.test(String(result.reason?.message || result.reason))
    );
    if (sessionFailure || !session?.access_token) {
      throw sessionFailure?.reason || new Error("انتهت جلسة الإدارة. سجّل الدخول مرة أخرى.");
    }

    const count = result => {
      if (result.status !== "fulfilled" || result.value == null) return "—";
      if (Array.isArray(result.value)) return result.value.length;
      const number = Number(result.value);
      return Number.isFinite(number) ? number : "—";
    };

    set("statPendingProperties", count(results[0]));
    set("statPendingMarketplace", count(results[1]));
    set("statPendingCompanies", count(results[2]));
    set("statApprovedMarketplace", count(results[3]));
    if (panel) {
      panel.hidden = false;
      let note = panel.querySelector("[data-admin-stats-note]");
      const failed = results.filter(result => result.status === "rejected").length;
      if (failed) {
        if (!note) {
          note = document.createElement("p");
          note.className = "admin-empty admin-pending";
          note.dataset.adminStatsNote = "";
          panel.appendChild(note);
        }
        note.textContent = "بعض المؤشرات لم تُحمّل. ستظل المؤشرات المتاحة ظاهرة، ويمكنك استخدام «تحديث البيانات» لإعادة المحاولة.";
      } else if (note) {
        note.remove();
      }
    }
    return results.every(result => result.status === "fulfilled");
  }

  function isAdminSessionFailure(error) {
    return /HTTP 401|invalid jwt|jwt expired|انتهت جلسة الإدارة|سجّل الدخول إلى حساب الإدارة/i
      .test(String(error?.message || error || ""));
  }

  async function runAdminSectionSafely(targetId, label, loader) {
    try {
      await loader();
      if (!session?.access_token) {
        throw new Error("انتهت جلسة الإدارة. سجّل الدخول مرة أخرى.");
      }
      return true;
    } catch (error) {
      if (isAdminSessionFailure(error) || !session?.access_token) throw error;

      const target = document.getElementById(targetId);
      if (target) {
        const note = document.createElement("p");
        note.className = "admin-empty admin-pending";
        note.textContent = "تعذر تحميل " + label + ": " + String(error?.message || "حدث خطأ غير متوقع.");

        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "btn btn-outline-dark";
        retry.textContent = "إعادة المحاولة";
        retry.addEventListener("click", async () => {
          retry.disabled = true;
          retry.textContent = "جارٍ إعادة المحاولة...";
          try {
            await runAdminSectionSafely(targetId, label, loader);
          } catch (retryError) {
            showState(false);
            setStatus(retryError.message || "انتهت جلسة الإدارة. سجّل الدخول مرة أخرى.");
          }
        });
        target.replaceChildren(note, retry);
      }

      console.error("ASYUT AQAR admin section failed:", label, error);
      return false;
    }
  }

  async function loadPending() {
    setStatus("جارٍ التحقق من صلاحية الإدارة وتحميل الطلبات...");
    try {
      // Fail closed: password authentication is not proof of administrator authorization.
      // Check the protected server-side allowlist before requesting any review data or signing documents.
      const adminAllowed = await request("/rest/v1/rpc/layan_is_admin", { method: "POST", body: "{}" });
      if (adminAllowed !== true) {
        session = null;

        showState(false);
        list.innerHTML = "";
        if (companyProfilesList) companyProfilesList.innerHTML = "";
        if (companyClaimsList) companyClaimsList.innerHTML = "";
        if (companyEntityUpdatesList) companyEntityUpdatesList.innerHTML = "";
        if (marketplaceList) marketplaceList.innerHTML = "";
        if (propertyDocsList) propertyDocsList.innerHTML = "";
        setStatus("هذا الحساب غير مخوّل بدخول لوحة إدارة أسيوط عقار. يمكنك متابعة ملف شركتك من صفحة دليل الشركات.");
        return false;
      }

      showState(true);
      // Admin authentication is complete. Initialize the console before loading its independent sections.
      window.AsyutAdmin = { request, setStatus, esc, reload: () => document.getElementById("reloadPending")?.click() };
      window.dispatchEvent(new CustomEvent("asyut:admin-ready"));

      const sections = [
        {
          target: "pendingAds",
          label: "طلبات الإعلانات الممولة",
          load: async () => {
            const rows = await request("/rest/v1/supplier_ads?select=id,business_name,category,title,description,image_url,target_url,contact_phone,plan_code,requested_days,created_at&status=eq.pending&order=created_at.asc");
            const supplierCountEl = document.getElementById("statPendingSupplierAds");
            if (supplierCountEl) supplierCountEl.textContent = String(Array.isArray(rows) ? rows.length : 0);
            render(rows);
          }
        },
        { target: "pendingCompanyProfiles", label: "ملفات الشركات", load: loadPendingCompanyProfiles },
        { target: "pendingCompanyClaims", label: "طلبات استلام ملفات الجهات", load: loadPendingCompanyClaims },
        { target: "pendingCompanyEntityUpdates", label: "تعديلات ملفات الجهات", load: loadPendingCompanyEntityUpdates },
        { target: "pendingMarketplaceListings", label: "إعلانات سوق الخدمات", load: loadPendingMarketplaceListings },
        { target: "pendingPropertyOffers", label: "إعلانات العقارات", load: loadPendingPropertyOffers },
        { target: "pendingPropertyDocuments", label: "مستندات العقارات", load: loadPendingPropertyDocuments },
        { target: "trustBadgeOffers", label: "شارات توثيق المعلنين", load: loadTrustBadgeOffers },
        { target: "pendingCompanyAds", label: "إعلانات الشركات", load: loadPendingCompanyAds },
        { target: "pendingAdSlots", label: "مساحات الإعلانات", load: loadPendingAdSlots },
        { target: "adminUsers", label: "قائمة الحسابات الأساسية", load: loadAdminUsers }
      ];

      const [sectionResults, statsLoaded] = await Promise.all([
        Promise.all(sections.map(section =>
          runAdminSectionSafely(section.target, section.label, section.load)
        )),
        loadAdminStats()
      ]);

      if (!session?.access_token) {
        throw new Error("انتهت جلسة الإدارة. سجّل الدخول مرة أخرى.");
      }

      const failedSections = sectionResults.filter(loaded => !loaded).length;
      const failedStats = statsLoaded ? 0 : 1;
      const totalFailures = failedSections + failedStats;
      setStatus(totalFailures
        ? "تم التحقق من صلاحية الإدارة وفتح اللوحة. تعذر تحميل " + totalFailures + " من أقسام البيانات؛ استخدم «إعادة المحاولة» داخل القسم أو «تحديث البيانات»."
        : "تم التحقق من صلاحية الإدارة وتحميل أقسام لوحة الإدارة.");
      return true;
    } catch (error) {
      showState(false);
      list.innerHTML = "";
      if (companyProfilesList) companyProfilesList.innerHTML = "";
      if (companyClaimsList) companyClaimsList.innerHTML = "";
      if (companyEntityUpdatesList) companyEntityUpdatesList.innerHTML = "";
      if (propertyDocsList) propertyDocsList.innerHTML = "";
      setStatus(/غير مصرح|permission|row-level|policy|401|403|غير مخوّل/i.test(error.message)
        ? "هذا الحساب غير مخوّل للإدارة. يمكنك متابعة ملف شركتك من صفحة دليل الشركات."
        : error.message);
      return false;
    }
  }
  async function sendAdminOtp() {
    const cleanEmail = String(email?.value || "").trim();
    if (!cleanEmail) throw new Error("اكتب البريد الإلكتروني لحساب الإدارة.");
    if (!auth?.requestEmailOtp) throw new Error("خدمة كود التحقق بالبريد غير جاهزة.");
    await auth.requestEmailOtp(cleanEmail, { shouldCreateUser: false });
    setAdminOtpStep(true);
    setStatus("لو البريد مسجل ومصرح له بالإدارة، سيصلك كود من 6 أرقام. أدخله لإكمال الدخول.");
    otpCode?.focus();
  }

  async function verifyAdminOtp() {
    const cleanEmail = String(email?.value || "").trim();
    const cleanCode = String(otpCode?.value || "").trim();
    if (!cleanCode) throw new Error("اكتب كود التحقق المكوّن من 6 أرقام.");
    if (!auth?.verifyEmailOtp) throw new Error("خدمة التحقق من الكود غير جاهزة.");
    await auth.verifyEmailOtp(cleanEmail, cleanCode);
    session = auth.getSession?.() || null;
    if (!session?.access_token || !session?.user?.id) {
      throw new Error("تم التحقق من الكود، لكن لم يتم إنشاء جلسة دخول صالحة.");
    }
    setStatus("تم التحقق من الكود. جارٍ فحص صلاحية حساب الإدارة...");
    await loadPending();
  }

  login.addEventListener("submit", async event => {
    event.preventDefault();
    if (loginSubmit) loginSubmit.disabled = true;
    setStatus(otpRequested ? "جارٍ التحقق من كود الدخول..." : "جارٍ إرسال كود الدخول...");
    try {
      if (otpRequested) await verifyAdminOtp();
      else await sendAdminOtp();
    } catch (error) {
      setStatus("تعذر تسجيل الدخول: " + (error.message || "حدث خطأ غير متوقع."));
    } finally {
      if (loginSubmit) loginSubmit.disabled = false;
    }
  });

  resendOtp?.addEventListener("click", async () => {
    resendOtp.disabled = true;
    try {
      const cleanEmail = String(email?.value || "").trim();
      await auth.requestEmailOtp(cleanEmail, { shouldCreateUser: false });
      if (otpCode) otpCode.value = "";
      setStatus("تم إرسال كود جديد إلى البريد. استخدم أحدث كود وصلك.");
      otpCode?.focus();
    } catch (error) {
      setStatus("تعذر إعادة إرسال الكود: " + (error.message || "حدث خطأ غير متوقع."));
    } finally {
      resendOtp.disabled = false;
    }
  });

  changeEmail?.addEventListener("click", () => {
    setAdminOtpStep(false);
    setStatus("اكتب البريد الإلكتروني الصحيح ثم اطلب كود دخول جديد.");
    email?.focus();
  });

  companyProfilesList?.addEventListener("click", async event => {
    const button = event.target.closest("button[data-company-action]");
    const card = event.target.closest("[data-company-profile-id]");
    if (!button || !card) return;
    const action = button.dataset.companyAction;
    const id = card.dataset.companyProfileId;
    if (action === "review") {
      const details = card.querySelector("[data-company-details]");
      const expanded = button.getAttribute("aria-expanded") === "true";
      details.hidden = expanded;
      button.setAttribute("aria-expanded", String(!expanded));
      button.textContent = expanded ? "مراجعة البيانات" : "إخفاء البيانات";
      return;
    }
    let notes = null;
    let verificationMethod = null;
    let verificationNote = null;
    const isNewProfile = card.dataset.companyKind !== "update";
    if (action === "reject") {
      notes = window.prompt("اكتب سبب رفض ملف الشركة:");
      if (notes === null) return;
      if (notes.trim().length < 3) { setStatus("اكتب سببًا واضحًا للرفض."); return; }
    } else if (action === "request_changes") {
      notes = window.prompt("اكتب البيانات أو التعديلات المطلوبة من الشركة:");
      if (notes === null) return;
      if (notes.trim().length < 3) { setStatus("اكتب تفاصيل واضحة لاستكمال البيانات."); return; }
    } else {
      if (isNewProfile) {
        verificationMethod = card.querySelector("[data-company-verification-method]")?.value || "";
        verificationNote = card.querySelector("[data-company-verification-note]")?.value.trim() || "";
        if (!verificationMethod) { setStatus("اختر وسيلة التحقق من ممثل الشركة قبل الاعتماد."); return; }
        if (verificationNote.length < 6) { setStatus("اكتب ملخصًا واضحًا للتحقق (6 أحرف على الأقل)."); return; }
      }
      if (!window.confirm(card.dataset.companyKind === "update" ? "اعتماد التغييرات وتحديث النسخة العامة لملف الشركة؟" : "هل تحققت من ممثل الشركة وصفته وتفويضه؟ سيتم اعتماد الملف بعد تسجيل وسيلة التحقق.")) return;
    }
    button.disabled = true;
    try {
      await request("/rest/v1/rpc/layan_review_company_profile", {
        method: "POST",
        body: JSON.stringify({
          p_id: id, p_action: action, p_notes: notes,
          p_verification_method: verificationMethod,
          p_verification_note: verificationNote
        })
      });
      const emailMessage = action === "approve" ? await tryEmailAnnouncement("company_profile", id) : "";
      setStatus((action === "approve" ? (isNewProfile ? "تم التحقق من ممثل الشركة واعتماد ملفها ونشره." : "تم اعتماد تحديث ملف الشركة.") : action === "request_changes" ? "تم إرسال طلب استكمال البيانات إلى الشركة." : "تم رفض طلب ملف الشركة.") + emailMessage);
      await loadPending();
    } catch (error) { setStatus(error.message || "تعذر تحديث حالة ملف الشركة."); }
    finally { button.disabled = false; }
  });
  companyClaimsList?.addEventListener("click", async event => {
    const button = event.target.closest("button[data-company-claim-action]");
    const card = event.target.closest("[data-company-claim-id]");
    if (!button || !card) return;
    const action = button.dataset.companyClaimAction;
    let note = null;
    let verificationMethod = null;
    let verificationNote = null;
    if (action === "approve") {
      verificationMethod = card.querySelector("[data-verification-method]")?.value || "";
      verificationNote = card.querySelector("[data-verification-note]")?.value.trim() || "";
      if (!verificationMethod) { setStatus("اختر وسيلة التحقق التي راجعتها قبل اعتماد الممثل."); return; }
      if (verificationNote.length < 6) { setStatus("اكتب ملخصًا واضحًا لعملية التحقق (6 أحرف على الأقل)."); return; }
      if (!window.confirm("هل أكملت التحقق من هوية الممثل وصفته وتفويضه عبر الوسيلة المحددة؟ سيتم ربط حسابه بالملف بعد التأكيد.")) return;
    } else {
      note = window.prompt(action === "request_info" ? "اكتب البيانات أو الإثباتات المطلوبة من ممثل الجهة:" : "اكتب سبب رفض طلب استلام الملف:");
      if (note === null) return;
      if (note.trim().length < 3) { setStatus("اكتب ملاحظة واضحة من 3 أحرف على الأقل."); return; }
    }
    button.disabled = true;
    try {
      const result = await request("/rest/v1/rpc/company_claim_admin_review", {
        method: "POST",
        body: JSON.stringify({
          p_id: card.dataset.companyClaimId,
          p_action: action,
          p_note: note,
          p_verification_method: verificationMethod,
          p_verification_note: verificationNote
        })
      });
      setStatus(action === "approve"
        ? "تم التحقق من الممثل وربط حسابه بالملف. يمكنه تحديث البيانات التشغيلية مباشرة، وتظل بيانات الهوية والتواصل الأساسية خاضعة لمراجعة الإدارة."
        : action === "request_info"
          ? "تم تسجيل ملاحظة استكمال البيانات. تواصل مع الممثل عبر الهاتف أو واتساب."
          : "تم رفض طلب استلام الملف وتسجيل السبب.");
      await loadPendingCompanyClaims();
    } catch (error) {
      setStatus(error.message || "تعذر تنفيذ طلب استلام الملف.");
    } finally {
      button.disabled = false;
    }
  });

  companyEntityUpdatesList?.addEventListener("click", async event => {
    const button = event.target.closest("button[data-entity-profile-update-action]");
    const card = event.target.closest("[data-company-entity-update-id]");
    if (!button || !card) return;
    const action = button.dataset.entityProfileUpdateAction;
    let note = null;
    if (action === "approve") {
      if (!window.confirm("اعتماد كل تعديلات الملف وإظهار البيانات الجديدة للزوار؟ النسخة الحالية ستُستبدل بعد المراجعة. هل تؤكد؟")) return;
    } else {
      note = window.prompt(action === "request_changes" ? "اكتب البيانات المطلوبة لاستكمال التعديل:" : "اكتب سبب رفض تعديل الملف:");
      if (note === null) return;
      if (note.trim().length < 3) { setStatus("اكتب ملاحظة واضحة لا تقل عن 3 أحرف."); return; }
    }
    button.disabled = true;
    try {
      await request("/rest/v1/rpc/company_entity_profile_update_admin_review", {
        method: "POST",
        body: JSON.stringify({ p_id: card.dataset.companyEntityUpdateId, p_action: action, p_note: note })
      });
      const emailStatus = action === "approve"
        ? await tryEmailAnnouncement("directory_entity_update", card.dataset.companyEntityUpdateId)
        : "";
      setStatus((action === "approve" ? "تم اعتماد تعديلات الملف وتسجيلها في سجل المراجعة."
        : action === "request_changes" ? "تم طلب استكمال تعديلات الملف."
        : "تم رفض تعديلات الملف وتسجيل السبب.") + emailStatus);
      await loadPendingCompanyEntityUpdates();
    } catch (error) {
      setStatus(error.message || "تعذر تنفيذ مراجعة تعديل الملف.");
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("pendingPropertyOffers")?.addEventListener("click", async event => {
    const button = event.target.closest("button[data-property-action]");
    const card = event.target.closest("[data-property-offer-id]");
    if (!button || !card) return;
    const action = button.dataset.propertyAction;
    let notes = null;
    if (action === "reject") {
      notes = window.prompt("اكتب سبب رفض الإعلان (3 أحرف على الأقل):");
      if (notes === null) return;
      if (notes.trim().length < 3) { setStatus("اكتب سببًا واضحًا للرفض."); return; }
    } else if (!window.confirm("اعتماد الإعلان ونشره للزوار؟")) return;
    button.disabled = true;
    try {
      if (card.dataset.ownerVideoStaged === "1") {
        await ownerVideoAction({ action: "admin-review-owner-video", kind: "new", id: Number(card.dataset.propertyOfferId), decision: action, note: notes });
      } else {
        await request("/rest/v1/rpc/layan_admin_review_property_offer", {
          method: "POST",
          body: JSON.stringify({ p_id: Number(card.dataset.propertyOfferId), p_action: action, p_notes: notes })
        });
      }
      let pushStatus = "";
      if (action === "approve") {
        try {
          session = await auth.requireAuthenticated();
          const pushResponse = await fetch(base + "/functions/v1/asyut-push", {
            method: "POST",
            headers: { apikey: key, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
            body: JSON.stringify({ action: "send_offer_push", offer_id: Number(card.dataset.propertyOfferId) })
          });
          const pushData = await pushResponse.json().catch(() => ({}));
          if (pushResponse.ok) {
            pushStatus = pushData.sent > 0 ? " تم إرسال تنبيه إلى " + pushData.sent + " جهاز." : " تم حفظ التنبيهات للمشتركين؛ لا توجد أجهزة هاتف مفعّلة حاليًا.";
          } else {
            console.warn("Push notification dispatch failed:", pushData.error || pushResponse.status);
            pushStatus = " تعذر إرسال إشعارات الهاتف، لكن تم نشر الإعلان بنجاح.";
          }
        } catch (pushError) {
          console.warn("Push notification dispatch error:", pushError);
          pushStatus = " تعذر إرسال إشعارات الهاتف، لكن تم نشر الإعلان بنجاح.";
        }
      }
      const emailStatus = action === "approve" ? await tryEmailAnnouncement("property_offer", Number(card.dataset.propertyOfferId)) : "";
      setStatus(action === "approve" ? "تم اعتماد الإعلان ونشره." + pushStatus + emailStatus : "تم رفض الإعلان وتسجيل السبب.");
      await loadPending();
    } catch (error) {
      setStatus(error.message || "تعذر تنفيذ مراجعة الإعلان.");
    } finally { button.disabled = false; }
  });
  marketplaceList?.addEventListener("click", async event => {
    const button = event.target.closest("button[data-marketplace-action]");
    const card = event.target.closest("[data-marketplace-id]");
    if (!button || !card) return;
    const action = button.dataset.marketplaceAction;
    let notes = null;
    if (action === "reject") { notes = window.prompt("اكتب سبب رفض الإعلان:"); if (notes === null) return; if (notes.trim().length < 3) { setStatus("اكتب سببًا واضحًا للرفض."); return; } }
    else if (!window.confirm("اعتماد هذا الإعلان ونشره للزوار؟")) return;
    button.disabled = true;
    try {
      await requestOneRow("/rest/v1/marketplace_listings?id=eq." + encodeURIComponent(card.dataset.marketplaceId) + "&status=eq.pending", {method:"PATCH",body:JSON.stringify({status:action==="approve"?"approved":"rejected",admin_notes:action==="approve"?null:notes,reviewed_at:new Date().toISOString(),reviewed_by:session.user.id})});
      const emailStatus = action === "approve" ? await tryEmailAnnouncement("marketplace_listing", card.dataset.marketplaceId) : "";
      setStatus((action==="approve"?"تم اعتماد إعلان سوق الخدمات ونشره.":"تم رفض إعلان سوق الخدمات.") + emailStatus);
      await loadPending();
    } catch (error) { setStatus(error.message || "تعذر تحديث حالة الإعلان."); }
    finally { button.disabled = false; }
  });

  companyAdsList?.addEventListener("click", async event => {
    const button = event.target.closest("button[data-company-ad-action]");
    const card = event.target.closest("[data-company-ad-id]");
    if (!button || !card) return;
    const action = button.dataset.companyAdAction;
    if (!window.confirm(action === "activate" ? "تفعيل إعلان هذه الشركة لمدة 30 يومًا؟" : "تأكيد رفض طلب إعلان الشركة؟")) return;
    button.disabled = true;
    try {
      const now = new Date();
      const patch = action === "activate"
        ? { status: "active", starts_at: now.toISOString(), ends_at: new Date(now.getTime() + 30 * 86400000).toISOString(), updated_at: now.toISOString() }
        : { status: "rejected", updated_at: now.toISOString() };
      await requestOneRow("/rest/v1/company_property_ads?id=eq." + encodeURIComponent(card.dataset.companyAdId) + "&status=eq.pending", {
        method: "PATCH", body: JSON.stringify(patch)
      });
      const emailStatus = action === "activate" ? await tryEmailAnnouncement("company_ad", card.dataset.companyAdId) : "";
      setStatus((action === "activate" ? "تم تفعيل إعلان الشركة لمدة 30 يومًا." : "تم رفض طلب إعلان الشركة.") + emailStatus);
      await loadPending();
    } catch (error) { setStatus(error.message || "تعذر تحديث إعلان الشركة."); }
    finally { button.disabled = false; }
  });

  adSlotsList?.addEventListener("click", async event => {
    const button = event.target.closest("button[data-slot-action]");
    const card = event.target.closest("[data-ad-slot-id]");
    if (!button || !card) return;
    const action = button.dataset.slotAction;
    if (!window.confirm(action === "enable" ? "تفعيل هذه المساحة الإعلانية؟" : "إيقاف هذه المساحة الإعلانية؟")) return;
    button.disabled = true;
    try {
      await requestOneRow("/rest/v1/partner_ad_slots?id=eq." + encodeURIComponent(card.dataset.adSlotId), {
        method: "PATCH",
        body: JSON.stringify({ status: action === "enable" ? "active" : "paused" })
      });
      setStatus(action === "enable" ? "تم تفعيل المساحة الإعلانية." : "تم إيقاف المساحة الإعلانية.");
      await loadPendingAdSlots();
    } catch (error) { setStatus(error.message || "تعذر تحديث المساحة الإعلانية."); }
    finally { button.disabled = false; }
  });

  list.addEventListener("click", async event => {
    const button = event.target.closest("button[data-action]");
    const card = event.target.closest("[data-ad-id]");
    if (!button || !card) return;
    const id = card.dataset.adId;
    button.disabled = true;
    try {
      if (button.dataset.action === "activate") {
        const days = Number(card.querySelector("[data-agreed-days]")?.value);
        const priceInput = card.querySelector("[data-agreed-price]");
        const price = Number(priceInput?.value);
        if (!Number.isInteger(days) || days < 1 || days > 365 || !Number.isFinite(price) || price < 0 || priceInput?.value === "") {
          throw new Error("اكتب المدة المتفق عليها من 1 إلى 365 يومًا والسعر النهائي بعد التواصل مع الشركة عبر واتساب.");
        }
        if (!window.confirm("تأكيد تفعيل الإعلان لمدة " + days + " يومًا بالسعر المتفق عليه " + price + " جنيه؟")) return;
        await request("/rest/v1/rpc/layan_activate_supplier_ad", {method:"POST",body:JSON.stringify({p_ad_id:id,p_days:days,p_price:price})});
        const emailStatus = await tryEmailAnnouncement("supplier_ad", id);
        setStatus("تم تفعيل الإعلان بعد تسجيل السعر والمدة المتفق عليهما." + emailStatus);
      } else {
        const reason = window.prompt("اكتب سبب رفض الطلب (3 أحرف على الأقل):");
        if (reason === null) return;
        await request("/rest/v1/rpc/layan_reject_supplier_ad", {method:"POST",body:JSON.stringify({p_ad_id:id,p_reason:reason})});
        setStatus("تم رفض الطلب.");
      }
      await loadPending();
    } catch (error) {
      setStatus(error.message || "تعذر تنفيذ الإجراء.");
    } finally { button.disabled = false; }
  });
  document.getElementById("reloadPending").addEventListener("click", loadPending);
  document.getElementById("adminLogout").addEventListener("click", async () => {
    try { if (auth?.signOut) await auth.signOut(); } catch (error) { setStatus(error.message || "تعذر تسجيل الخروج."); return; }
    session = null;
    showState(false);
    setStatus("تم تسجيل الخروج.");
  });
  // Never reveal the administration panel from a locally cached token alone.
  showState(false);
  async function verifyAndLoadAdmin() {
    if (!session?.access_token || !session?.user?.id) return;
    try {
      if (!auth?.requireAuthenticated) throw new Error("خدمة التحقق من الحساب غير جاهزة.");
      session = await auth.requireAuthenticated();
      if (!session?.user?.id) throw new Error("جلسة الدخول غير صالحة.");
      const adminAllowed = await request("/rest/v1/rpc/layan_is_admin", {method:"POST", body:"{}"});
      if (adminAllowed !== true) throw new Error("الحساب غير مصرح له بدخول لوحة الإدارة.");
      await loadPending();
    } catch (error) {
      session = null;

      showState(false);
      setStatus("يلزم تسجيل الدخول والتحقق من صلاحية الإدارة مرة أخرى.");
    }
  }
  if (session?.access_token) verifyAndLoadAdmin();
});