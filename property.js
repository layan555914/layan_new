document.addEventListener("DOMContentLoaded", async () => {
  "use strict";

  // Strip campaign tags from outbound share links only; keep inbound analytics intact.
  const cleanShareUrl = value => {
    const url = new URL(String(value), window.location.href);
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^utm_/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  };

  const root = document.getElementById("propertyDetailsRoot");
  const config = window.LAYAN_CONFIG || {};
  const base = String(config.SUPABASE_URL || "").replace(/\/$/, "");
  const key = config.SUPABASE_PUBLISHABLE_KEY || "";
  const params = new URLSearchParams(window.location.search);
  const id = String(params.get("id") || window.ASYUT_PROPERTY_ID || "").trim();
  const fields = [
    "id","title","governorate","listing_purpose","area_details","bedrooms_details","price_details","video_url","land_ownership_authority",
    "land_permit_details","land_utilities","land_zoning","city","area","area_m2",
    "building_floors","building_units_count","building_available_units_count",
    "bedrooms","bathrooms","monthly_installment","property_type","rental_period","rental_furnishing",
    "rental_security_deposit","rental_minimum_months","description",
    "total_price","price_on_request","down_payment","paid_amount","remaining_amount","remaining_installments","assignment_fee",
    "assignment_fee_percentage","discount_amount","discount_percent","developer_name",
    "project_name","image_urls","is_featured","featured_until","contact_phone",
    "latitude","longitude","created_at","updated_at"
  ].join(",");

  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[char]));
  const safeURL = value => {
    try {
      const url = new URL(String(value || ""), window.location.href);
      if (!["https:","http:"].includes(url.protocol)) return "";
      if (url.origin === window.location.origin) return url.href;
      return url.href;
    } catch (_) { return ""; }
  };
  const money = value => {
    if (value === null || value === undefined || value === "") return "غير محدد";
    const amount = Number(value);
    if (!Number.isFinite(amount)) return "غير محدد";
    return new Intl.NumberFormat("ar-EG-u-nu-latn", {maximumFractionDigits:0}).format(amount) + " جنيه";
  };
  const valueOrUnknown = value => value === null || value === undefined || value === "" ? "غير محدد" : String(value);
  const offerCode = offer => "ASY-" + String(offer.id || "").replace(/-/g,"").slice(0,8).toUpperCase();
  const digits = value => String(value || "").replace(/\D/g,"");
  const phoneForWhatsApp = value => {
    let number = digits(value);
    if (number.startsWith("00")) number = number.slice(2);
    if (number.startsWith("0")) number = "20" + number.slice(1);
    else if (number.length === 10 && number.startsWith("1")) number = "20" + number;
    return number;
  };
  const withoutRepeatedUnit = (value, unitPattern) => String(value ?? "").replace(new RegExp("^\\s*(?:" + unitPattern + ")\\s*[,،—–-]?\\s*", "i"), "").trim();
  const makeFact = (label, value) => value === null || value === undefined || value === ""
    ? "" : '<div class="property-fact"><span>' + escapeHTML(label) + '</span><strong>' + escapeHTML(value) + '</strong></div>';

  function showState(title, message, retry = false) {
    root.innerHTML = '<section class="property-state"><h1>' + escapeHTML(title) + '</h1><p>' + escapeHTML(message) + '</p>' +
      (retry ? '<button class="property-action property-action-gold" id="retryPropertyLoad" type="button">إعادة المحاولة</button>' : '') +
      '</section>';
    root.querySelector("#retryPropertyLoad")?.addEventListener("click", loadProperty);
  }

  const formatDate = value => {
    const date = new Date(value || "");
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });
  };
  const listingDates = row => {
    const posted = formatDate(row.created_at);
    const updated = formatDate(row.updated_at);
    if (!posted && !updated) return "";
    return '<p class="property-dates">' +
      (posted ? '<span>نُشر في <time datetime="' + escapeHTML(row.created_at) + '">' + escapeHTML(posted) + '</time></span>' : "") +
      (updated && updated !== posted ? '<span>آخر تحديث <time datetime="' + escapeHTML(row.updated_at) + '">' + escapeHTML(updated) + '</time></span>' : "") +
      '</p>';
  };

  function renderProperty(row) {
    const title = String(row.title || "إعلان عقاري على أسيوط عقار");
    const rawPurpose = String(row.listing_purpose || "").trim();
    const purpose = ["بيع", "إيجار", "تنازل", "استبدال"].includes(rawPurpose) ? rawPurpose : "غير محدد";
    const isAssignment = purpose === "تنازل";
    const isExchange = purpose === "استبدال";
    const isRent = purpose === "إيجار";
    const rentPeriod = ["يومي", "شهري", "سنوي"].includes(row.rental_period) ? row.rental_period : "شهري";
    const displayedPriceLabel = isRent ? "الإيجار " + rentPeriod + " المعلن" : isAssignment ? "القيمة المعلنة للتنازل" : isExchange ? "فرق السعر المطلوب للاستبدال" : purpose === "بيع" ? "سعر البيع المعلن" : "السعر المعلن";
    const imagesRaw = Array.isArray(row.image_urls) ? row.image_urls : [];
    const images = imagesRaw.map(safeURL).filter(Boolean).slice(0, 20);
    const isProjectListing = Boolean(String(row.project_name || "").trim());
    const normalizedContactPhone = String(row.contact_phone || "").replace(/\D/g, "").replace(/^20(?=10)/, "0");
    const isGardenListing = normalizedContactPhone === "01005550164";
    const isPlatformContactListing = isProjectListing || isGardenListing;
    const platformPhones = ["01024334156","01007044265"];
    const contactPhones = isPlatformContactListing
      ? platformPhones
      : [String(row.contact_phone || "").trim()].filter(Boolean);
    const phone = contactPhones[0] || "";
    const tel = phone.replace(/[^0-9+]/g, "");
    const whatsapp = isPlatformContactListing ? "" : phoneForWhatsApp(phone);
    // Each listing has its own static page (ads/<id>.html) so shared links show the listing photo and price.
    const shareURL = new URL("./ads/" + encodeURIComponent(String(row.id)) + ".html", document.baseURI);
    const shareHref = cleanShareUrl(shareURL.href);
    const shareText = "إعلان على أسيوط عقار: " + title + " — كود " + offerCode(row);
    const isFeatured = row.is_featured === true && (!row.featured_until || new Date(row.featured_until) > new Date());
    const locationText = [row.city, row.area].filter(Boolean).join(" · ") || "أسيوط";
    const mapURL = row.latitude !== null && row.latitude !== undefined && row.longitude !== null && row.longitude !== undefined
      ? "https://www.google.com/maps?q=" + encodeURIComponent(Number(row.latitude) + "," + Number(row.longitude)) : "";

    document.title = title + " | أسيوط عقار";
    const description = String(row.description || ("تفاصيل " + (row.property_type || "العقار") + " في " + locationText + " على منصة أسيوط عقار.")).slice(0, 155);
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", title + " | أسيوط عقار");
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:url"]')?.setAttribute("content", shareHref);
    if (images[0]) document.querySelector('meta[property="og:image"]')?.setAttribute("content", images[0]);
    let schema = document.getElementById("propertyStructuredData");
    if (!schema) {
      schema = document.createElement("script");
      schema.id = "propertyStructuredData";
      schema.type = "application/ld+json";
      document.head.appendChild(schema);
    }
    schema.textContent = JSON.stringify({
      "@context":"https://schema.org",
      "@type":"RealEstateListing",
      "name":title,
      "description":description,
      "url":shareHref,
      "datePosted":row.created_at || undefined,
      "dateModified":row.updated_at || undefined,
      "image":images.length ? images : undefined,
      "address":{"@type":"PostalAddress","addressLocality":row.city || "أسيوط","addressRegion":row.governorate || "أسيوط","addressCountry":"EG"},
      "offers":row.price_on_request !== true && Number.isFinite(Number(row.total_price)) && Number(row.total_price) > 0 ? {"@type":"Offer","price":Number(row.total_price),"priceCurrency":"EGP","availability":"https://schema.org/InStock"} : undefined
    });
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) { canonical = document.createElement("link"); canonical.rel = "canonical"; document.head.appendChild(canonical); }
    canonical.href = shareHref;

    const mainImage = images.length
      ? '<img id="propertyMainImage" src="' + escapeHTML(images[0]) + '" alt="' + escapeHTML(title) + ' — الصورة الرئيسية" fetchpriority="high">'
      : '<span class="property-gallery-empty">ASYUT AQAR</span>';
    const thumbs = images.length > 1
      ? '<div class="property-gallery-thumbs" aria-label="صور الإعلان">' + images.map((url,index) =>
          '<button type="button" data-property-image="' + index + '" aria-label="عرض الصورة ' + (index + 1) + '" aria-pressed="' + (index === 0 ? "true" : "false") + '">' +
          '<img src="' + escapeHTML(url) + '" alt="" loading="lazy"></button>'
        ).join("") + '</div>' : "";
    const videoMarkup = (() => {
      const raw = safeURL(row.video_url);
      if (!raw) return "";
      let parsed;
      try { parsed = new URL(raw); } catch (_) { return ""; }
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      let videoId = "";
      if (host === "youtu.be") videoId = parsed.pathname.split("/").filter(Boolean)[0] || "";
      else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
        const parts = parsed.pathname.split("/").filter(Boolean);
        videoId = parsed.pathname === "/watch" ? parsed.searchParams.get("v") || "" :
          ["shorts", "embed"].includes(parts[0]) ? parts[1] || "" : "";
      }
      if (/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        return '<section class="property-section-card property-video-card"><h2>فيديو العقار</h2><div class="property-video-frame"><iframe src="https://www.youtube-nocookie.com/embed/' +
          escapeHTML(videoId) + '" title="فيديو العقار" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div></section>';
      }
      const expectedHost = new URL(base).hostname;
      const expectedPath = /^\/storage\/v1\/object\/public\/layan_property_videos\/offers\/(?:[0-9a-f-]{36}\/videos\/[0-9a-f-]{36}|guest\/[0-9a-f-]{36}\/[0-9a-f-]{36})\.mp4$/i;
      if (parsed.protocol !== "https:" || parsed.hostname !== expectedHost || !expectedPath.test(parsed.pathname)) return "";
      return '<section class="property-section-card property-video-card"><h2>فيديو العقار</h2><video controls playsinline preload="metadata" src="' +
        escapeHTML(raw) + '">المتصفح لا يدعم تشغيل الفيديو.</video></section>';
    })();
    const contactActions = contactPhones.length
      ? '<div class="property-contact-actions">' + contactPhones.map((contactPhone,index) => {
          const contactTel = contactPhone.replace(/[^0-9+]/g, "");
          return '<a class="property-action ' + (index === 0 ? 'property-action-gold' : '') + '" href="tel:' + escapeHTML(contactTel) + '">' +
            (isPlatformContactListing ? 'اتصال بأسيوط عقار ' + (index + 1) : 'اتصال بصاحب الإعلان') + '</a>';
        }).join("") +
        (whatsapp ? '<a class="property-action" href="https://wa.me/' + escapeHTML(whatsapp) + '?text=' + encodeURIComponent("مرحبًا، أنا مهتم بإعلانك: " + title + " — كود " + offerCode(row) + " من منصة أسيوط عقار. " + shareHref) + '" target="_blank" rel="noopener noreferrer">واتساب صاحب الإعلان</a>' : '') +
        '</div>' : '<p class="property-contact-note">لم يضف صاحب الإعلان رقم تواصل متاحًا حتى الآن.</p>';
    const facts = [
      makeFact("نوع العقار", row.property_type),
      makeFact("نوع الإعلان", purpose),
      makeFact("المدينة / المركز", row.city || "أسيوط"),
      makeFact("المنطقة", row.area),
      makeFact("المشروع / الكمبوند", row.project_name),
      makeFact("المطور العقاري", row.developer_name),
      makeFact("المساحة", [row.area_m2 ? row.area_m2 + " م²" : "", withoutRepeatedUnit(row.area_details, "(?:م\\s*²|متر(?:\\s*مربع)?)")].filter(Boolean).join("، ")),
      makeFact("عدد الأدوار", ["عمارة", "برج"].includes(row.property_type) ? row.building_floors : ""),
      makeFact("إجمالي الشقق والوحدات", ["عمارة", "برج"].includes(row.property_type) ? row.building_units_count : ""),
      makeFact("الشقق والوحدات المتاحة للبيع أو الإيجار", ["عمارة", "برج"].includes(row.property_type) ? row.building_available_units_count : ""),
      makeFact("دورية الإيجار", isRent ? rentPeriod : ""),
      makeFact("حالة التأثيث", isRent ? row.rental_furnishing : ""),
      makeFact("تأمين الإيجار", isRent && Number(row.rental_security_deposit) > 0 ? money(row.rental_security_deposit) : ""),
      makeFact("الحد الأدنى لمدة الإيجار", isRent && Number(row.rental_minimum_months) > 0 ? row.rental_minimum_months + " شهر" : ""),
      makeFact("غرف النوم", /شقة|فيلا|دوبلكس|دوبليكس|روف|استوديو|ستوديو|منزل|بيت|شاليه|سكني/.test(String(row.property_type || ""))
        ? [row.bedrooms, row.bedrooms_details].filter(value => value !== null && value !== undefined && String(value).trim() !== "").join(" ")
        : row.bedrooms_details),
      makeFact("الحمامات", /أرض|ارض|مشروع|عمارة|برج/.test(String(row.property_type || "")) ? "" : row.bathrooms),
      makeFact("المقدم عند التعاقد", isAssignment && Number(row.down_payment) > 0 ? money(row.down_payment) : ""),
      makeFact("إجمالي المدفوع (شامل المقدم)", isAssignment && Number(row.paid_amount) > 0 ? money(row.paid_amount) : ""),
      makeFact("المبلغ المتبقي", isAssignment && Number(row.remaining_amount) > 0 ? money(row.remaining_amount) : ""),
      makeFact("عدد الأقساط المتبقية", isAssignment && Number(row.remaining_installments) > 0 ? row.remaining_installments : ""),
      makeFact("القسط الشهري", isAssignment && Number(row.monthly_installment) > 0 ? money(row.monthly_installment) : ""),
      makeFact("رسوم التنازل", isAssignment && Number(row.assignment_fee) > 0 ? money(row.assignment_fee) : ""),
      makeFact("قيمة الخصم", Number(row.discount_amount) > 0 ? money(row.discount_amount) : ""),
      makeFact("نسبة الخصم", Number(row.discount_percent) > 0 ? Number(row.discount_percent) + "٪" : ""),
      makeFact("جهة الولاية / التخصيص", row.land_ownership_authority),
      makeFact("اشتراطات البناء", row.land_permit_details),
      makeFact("المرافق", row.land_utilities),
      makeFact("استخدام الأرض", row.land_zoning)
    ].filter(Boolean).join("");

    root.innerHTML = `
      <div class="property-layout">
        <div class="property-visual-column">
          <section class="property-gallery-card" aria-label="صور العقار">
            <div class="property-gallery-main">${mainImage}</div>
            ${thumbs}
          </section>
          ${videoMarkup}
          <section class="property-section-card">
            <h2>تفاصيل ومواصفات العقار</h2>
            <div class="property-facts-grid">${facts || '<p>لم يضف المعلن تفاصيل إضافية.</p>'}</div>
          </section>
          <section class="property-section-card">
            <h2>وصف الإعلان</h2>
            <p class="property-description">${escapeHTML(row.description || "لا يوجد وصف إضافي من صاحب الإعلان.")}</p>
          </section>
          <section class="property-section-card property-sponsored-section" id="propertySponsoredAds" aria-labelledby="propertySponsoredAdsTitle" hidden>
            <div class="property-services-head"><h2 id="propertySponsoredAdsTitle">خدمات وإعلانات مميزة لهذا العقار</h2><span>مساحات إعلانية معتمدة</span></div>
            <div class="property-sponsored-grid" id="propertySponsoredAdsGrid"></div>
          </section>
          <section class="property-section-card property-services" aria-labelledby="propertyServicesTitle">
            <div class="property-services-head"><h2 id="propertyServicesTitle">خدمات تحتاجها لهذا العقار</h2><a href="./advertise.html">أعلن هنا</a></div>
            <div class="property-services-grid">
              <a href="./marketplace.html?category=${encodeURIComponent("مواد البناء والتشطيب")}"><b>تشطيب ومواد بناء</b><small>سيراميك، دهانات، مقاولون</small></a>
              <a href="./marketplace.html?category=${encodeURIComponent("الأثاث والفرش وتجهيز الوحدات")}"><b>أثاث وتجهيز</b><small>غرف، مطابخ، أجهزة</small></a>
              <a href="./marketplace.html?category=${encodeURIComponent("الصيانة وإدارة العقارات")}"><b>صيانة وإدارة</b><small>كهرباء، سباكة، نقل</small></a>
              <a href="./marketplace.html?category=${encodeURIComponent("الاستشارات والخدمات العقارية")}"><b>استشارات وعقود</b><small>قانونية وهندسية</small></a>
            </div>
          </section>
          <p class="property-disclaimer">تنبيه مهم: أسيوط عقار منصة إعلانات وربط بين المهتم وصاحب الإعلان، ولا تتدخل في التعاقد أو تحصيل ثمن العقار. راجع الملكية والعقد وجدول الأقساط ورسوم التنازل، وتحقق من موافقة الجهة أو المطوّر المختص قبل دفع أي مبالغ.</p>
        </div>
        <aside class="property-summary-card">
          <div class="property-summary-top">
            <span class="property-purpose-badge">${escapeHTML(row.property_type || "عقار")} · ${escapeHTML(purpose)}</span>
            ${isFeatured ? '<span class="property-featured-badge">★ إعلان مميز</span>' : ""}
            ${row.trust_badge === "owner" ? '<span class="trust-badge" title="تحققت الإدارة من ملكية المعلن">مالك موثّق</span>' : row.trust_badge === "company" ? '<span class="trust-badge trust-badge-company" title="شركة تحققت منها الإدارة">شركة موثّقة</span>' : ""}
          </div>
          <p class="property-listing-code">كود الإعلان: <strong>${escapeHTML(offerCode(row))}</strong></p>
          ${listingDates(row)}
          <h1>${escapeHTML(title)}</h1>
          <p class="property-location">⌖ ${escapeHTML(locationText)} ${mapURL ? ' · <a href="' + escapeHTML(mapURL) + '" target="_blank" rel="noopener noreferrer">عرض الموقع</a>' : ""}</p>
          <div class="property-price-highlight"><span>${displayedPriceLabel}</span><strong>${row.price_on_request === true ? (isExchange ? "فرق السعر عند التواصل" : "السعر عند التواصل") : money(row.total_price) + (isRent ? " / " + rentPeriod : "")}</strong></div>
          ${row.price_details && withoutRepeatedUnit(row.price_details, "(?:جنيه(?:\\s*مصري)?|جنيهًا)") ? '<p class="property-price-details">' + escapeHTML(withoutRepeatedUnit(row.price_details, "(?:جنيه(?:\\s*مصري)?|جنيهًا)")) + '</p>' : ""}
          ${isAssignment && (Number(row.down_payment) > 0 || Number(row.remaining_amount) > 0) ? `<div class="property-key-figures">
            ${Number(row.down_payment) > 0 ? `<div class="property-key-figure"><span>المقدم عند التعاقد</span><strong>${money(row.down_payment)}</strong></div>` : ""}
            ${Number(row.remaining_amount) > 0 ? `<div class="property-key-figure"><span>المبلغ المتبقي</span><strong>${money(row.remaining_amount)}</strong></div>` : ""}
          </div>` : ""}
          ${contactActions}
          <p class="property-contact-note">${isPlatformContactListing ? "للاستفسار عن هذا العرض، يكون التواصل عبر أسيوط عقار فقط من خلال أرقام المنصة." : "التواصل والاتفاق يتمان مباشرة بين صاحب الإعلان والمهتم بالعقار. لا تفرض المنصة عمولة على إتمام الصفقة."}</p>
          <div class="property-footer-actions">
            <button class="property-action property-action-outline" type="button" id="sharePropertyBtn">مشاركة على فيسبوك</button>
            <a class="property-action property-action-outline" href="https://wa.me/201024334156?text=${encodeURIComponent("أرغب في الإبلاغ عن إعلان على أسيوط عقار: " + title + " — كود " + offerCode(row))}" target="_blank" rel="noopener noreferrer">الإبلاغ عن الإعلان</a>
            <a class="property-action property-action-outline" href="./offers.html">العودة إلى العقارات</a>
          </div>
        </aside>
      </div>
      <div class="property-mobile-contact${whatsapp ? " has-three-actions" : ""}">
        ${phone ? '<a class="property-action property-action-gold" href="tel:' + escapeHTML(tel) + '">اتصال</a>' : '<a class="property-action property-action-gold" href="./offers.html">عقارات أخرى</a>'}
        ${whatsapp ? '<a class="property-action" href="https://wa.me/' + escapeHTML(whatsapp) + '?text=' + encodeURIComponent("مرحبًا، أنا مهتم بإعلانك: " + title + " — كود " + offerCode(row)) + '" target="_blank" rel="noopener noreferrer">واتساب</a>' : ''}<button class="property-action property-action-facebook" id="mobileShareFallback" type="button" aria-label="مشاركة الإعلان على فيسبوك">فيسبوك</button>
      </div>
    `;

    root.querySelector("#propertyMainImage")?.addEventListener("error", event => {
      const placeholder = document.createElement("span");
      placeholder.className = "property-gallery-empty";
      placeholder.textContent = "ASYUT AQAR";
      event.currentTarget.replaceWith(placeholder);
    });
    root.querySelectorAll(".property-gallery-thumbs img").forEach(image => {
      image.addEventListener("error", () => image.closest("button")?.remove());
    });
    root.querySelectorAll("[data-property-image]").forEach(button => {
      button.addEventListener("click", () => {
        const index = Number(button.dataset.propertyImage);
        if (!Number.isInteger(index) || !images[index]) return;
        const image = root.querySelector("#propertyMainImage");
        if (image) { image.src = images[index]; image.alt = title + " — الصورة " + (index + 1); }
        root.querySelectorAll("[data-property-image]").forEach(item => item.setAttribute("aria-pressed", item === button ? "true" : "false"));
      });
    });
    loadPropertySponsoredAds();

    async function loadPropertySponsoredAds() {
      const section = root.querySelector("#propertySponsoredAds");
      const grid = root.querySelector("#propertySponsoredAdsGrid");
      if (!section || !grid || !base || !key) return;
      try {
        const baseSelect = "id,business_name,category,title,description,image_url,target_url,contact_phone,created_at";
        const fetchRows = async fields => {
          const columns = baseSelect +
            (fields.includes("placement_keys") ? ",placement_keys" : "") +
            (fields.includes("placement_order") ? ",placement_order" : "");
          const response = await fetch(
            base + "/rest/v1/public_active_supplier_ads?select=" + columns + "&order=created_at.desc&limit=200",
            { headers: { apikey: key, Authorization: "Bearer " + key }, cache: "no-store" }
          );
          const raw = await response.text();
          let data = [];
          try { data = raw ? JSON.parse(raw) : []; } catch (_) {}
          if (!response.ok || !Array.isArray(data)) {
            const error = new Error(data?.message || "تعذر تحميل الإعلانات المناسبة.");
            error.status = response.status;
            throw error;
          }
          return data;
        };
        let rows;
        try {
          rows = await fetchRows(["placement_keys", "placement_order"]);
        } catch (schemaError) {
          const message = String(schemaError?.message || schemaError || "");
          if (!/placement_order|placement_keys|PGRST204|42703/i.test(message)) throw schemaError;
          try {
            rows = (await fetchRows(["placement_keys"])).map(ad => ({ ...ad, placement_order: {} }));
          } catch (placementError) {
            // Do not show a generic all-surfaces ad in the property-details slot.
            const placementMessage = String(placementError?.message || placementError || "");
            if (/placement_keys|PGRST204|42703/i.test(placementMessage)) return;
            throw placementError;
          }
        }
        if (!Array.isArray(rows)) return;
        const matching = rows.filter(ad =>
          Array.isArray(ad.placement_keys) && ad.placement_keys.includes("property_details")
        );
        const ordered = window.AsyutSponsoredAd?.sortForPlacement?.(matching, "property_details") || matching;
        const selected = ordered.slice(0, 3);
        if (!selected.length) return;
        grid.innerHTML = selected.map(ad =>
          window.AsyutSponsoredAd?.render
            ? window.AsyutSponsoredAd.render(ad, { className: "property-sponsored-card" })
            : ""
        ).filter(Boolean).join("");
        if (grid.children.length) section.hidden = false;
      } catch (error) {
        console.warn("ASYUT AQAR property sponsored ads:", error.message);
      }
    }

    root.querySelector("#sharePropertyBtn")?.addEventListener("click", share);
    root.querySelector("#mobileShareFallback")?.addEventListener("click", share);

    function share() {
      if (typeof window.AsyutFacebookShare === "function") {
        window.AsyutFacebookShare(shareText, shareHref);
        return;
      }
      const target = new URL("https://www.facebook.com/sharer/sharer.php");
      target.searchParams.set("u", shareHref);
      target.searchParams.set("quote", shareText + " عبر منصة أسيوط عقار");
      window.open(target.href, "_blank", "noopener,noreferrer");
    }
    async function copyShare() {
      try {
        await navigator.clipboard.writeText(shareText + "\n" + shareHref);
        showToast("تم نسخ رابط الإعلان للمشاركة.");
      } catch (_) {
        window.prompt("انسخ رابط الإعلان:", shareHref);
      }
    }
    function showToast(message) {
      const toast = document.getElementById("propertyToast");
      if (!toast) return;
      toast.textContent = message;
      toast.hidden = false;
      window.setTimeout(() => { toast.hidden = true; }, 2800);
    }
  }

  async function loadProperty() {
    if (!root) return;
    if (!/^[1-9][0-9]{0,18}$/.test(id) || (id.length === 19 && id > "9223372036854775807")) {
      root.innerHTML = '<section class="property-state"><h1>اختَر إعلانًا لعرض تفاصيله</h1><p>رابط تفاصيل العقار لا يحتوي على رقم إعلان. تصفح العقارات المنشورة واختر الإعلان المطلوب.</p><a class="property-action property-action-gold" href="./offers.html">تصفح العقارات</a></section>';
      return;
    }
    if (!base || !key) {
      showState("الاتصال غير جاهز", "تعذر الاتصال بخدمة العقارات. حاول مرة أخرى لاحقًا.");
      return;
    }
    showState("جارٍ تحميل الإعلان", "نحمّل بيانات العقار وصوره من قاعدة البيانات...");
    try {
      const endpointFor = list => base + "/rest/v1/property_offers?select=" + list + "&id=eq." + encodeURIComponent(id) + "&status=eq.available&limit=1";
      const headers = {headers:{apikey:key,Authorization:"Bearer " + key},cache:"no-store"};
      const legacyFields = fields.split(",").filter(name =>
        !["rental_period", "rental_furnishing", "rental_security_deposit", "rental_minimum_months", "building_floors", "building_units_count", "building_available_units_count", "area_details", "bedrooms_details", "price_details", "video_url"].includes(name)
      ).join(",");
      let response = await fetch(endpointFor(fields + ",trust_badge"), headers);
      if (response.status === 400) response = await fetch(endpointFor(fields), headers);
      if (response.status === 400) response = await fetch(endpointFor(legacyFields + ",trust_badge"), headers);
      if (response.status === 400) response = await fetch(endpointFor(legacyFields), headers);
      if (!response.ok) throw new Error("تعذر تحميل الإعلان.");
      const rows = await response.json();
      if (!Array.isArray(rows) || !rows.length) {
        showState("الإعلان غير متاح", "قد يكون صاحب الإعلان أوقفه أو لم يعد منشورًا. تصفح بقية عقارات أسيوط.");
        return;
      }
      renderProperty(rows[0]);
    } catch (error) {
      console.warn("ASYUT AQAR property page:", error);
      showState("تعذر تحميل الإعلان", "تحقق من اتصال الإنترنت ثم أعد المحاولة.", true);
    }
  }

  loadProperty();
});
