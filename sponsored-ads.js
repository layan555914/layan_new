// ASYUT AQAR — premium sponsored-ad card + official sponsors section (home page).
// Shared by sponsor.js (home/offers grid) and featured.js. Data only from admin-approved rows:
//   public_active_supplier_ads (status active, not expired) and platform_sponsors (active, in date range).
(function () {
  "use strict";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const httpUrl = value => {
    try { const u = new URL(String(value || "")); return ["https:", "http:"].includes(u.protocol) ? u.href : ""; } catch (_) { return ""; }
  };
  const initial = name => (String(name || "").trim().match(/[\p{L}\p{N}]/u) || ["★"])[0].toUpperCase();
  const normalizedProfileName = value => String(value || "").normalize("NFKC").toLocaleLowerCase("ar")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]/gu, "");
  function directoryProfileUrl(sponsor, entities) {
    const name = normalizedProfileName(sponsor?.name);
    if (!name || !Array.isArray(entities)) return "";
    const matches = entities.filter(entity =>
      [entity?.name_ar, entity?.name_en].some(value => normalizedProfileName(value) === name) &&
      /^[0-9a-f-]{36}$/i.test(String(entity?.id || ""))
    );
    const unique = [...new Map(matches.map(entity => [String(entity.id), entity])).values()];
    return unique.length === 1 ? "./company.html?entity_id=" + encodeURIComponent(unique[0].id) : "";
  }
  const splitPhoneNumbers = value => {
    const parts = String(value || "").split(/[\/،,;|\r\n]+/);
    const numbers = parts.map(part => {
      const raw = String(part || "").trim();
      const digits = raw.replace(/\D/g, "");
      if (digits.length < 7 || digits.length > 15) return "";
      return raw.startsWith("+") ? "+" + digits : digits;
    }).filter(Boolean);
    return [...new Set(numbers)];
  };
  const waNumber = phone => {
    let digits = String(phone || "").replace(/\D/g, "");
    if (digits.startsWith("00")) digits = digits.slice(2);
    if (digits.startsWith("01") && digits.length === 11) digits = "2" + digits;
    return digits.length >= 10 ? digits : "";
  };

  function renderAd(ad, options = {}) {
    const image = httpUrl(ad.image_url);
    const target = httpUrl(ad.target_url);
    const phones = splitPhoneNumbers(ad.contact_phone);
    const wa = waNumber(phones[0]);
    const name = ad.business_name || ad.title || "إعلان ممول";
    const media = image
      ? '<img src="' + esc(image) + '" alt="' + esc(name) + '" loading="lazy" referrerpolicy="no-referrer">'
      : '<div class="sp-ad-monogram" aria-hidden="true"><span>' + esc(initial(name)) + '</span><small>' + esc(name) + '</small></div>';
    const phoneActions = phones.map(phone =>
      '<a class="sp-ad-btn" href="tel:' + esc(phone) + '" data-listing-id="ad-' + esc(ad.id) + '">' +
        (phones.length > 1 ? 'اتصال ' + esc(phone) : 'اتصل بالمعلن') +
      '</a>'
    ).join("");
    const actions = [
      target ? '<a class="sp-ad-btn sp-ad-btn-primary" href="' + esc(target) + '" target="_blank" rel="noopener noreferrer sponsored">اعرف التفاصيل</a>' : "",
      phoneActions,
      wa ? '<a class="sp-ad-btn sp-ad-btn-wa" href="https://wa.me/' + wa + '?text=' + encodeURIComponent("مرحبًا، شاهدت إعلانكم «" + (ad.title || name) + "» على أسيوط عقار.") + '" target="_blank" rel="noopener noreferrer" aria-label="واتساب ' + esc(name) + '">واتساب</a>' : ""
    ].filter(Boolean).join("");
    const extraClass = options.className ? " " + options.className : "";
    const extraAttr = options.attr ? " " + options.attr : "";
    return '<article class="offer-card sponsor-card sp-ad' + extraClass + '" data-sponsor-card="' + esc(ad.id) + '"' + extraAttr + '>' +
      '<div class="sp-ad-media">' + media + '<span class="sp-ad-badge"><i aria-hidden="true">★</i> إعلان مميز</span></div>' +
      '<div class="sp-ad-body">' +
        '<div class="sp-ad-brand"><span class="sp-ad-avatar" aria-hidden="true">' + esc(initial(name)) + '</span>' +
          '<div><strong>' + esc(name) + '</strong><small>' + esc(ad.category || "إعلانات الأنشطة") + ' · <b>مساحة إعلانية</b></small></div></div>' +
        '<h3>' + esc(ad.title || name) + '</h3>' +
        (ad.description ? '<p class="sp-ad-desc">' + esc(ad.description) + '</p>' : "") +
        '<div class="sp-ad-actions">' + (actions || '<a class="sp-ad-btn sp-ad-btn-primary" href="./advertise.html">تفاصيل الإعلان</a>') + '</div>' +
      '</div></article>';
  }

  // ---------- Official sponsors (home page) ----------
  function logoSrc(value) {
    const v = String(value || "");
    if (/^\.\/assets\/[\w./?=-]+$/.test(v)) return v;
    return httpUrl(v);
  }
  function officialCard(s, index, profileUrl) {
    const link = httpUrl(s.link_url);
    const logo = logoSrc(s.logo_url);
    const label = s.link_label || "زيارة صفحة الراعي";
    const logoHtml = logo ? '<img src="' + esc(logo) + '" alt="شعار ' + esc(s.name) + '" width="150" height="150" loading="' + (index ? "lazy" : "eager") + '" referrerpolicy="no-referrer">' : '<span class="official-sponsor-monogram">' + esc(initial(s.name)) + '</span>';
    const logoBox = link
      ? '<a class="osx-logo" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(label) + '">' + logoHtml + '</a>'
      : '<div class="osx-logo">' + logoHtml + '</div>';
    const actions = (link || profileUrl)
      ? '<div class="osx-cta">' +
        (link ? '<a class="osx-link" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + ' <span aria-hidden="true">↗</span></a>' : "") +
        (profileUrl ? '<a class="osx-link osx-profile-link" href="' + esc(profileUrl) + '">عرض ملف النشاط على أسيوط عقار <span aria-hidden="true">↗</span></a>' : "") +
        '<small>شكرًا لدعمكم مسيرة أسيوط عقار</small></div>'
      : "";
    return '<article class="osx-card os-premium" data-sponsor-id="' + esc(s.id) + '">' +
      logoBox +
      '<div class="osx-copy">' +
        '<span class="osx-kicker"><i aria-hidden="true">★</i>' + esc(s.kicker || "الراعي الرسمي لمنصة أسيوط عقار") + '</span>' +
        '<h2' + (index ? "" : ' id="officialSponsorTitle"') + '>' + esc(s.name) + '</h2>' +
        (s.tagline ? '<p>' + esc(s.tagline) + '</p>' : "") +
        (s.subline ? '<span class="osx-sub">' + esc(s.subline) + '</span>' : "") +
      '</div>' +
      actions +
    '</article>';
  }
  const sectionHead = '<header class="osx-head"><span class="osx-eyebrow">بدعم ورعاية</span></header>';
  const GOLDEN_RATIO_ID = "7c232239-b717-4fc1-bb27-381578a7f77a";
  const GOLDEN_RATIO_FALLBACK = {
    id: GOLDEN_RATIO_ID,
    name: "Golden Ratio",
    tier: "official",
    kicker: "الراعي الرسمي لمنصة أسيوط عقار",
    tagline: "شركة مصرية تقدم حلولًا هندسية متكاملة.",
    subline: "Integrated Engineering Solutions · Eng. Ahmed Khashaba",
    logo_url: "./assets/brand/golden-ratio-logo.svg?v=1",
    link_url: "https://www.facebook.com/goldenratioegy",
    link_label: "زيارة صفحة الشركة على فيسبوك"
  };
  function renderConfiguredFallback(section, configuredIds) {
    if (!configuredIds.includes(GOLDEN_RATIO_ID)) return false;
    section.innerHTML = sectionHead + officialCard(GOLDEN_RATIO_FALLBACK, 0, "");
    section.hidden = false;
    section.classList.add("is-live", "osx-section");
    return true;
  }
  function partnerChip(s) {
    const link = httpUrl(s.link_url);
    const logo = logoSrc(s.logo_url);
    const inner = '<span class="os-partner-logo">' + (logo ? '<img src="' + esc(logo) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : esc(initial(s.name))) + '</span>' +
      '<span class="os-partner-text"><strong>' + esc(s.name) + '</strong>' + (s.tagline ? '<small>' + esc(s.tagline) + '</small>' : "") + '</span>';
    return link ? '<a class="os-partner" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>' : '<div class="os-partner">' + inner + '</div>';
  }
  async function loadOfficialSponsors() {
    const section = document.getElementById("official-sponsor");
    const cfg = window.LAYAN_CONFIG || {};
    const base = String(cfg.SUPABASE_URL || "").replace(/\/$/, ""), key = cfg.SUPABASE_PUBLISHABLE_KEY || "";
    if (!section || !base || !key) return;
    try {
      const r = await fetch(base + "/rest/v1/platform_sponsors?select=id,name,tier,kicker,tagline,subline,logo_url,link_url,link_label,sort_order&order=sort_order.asc,created_at.asc", {
        headers: { apikey: key, Authorization: "Bearer " + key }
      });
      if (!r.ok) { renderConfiguredFallback(section, String(section.dataset.sponsorIds || "").split(",").map(id => id.trim()).filter(Boolean)); return; }
      const rows = await r.json();
      if (!Array.isArray(rows)) return;
      let directoryEntities = [];
      try {
        const profilesResponse = await fetch(base + "/rest/v1/directory_entities?select=id,name_ar,name_en&public_visible=eq.true&verification_status=eq.published&limit=500", {
          headers: { apikey: key, Authorization: "Bearer " + key }
        });
        if (profilesResponse.ok) {
          const profiles = await profilesResponse.json();
          if (Array.isArray(profiles)) directoryEntities = profiles;
        }
      } catch (_) { /* sponsor cards remain available if the directory lookup is unavailable */ }
      // Pages may opt into a specific sponsor list. With no list, preserve the
      // homepage behavior and show all active sponsors/partners as before.
      const configuredIds = String(section.dataset.sponsorIds || "").split(",").map(id => id.trim()).filter(Boolean);
      const visibleRows = configuredIds.length
        ? rows.filter(s => configuredIds.includes(String(s.id)))
        : rows;
      const officials = visibleRows.filter(s => s.tier !== "partner");
      const partners = visibleRows.filter(s => s.tier === "partner");
      if (!officials.length && !partners.length) {\n        if (!renderConfiguredFallback(section, configuredIds)) section.hidden = true;\n        return;\n      }
      section.hidden = false;
      section.innerHTML = (officials.length ? sectionHead : "") +
        officials.map((s, index) => officialCard(s, index, directoryProfileUrl(s, directoryEntities))).join("") +
        (partners.length ? '<div class="os-partners"><p class="os-partners-title"><span>شركاء النجاح</span></p><div class="os-partners-row">' + partners.map(partnerChip).join("") + '</div></div>' : "");
      section.classList.add("is-live", "osx-section");
    } catch (_) { renderConfiguredFallback(section, String(section.dataset.sponsorIds || "").split(",").map(id => id.trim()).filter(Boolean)); }
  }

  function sortForPlacement(rows, placementKey) {
    return (Array.isArray(rows) ? rows : []).slice().sort((a, b) => {
      const aHas = Object.prototype.hasOwnProperty.call(a?.placement_order || {}, placementKey);
      const bHas = Object.prototype.hasOwnProperty.call(b?.placement_order || {}, placementKey);
      const aOrder = aHas ? Number(a.placement_order[placementKey]) : Number.POSITIVE_INFINITY;
      const bOrder = bHas ? Number(b.placement_order[placementKey]) : Number.POSITIVE_INFINITY;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });
  }

  window.AsyutSponsoredAd = { render: renderAd, sortForPlacement };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", loadOfficialSponsors);
  else loadOfficialSponsors();
})();
