
// Which fields make sense for each property type (shared with property.js / my-listings.js).
// Advertiser identity on the site = account + the advertiser name written on the listing.
window.LAYAN_ADVERTISER_NAME = window.LAYAN_ADVERTISER_NAME || (o => String((o && (o.contact_name || o.developer_name)) || "").trim().replace(/\s+/g, " "));
window.LAYAN_BRAND_KEY = window.LAYAN_BRAND_KEY || (name => String(name || "").trim().replace(/\s+/g, " ").toLowerCase());
window.LAYAN_PROPERTY_KIND = window.LAYAN_PROPERTY_KIND || function (type) {
  const t = String(type || "");
  if (/مشروع|كمبوند|طرح/.test(t)) return "project";
  if (/أرض|ارض/.test(t)) return "land";
  if (/عمارة|برج/.test(t)) return "building";
  if (/شقة|فيلا|دوبلكس|دوبليكس|روف|استوديو|ستوديو|منزل|بيت|شاليه|سكني/.test(t)) return "residential";
  return t ? "commercial" : "residential";
};
document.addEventListener("DOMContentLoaded", async () => {
  "use strict";
  const kindOf = type => window.LAYAN_PROPERTY_KIND(type);
  const showsBedrooms = o => kindOf(o?.property_type) === "residential";
  const normalizeListingPurpose = value => {
    const purpose = String(value || "").trim();
    return ["بيع", "إيجار", "تنازل", "استبدال"].includes(purpose) ? purpose : "غير محدد";
  };

  // Strip campaign tags from outbound share links only; keep inbound analytics intact.
  const cleanShareUrl = value => {
    const url = new URL(String(value), window.location.href);
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^utm_/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  };

  const $ = (id) => document.getElementById(id);
  // The home page shows a short preview; any search there opens the full offers page with the same filters.
  const isHomePreview = document.body.classList.contains("page-home");
  const FILTER_PARAMS = [["q","searchInput"],["region","regionFilter"],["purpose","purposeFilter"],["type","typeFilter"],["city","cityFilter"],["area","areaFilter"],["max","totalPriceMaxFilter"],["down","downPaymentMaxFilter"],["monthly","monthlyMaxFilter"],["beds","minBedroomsFilter"],["sort","sortFilter"]];
  const showResults = () => {
    if (isHomePreview) {
      const params = new URLSearchParams();
      FILTER_PARAMS.forEach(([key, id]) => {
        const value = $(id)?.value;
        if (value && !(key === "sort" && value === "newest")) params.set(key, value);
      });
      if (activeKind) params.set("kind", activeKind);
      if (activeDealKind) params.set("deal", activeDealKind);
      const query = params.toString();
      window.location.href = "./offers.html" + (query ? "?" + query : "");
      return;
    }
    render();
    $("offers")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // "Posted today / 3 days ago" on listing cards (falls back to the old label).
  const postedAgo = value => {
    const time = new Date(value || "").getTime();
    if (!Number.isFinite(time)) return "إعلان منشور";
    const days = Math.floor((Date.now() - time) / 86400000);
    if (days <= 0) return "نُشر اليوم";
    if (days === 1) return "نُشر أمس";
    if (days === 2) return "نُشر منذ يومين";
    if (days <= 10) return "نُشر منذ " + days + " أيام";
    if (days < 30) return "نُشر منذ " + days + " يومًا";
    const months = Math.floor(days / 30);
    if (months === 1) return "نُشر منذ شهر";
    if (months === 2) return "نُشر منذ شهرين";
    if (months <= 10) return "نُشر منذ " + months + " أشهر";
    return "نُشر منذ أكثر من " + months + " شهرًا";
  };
  const trustBadge = row => row?.trust_badge === "owner"
    ? '<span class="trust-badge" title="تحققت الإدارة من ملكية المعلن">مالك موثّق</span>'
    : row?.trust_badge === "company" ? '<span class="trust-badge trust-badge-company" title="شركة تحققت منها الإدارة">شركة موثّقة</span>' : "";
  const applyUrlFilters = () => {
    const params = new URLSearchParams(window.location.search);
    // Area landing pages (areas/<slug>.html) preset their city.
    const preset = window.ASYUT_PRESET_FILTERS || {};
    FILTER_PARAMS.forEach(([key, id]) => {
      const value = params.get(key) ?? preset[key] ?? null;
      const field = $(id);
      if (value != null && field) field.value = value;
    });
    if (params.get("kind")) activeKind = params.get("kind");
    if (params.get("deal")) activeDealKind = params.get("deal");
    const rentalPeriod = params.get("rental_period") || "";
    activeRentalPeriodFilter = ["يومي", "شهري", "سنوي"].includes(rentalPeriod) ? rentalPeriod : "";
    if (!params.has("purpose") && (params.has("down") || params.has("monthly")) && $("purposeFilter")) {
      $("purposeFilter").value = "تنازل";
    }
  };
  // Category cards filter offers by broad use, not by an exact property subtype.
  document.querySelectorAll("[data-category-kind]").forEach((tile) => {
    tile.addEventListener("click", () => {
      offersPage = 1;
      activeKind = tile.dataset.categoryKind || "";
      activeDealKind = "";
      const typeFilter = $("typeFilter");
      const areaFilter = $("areaFilter");
      if (typeFilter) typeFilter.value = "";
      if (areaFilter) areaFilter.value = "";
      $("searchInput") && ($("searchInput").value = "");
      document.querySelectorAll("[data-category-kind]").forEach((item) => {
        item.classList.toggle("active", item === tile);
        item.setAttribute("aria-pressed", item === tile ? "true" : "false");
      });
      showResults();
    });
  });
  const grid = $("offersGrid");
  // Keep broken remote property photos from leaving empty or broken-image areas.
  document.addEventListener("error", (event) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;
    if (image.classList.contains("details-thumb") || image.closest(".details-thumb")) {
      image.closest(".details-thumb")?.remove();
      return;
    }
    if (!image.classList.contains("offer-image") && !image.classList.contains("details-image")) return;
    const fallback = document.createElement("div");
    fallback.className = "offer-image offer-image-placeholder image-load-fallback";
    fallback.textContent = "ASYUT AQAR";
    fallback.setAttribute("role", "img");
    fallback.setAttribute("aria-label", "صورة العقار غير متاحة");
    image.replaceWith(fallback);
  }, true);
  const form = $("offerForm");
  const dialog = $("offerDialog");
  const statusBox = $("statusMessage");
  const formStatusBox = $("formStatusMessage");
  const photosInput = $("photosInput");
  const documentsInput = $("documentsInput");
  const videoFileInput = $("videoFileInput");

  // Guest intake is protected by a 5 MiB server-side upload cap. Keep the
  // authenticated listing flow unchanged, but compress guest JPEGs below that cap.
  async function compressGuestImage(file) {
    const maxBytes = Math.floor(4.5 * 1024 * 1024);
    if (file.size <= maxBytes) return file;
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
      throw new Error("تعذر ضغط الصورة على هذا الجهاز. جرّب صورة أصغر من 5 ميجابايت.");
    }
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      let scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("تعذر تجهيز الصورة للضغط.");
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.84, 0.76, 0.68, 0.60]) {
          const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
          if (blob && blob.size <= maxBytes) {
            const baseName = String(file.name || "property-photo").replace(/\.[^.]+$/, "");
            return new File([blob], baseName + ".jpg", { type: "image/jpeg" });
          }
        }
        scale *= 0.82;
      }
      throw new Error("تعذر ضغط الصورة إلى أقل من 5 ميجابايت. اختر صورة أصغر.");
    } finally {
      bitmap?.close?.();
    }
  }
  // Live financial cross-check helps catch amount-entry mistakes before submission.
  const financeNote = document.createElement("p");
  financeNote.className = "layan-finance-check";
  financeNote.setAttribute("role", "status");
  financeNote.setAttribute("aria-live", "polite");
  const remainingField = form?.querySelector('[name="remaining_amount"]');
  remainingField?.closest("label")?.insertAdjacentElement("afterend", financeNote);
  const priceOnRequestToggle = form?.querySelector('[name="price_on_request"]');
  const totalPriceInput = form?.querySelector('[name="total_price"]');
  const listingPurposeInput = form?.querySelector('[name="listing_purpose"]');
  const assignmentFields = $("assignmentFields");
  const assignmentFieldControls = Array.from(assignmentFields?.querySelectorAll("input, select, textarea") || []);
  const rentalFields = $("rentalFields");
  const rentalFieldControls = Array.from(rentalFields?.querySelectorAll("input, select, textarea") || []);
  const saleFields = $("saleFields");
  const saleFieldControls = Array.from(saleFields?.querySelectorAll("input, select, textarea") || []);
  const exchangeFields = $("exchangeFields");
  const exchangeDescriptionHint = $("exchangeDescriptionHint");
  const rentalPeriodInput = form?.querySelector('[name="rental_period"]');
  const priceLabel = form?.querySelector("[data-price-label]");
  const priceRequestLabel = form?.querySelector("[data-price-request-label]");
  const isAssignmentFormSelection = () => listingPurposeInput?.value === "تنازل";
  const financeFields = ["total_price", "down_payment", "paid_amount", "remaining_amount"].map(name => form?.querySelector('[name="' + name + '"]')).filter(Boolean);
  const formatFinance = value => new Intl.NumberFormat("ar-EG-u-nu-latn", { maximumFractionDigits: 0 }).format(value) + " جنيه";
  function updateFinanceCheck() {
    if (!financeNote || !form) return;
    if (!isAssignmentFormSelection()) {
      financeNote.hidden = true;
      return;
    }
    financeNote.hidden = false;
    const raw = name => String(form.querySelector('[name="' + name + '"]')?.value || "").trim();
    const parsedTotal = window.ASYUT_PROPERTY_TEXT_FIELDS?.parse(raw("total_price"), "price");
    const total = parsedTotal?.number ?? Number(raw("total_price") || 0);
    const down = Number(raw("down_payment") || 0), paid = Number(raw("paid_amount") || 0), remaining = Number(raw("remaining_amount") || 0);
    if (raw("down_payment") !== "" && raw("paid_amount") !== "" && paid + 0.01 < down) {
      financeNote.textContent = "تنبيه: إجمالي المدفوع (شامل المقدم) لا يمكن أن يكون أقل من المقدم.";
      financeNote.dataset.state = "warning";
      return;
    }
    if (priceOnRequestToggle?.checked || (raw("total_price") !== "" && parsedTotal?.number == null)) {
      financeNote.textContent = raw("total_price") && parsedTotal?.number == null
        ? "تم حفظ تفاصيل القيمة كتابةً؛ سيظهر السعر عند التواصل مع إظهار التفاصيل."
        : "قيمة العرض عند التواصل؛ أدخل تفاصيل المقدم والمدفوع والمتبقي فقط إذا كانت متاحة لديك.";
      financeNote.dataset.state = "neutral";
      return;
    }
    const entered = paid + remaining;
    if (!total && !paid && !remaining) {
      financeNote.textContent = "أدخل إجمالي القيمة والمدفوع والمتبقي لمراجعة توافق الأرقام.";
      financeNote.dataset.state = "neutral";
      return;
    }
    const difference = total - entered;
    financeNote.textContent = "إجمالي القيمة: " + formatFinance(total) + " · المدفوع والمتبقي: " + formatFinance(entered) +
      (difference > 0 ? " · فرق غير موزع: " + formatFinance(difference) :
       difference < 0 ? " · تنبيه: المدفوع والمتبقي يتجاوزان إجمالي القيمة." : " · الأرقام متوافقة.");
    financeNote.dataset.state = difference < 0 ? "warning" : difference === 0 ? "ok" : "neutral";
  }
  function updatePriceRequestState() {
    const enabled = priceOnRequestToggle?.checked === true;
    const purposeSelected = ["بيع", "إيجار", "تنازل", "استبدال"].includes(String(listingPurposeInput?.value || ""));
    if (totalPriceInput) {
      totalPriceInput.disabled = enabled || !purposeSelected;
      totalPriceInput.required = purposeSelected && !enabled && kindOf(form?.querySelector('[name="property_type"]')?.value) !== "project";
    }
    if (priceOnRequestToggle) priceOnRequestToggle.disabled = !purposeSelected;
    updateFinanceCheck();
  }
  function updateTransactionFormFields() {
    const purpose = String(listingPurposeInput?.value || "");
    const isAssignment = purpose === "تنازل";
    const isRent = purpose === "إيجار";
    const isSale = purpose === "بيع";
    const isExchange = purpose === "استبدال";
    if (assignmentFields) assignmentFields.hidden = !isAssignment;
    assignmentFieldControls.forEach(control => { control.disabled = !isAssignment; });
    if (rentalFields) rentalFields.hidden = !isRent;
    rentalFieldControls.forEach(control => { control.disabled = !isRent; });
    if (saleFields) saleFields.hidden = !isSale;
    saleFieldControls.forEach(control => { control.disabled = !isSale; });
    if (exchangeFields) exchangeFields.hidden = !isExchange;
    if (exchangeDescriptionHint) exchangeDescriptionHint.hidden = !isExchange;
    const rentPeriod = ["يومي", "شهري", "سنوي"].includes(rentalPeriodInput?.value) ? rentalPeriodInput.value : "شهري";
    if (priceLabel) {
      priceLabel.textContent = isRent ? "قيمة الإيجار " + rentPeriod :
        isAssignment ? "القيمة الإجمالية المعلنة للتنازل" :
        isExchange ? "فرق السعر المطلوب (إن وجد)" :
        isSale ? "سعر البيع الإجمالي" : "اختر نوع المعاملة أولًا";
    }
    if (priceRequestLabel) {
      priceRequestLabel.textContent = isRent ? "أفضل تحديد قيمة الإيجار عند التواصل بدلًا من كتابة مبلغ." :
        isAssignment ? "أفضل عرض قيمة التنازل عند التواصل بدلًا من كتابة مبلغ." :
        isExchange ? "أفضل تحديد فرق السعر عند التواصل بدلًا من كتابة مبلغ." :
        "أفضل عرض سعر البيع عند التواصل بدلًا من كتابة مبلغ.";
    }
    updatePriceRequestState();
  }
  financeFields.forEach(field => field.addEventListener("input", updateFinanceCheck));
  priceOnRequestToggle?.addEventListener("change", updatePriceRequestState);
  listingPurposeInput?.addEventListener("change", updateTransactionFormFields);
  rentalPeriodInput?.addEventListener("change", updateTransactionFormFields);
  updateTransactionFormFields();
  form?.addEventListener("reset", () => window.setTimeout(updateTransactionFormFields, 0));
  const photosPreview = document.createElement("div");
  photosPreview.className = "layan-photo-preview";
  photosPreview.setAttribute("aria-live", "polite");
  photosPreview.setAttribute("aria-label", "معاينة صور الوحدة المختارة");
  photosInput?.closest("label")?.appendChild(photosPreview);
  let previewObjectUrls = [];
  function clearPhotoPreview() {
    previewObjectUrls.forEach(url => URL.revokeObjectURL(url));
    previewObjectUrls = [];
    photosPreview.replaceChildren();
  }
  photosInput?.addEventListener("change", () => {
    photosInput.setCustomValidity("");
    clearPhotoPreview();
    const selected = Array.from(photosInput.files || []);
    if (!selected.length) return;
    const invalid = selected.find(file =>
      !(/^image\//i.test(file.type || "") || /\.(jpe?g|png|heic|heif|webp)$/i.test(file.name || "")) || file.size > 15 * 1024 * 1024
    );
    if (invalid) {
      photosPreview.textContent = "الصورة غير صالحة: " + invalid.name + ". اختر صورة (JPG أو PNG أو HEIC) بحجم لا يتجاوز 15 ميجابايت.";
      photosInput.setCustomValidity("راجع صيغة الصور وحجمها قبل الإرسال.");
      return;
    }
    photosInput.setCustomValidity("");
    const totalBytes = selected.reduce((sum, file) => sum + file.size, 0);
    const heading = document.createElement("p");
    heading.className = "layan-photo-preview-title";
    heading.textContent = "معاينة الصور (" + selected.length + ") · الحجم الإجمالي " + (totalBytes / (1024 * 1024)).toFixed(2) + " ميجابايت";
    photosPreview.appendChild(heading);
    const grid = document.createElement("div");
    grid.className = "layan-photo-preview-grid";
    selected.forEach((file, index) => {
      const url = URL.createObjectURL(file);
      previewObjectUrls.push(url);
      const figure = document.createElement("figure");
      const image = document.createElement("img");
      image.src = url;
      image.alt = "صورة الوحدة " + (index + 1);
      const caption = document.createElement("figcaption");
      caption.textContent = file.name;
      figure.append(image, caption);
      grid.appendChild(figure);
    });
    photosPreview.appendChild(grid);
  });
  videoFileInput?.addEventListener("change", () => {
    const file = Array.from(videoFileInput.files || [])[0] || null;
    if (!file) {
      setStatus("");
      return;
    }
    const sizeLabel = (file.size / (1024 * 1024)).toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 1 });
    setStatus(`تم اختيار فيديو العقار (${sizeLabel} ميجابايت). سيتم رفعه عند إرسال العرض، وسيظهر التأكيد بعد اكتمال الرفع.`);
  });
  const areaFilter = $("areaFilter");
  const cityFilter = $("cityFilter");
  const regionFilter = $("regionFilter");
  const purposeFilter = $("purposeFilter");
  const syncPurposeFilterControls = () => {
    const purpose = String(purposeFilter?.value || "");
    const assignmentOnly = purpose === "تنازل";
    document.querySelectorAll('[data-filter-purpose="assignment"]').forEach(label => {
      label.hidden = !assignmentOnly;
      const control = label.querySelector("input, select, textarea");
      if (control) control.disabled = !assignmentOnly;
    });
    const maxPriceLabel = $("maxPriceFilterLabel");
    if (maxPriceLabel) {
      maxPriceLabel.textContent = purpose === "إيجار" ? "أقصى إيجار شهري (جنيه)" :
        purpose === "تنازل" ? "أقصى قيمة معلنة (جنيه)" :
        purpose === "استبدال" ? "أقصى فرق سعر مطلوب (جنيه)" :
        purpose === "بيع" ? "أقصى سعر بيع (جنيه)" : "أقصى سعر معلن (جنيه)";
    }
    const sortFilter = $("sortFilter");
    sortFilter?.querySelectorAll('option[value="paid-asc"], option[value="monthly-asc"]').forEach(option => {
      option.hidden = !assignmentOnly;
      option.disabled = !assignmentOnly;
    });
    if (!assignmentOnly && ["paid-asc", "monthly-asc"].includes(sortFilter?.value)) {
      sortFilter.value = "newest";
    }
    document.querySelectorAll("[data-purpose-tab]").forEach(button => {
      const value = button.dataset.purposeTab === "all" ? "" : button.dataset.purposeTab;
      const active = value === purpose;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  };
  document.querySelectorAll("[data-purpose-tab]").forEach(button => {
    button.addEventListener("click", () => {
      if (!purposeFilter) return;
      offersPage = 1;
      purposeFilter.value = button.dataset.purposeTab === "all" ? "" : button.dataset.purposeTab;
      if (purposeFilter.value !== "تنازل") {
        if ($("downPaymentMaxFilter")) $("downPaymentMaxFilter").value = "";
        if ($("monthlyMaxFilter")) $("monthlyMaxFilter").value = "";
      }
      syncPurposeFilterControls();
      render();
    });
  });
  // Instagram does not accept a website URL as a direct feed-post share.
  // Open Instagram directly and copy the official ASYUT AQAR URL for pasting into a bio, story, or DM.
  // Prefer the Android/iOS native share sheet so Facebook can open in its installed app.
  // This shares the ASYUT AQAR platform homepage, not an individual property listing.
  const facebookShareLink = document.querySelector(".social-facebook");
  facebookShareLink?.addEventListener("click", async (event) => {
    if (!navigator.share) return; // Keep the standard Facebook sharer as a fallback.
    event.preventDefault();
    try {
      await navigator.share({
        title: "ASYUT AQAR | أسيوط عقار",
        text: "اكتشف عروض التنازل العقاري على منصة أسيوط عقار",
        url: "https://www.asyutq.com/"
      });
    } catch (error) {
      if (error?.name !== "AbortError") {
        const shareUrl = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent("https://www.asyutq.com/");
        window.open(shareUrl, "_blank", "noopener,noreferrer");
      }
    }
  });
  const instagramShareLink = $("instagramShareLink");
  instagramShareLink?.addEventListener("click", async (event) => {
    event.preventDefault();
    const siteUrl = "https://www.asyutq.com/";
    // Open on the direct tap to avoid mobile popup blockers.
    window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(siteUrl);
        alert("تم نسخ رابط أسيوط عقار: " + siteUrl + "\nالصقه داخل إنستجرام في الرسالة أو النبذة أو القصة.");
      } else {
        window.prompt("انسخ رابط أسيوط عقار والصقه في إنستجرام:", siteUrl);
      }
    } catch {
      window.prompt("انسخ رابط أسيوط عقار والصقه في إنستجرام:", siteUrl);
    }
  });


  // Progressive Web App: install prompt and offline shell.
  let installPrompt = null;
  const installBanner = $("installAppBanner");
  const installButton = $("installAppBtn");
  const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  // pwa.js is the single owner of service-worker registration and install UI.
  // pwa.js owns the install bar where it is loaded (when to show it, the install window, the iPhone guide).
  const pwaOwnsInstall = () => !!window.__asyutPwa || !!document.querySelector('script[src*="pwa.js"]');
  window.addEventListener("beforeinstallprompt", event => {
    if (pwaOwnsInstall()) return;
    event.preventDefault();
    installPrompt = event;
    if (!standalone && installBanner && !sessionStorage.getItem("layanInstallDismissed")) installBanner.hidden = false;
  });
  installButton?.addEventListener("click", async () => {
    if (pwaOwnsInstall()) return;
    if (!installPrompt) {
      setStatus("لو خيار التثبيت مش ظاهر، افتح قائمة المتصفح ثم اختر «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».");
      return;
    }
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    if (installBanner) installBanner.hidden = true;
  });
  $("dismissInstallBtn")?.addEventListener("click", () => {
    if (pwaOwnsInstall()) return;
    if (installBanner) installBanner.hidden = true;
    sessionStorage.setItem("layanInstallDismissed", "1");
  });
  window.addEventListener("appinstalled", () => { if (installBanner) installBanner.hidden = true; });


  let authDialog;
  // Preserve the user's intent when email verification is required before adding a listing.
  let pendingAddOfferAfterAuth = false;
  function ensureAuthDialog() {
    if (authDialog) return authDialog;
    authDialog = document.createElement("dialog");
    authDialog.id = "authDialog";
    authDialog.className = "details-dialog auth-dialog";
    authDialog.innerHTML = `
      <div class="details-dialog-header auth-brand-head"><span class="auth-brand"><img src="./icon.svg" alt="" width="30" height="30">أسيوط عقار</span><button type="button" id="closeAuthDialog" aria-label="إغلاق">×</button></div>
      <h2 id="authTitle" class="auth-title">تسجيل الدخول إلى أسيوط عقار</h2>
      <p class="auth-intro" id="authIntro">اكتب بريدك الإلكتروني، ثم أدخل كود التحقق المكوّن من 6 أرقام.</p>
      <form id="authForm" class="auth-form">
        <label>البريد الإلكتروني<input id="authEmail" type="email" autocomplete="email" required placeholder="name@example.com"></label>
        <label id="authOtpCodeField" class="auth-otp-only">كود التحقق المكوّن من 6 أرقام<input id="authOtpCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="000000" dir="ltr" disabled></label>
        <p id="authStatus" role="status" aria-live="polite"></p>
        <button class="btn btn-gold" id="authSubmit" type="submit">إرسال كود الدخول</button>
        <button class="btn btn-outline-dark" id="authVerifyOtpBtn" type="button" hidden>تأكيد الكود والدخول</button>
        <button class="btn btn-outline-dark" id="authResendOtpBtn" type="button" hidden disabled>إعادة إرسال الكود بعد دقيقة</button>
        <button class="btn btn-outline-dark" id="authBackOtpBtn" type="button" hidden>تغيير البريد الإلكتروني</button>
        <button class="auth-switch" id="authToggle" type="button">لأول مرة؟ إنشاء حساب بالبريد والكود</button>
      </form>`;
    document.body.appendChild(authDialog);
    let mode = "login";
    let pendingOtp = null;
    let resendTimer = null;
    const title = authDialog.querySelector("#authTitle");
    const submit = authDialog.querySelector("#authSubmit");
    const toggle = authDialog.querySelector("#authToggle");
    const status = authDialog.querySelector("#authStatus");
    const otpCodeField = authDialog.querySelector("#authOtpCodeField");
    const otpCode = authDialog.querySelector("#authOtpCode");
    const otpVerifyButton = authDialog.querySelector("#authVerifyOtpBtn");
    const otpResendButton = authDialog.querySelector("#authResendOtpBtn");
    const otpBackButton = authDialog.querySelector("#authBackOtpBtn");
    const intro = authDialog.querySelector("#authIntro");
    const emailInput = authDialog.querySelector("#authEmail");

    function clearOtpFlow() {
      pendingOtp = null;
      if (resendTimer) window.clearTimeout(resendTimer);
      resendTimer = null;
      emailInput.readOnly = false;
      otpCodeField.hidden = true;
      otpCode.disabled = true;
      otpCode.value = "";
      otpVerifyButton.hidden = true;
      otpResendButton.hidden = true;
      otpResendButton.disabled = true;
      otpResendButton.textContent = "إعادة إرسال الكود بعد دقيقة";
      otpBackButton.hidden = true;
      toggle.hidden = false;
      submit.hidden = false;
      submit.disabled = false;
    }
    function applyOtpCooldown() {
      otpResendButton.disabled = true;
      otpResendButton.textContent = "إعادة إرسال الكود بعد دقيقة";
      if (resendTimer) window.clearTimeout(resendTimer);
      resendTimer = window.setTimeout(() => {
        if (!pendingOtp) return;
        otpResendButton.disabled = false;
        otpResendButton.textContent = "إعادة إرسال الكود";
      }, 60000);
    }
    function paintMode() {
      clearOtpFlow();
      intro.textContent = mode === "login"
        ? "اكتب بريدك الإلكتروني، ثم أدخل كود التحقق المكوّن من 6 أرقام."
        : "إنشاء الحساب يتم بالبريد الإلكتروني وكود التحقق فقط.";
      title.textContent = mode === "login" ? "تسجيل الدخول إلى أسيوط عقار" : "إنشاء حساب مجاني";
      submit.textContent = mode === "login" ? "إرسال كود الدخول" : "إرسال كود إنشاء الحساب";
      toggle.textContent = mode === "login" ? "لأول مرة؟ إنشاء حساب بالبريد والكود" : "لديك حساب بالفعل؟ تسجيل الدخول";
      status.textContent = "";
    }
    toggle.addEventListener("click", () => { mode = mode === "login" ? "signup" : "login"; paintMode(); });

    async function syncEmailPreference() {
      const api = window.LAYAN_SUPABASE;
      if (!api?.syncEmailNotificationSubscription) return;
      try {
        await api.syncEmailNotificationSubscription();
      } catch (error) {
        console.warn("Email notification preference sync failed:", error);
        status.textContent += " تعذر حفظ اشتراك الإشعارات الآن؛ يمكنك تفعيله لاحقًا من رابط الاشتراك أو التواصل مع الإدارة.";
      }
    }
    async function finishOtpSignIn() {
      if (!pendingOtp) { status.textContent = "اطلب كود التحقق أولًا."; return; }
      const api = window.LAYAN_SUPABASE;
      if (!api?.verifyEmailOtp) { status.textContent = "التحقق بالكود غير جاهز حاليًا."; return; }
      otpVerifyButton.disabled = true;
      status.textContent = "جارٍ التحقق من الكود...";
      try {
        await api.verifyEmailOtp(pendingOtp.email, otpCode.value);
        if (mode === "signup") api.markNewAccountProfilePending?.();
        await syncEmailPreference();
        window.dispatchEvent(new CustomEvent("layan-auth-state-changed", { detail: { authenticated: true } }));
        updateAuthButton();
        const success = mode === "signup" ? "تم إنشاء الحساب وتسجيل الدخول بنجاح." : "تم التحقق وتسجيل الدخول بنجاح.";
        status.textContent = success;
        clearOtpFlow();
        window.setTimeout(() => {
          if (continueCompanyRegistration()) return;
          if (pendingAddOfferAfterAuth) {
            pendingAddOfferAfterAuth = false;
            authDialog.close();
            openDialog();
            setStatus("تم تأكيد بريدك الإلكتروني. أكمل بيانات إعلانك لإرساله إلى مراجعة الإدارة.");
            return;
          }
          const returnTo = new URLSearchParams(window.location.search).get("return");
          if (returnTo) {
            try {
              const target = new URL(returnTo, window.location.origin);
              if (target.origin === window.location.origin && target.pathname !== "/" && !/\/index\.html$/i.test(target.pathname)) {
                authDialog.close();
                window.location.assign(target.pathname + target.search + target.hash);
                return;
              }
            } catch (_) {}
          }
          authDialog.close();
          setStatus("أهلًا بك في أسيوط عقار. يمكنك الآن متابعة حسابك وإعلاناتك.");
        }, 450);
      } catch (error) {
        status.textContent = friendlyAuthError(error.message);
        otpVerifyButton.disabled = false;
      }
    }
    async function sendEmailOtp(resend = false) {
      const api = window.LAYAN_SUPABASE;
      if (!api?.requestEmailOtp) { status.textContent = "تسجيل الدخول بكود البريد غير جاهز حاليًا."; return; }
      const email = resend && pendingOtp ? pendingOtp.email : emailInput.value.trim().toLowerCase();
      if (!email) { status.textContent = "اكتب بريدك الإلكتروني أولًا."; emailInput.focus(); return; }
      if (!resend && !emailInput.checkValidity()) { status.textContent = "راجع صيغة البريد الإلكتروني وحاول مرة أخرى."; emailInput.focus(); return; }
      const options = resend && pendingOtp ? pendingOtp.options : { shouldCreateUser: mode === "signup" };
      const button = resend ? otpResendButton : submit;
      button.disabled = true;
      status.textContent = resend ? "جارٍ إرسال كود جديد..." : "جارٍ إرسال كود التحقق إلى بريدك...";
      try {
        await api.requestEmailOtp(email, options);
        pendingOtp = { email, options, mode };
        emailInput.readOnly = true;
        otpCodeField.hidden = false;
        otpCode.disabled = false;
        otpCode.focus();
        submit.hidden = true;
        otpVerifyButton.hidden = false;
        otpVerifyButton.disabled = false;
        otpResendButton.hidden = false;
        otpBackButton.hidden = false;
        toggle.hidden = true;
        status.textContent = "تم إرسال كود من 6 أرقام إلى بريدك. اكتب الكود لإكمال الدخول. إعادة الإرسال متاحة بعد دقيقة.";
        applyOtpCooldown();
      } catch (error) {
        status.textContent = friendlyAuthError(error.message);
        button.disabled = false;
      }
    }
    otpVerifyButton.addEventListener("click", finishOtpSignIn);
    otpResendButton.addEventListener("click", () => sendEmailOtp(true));
    otpBackButton.addEventListener("click", () => {
      clearOtpFlow();
      status.textContent = "يمكنك تعديل البريد الإلكتروني وطلب كود جديد.";
    });
    otpCode.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); finishOtpSignIn(); }
    });
    authDialog.addEventListener("close", () => {
      if (!window.LAYAN_SUPABASE?.isAuthenticated()) pendingAddOfferAfterAuth = false;
    });
    authDialog.querySelector("#closeAuthDialog").addEventListener("click", () => authDialog.close());
    authDialog.addEventListener("click", event => { if (event.target === authDialog) authDialog.close(); });
    authDialog.querySelector("#authForm").addEventListener("submit", async event => {
      event.preventDefault();
      if (pendingOtp) { await finishOtpSignIn(); return; }
      if (!event.currentTarget.reportValidity()) return;
      const api = window.LAYAN_SUPABASE;
      if (!api) { status.textContent = "الاتصال بقاعدة البيانات غير جاهز."; return; }
      const email = emailInput.value.trim().toLowerCase();
      submit.disabled = true;
      toggle.disabled = true;
      try {
        await sendEmailOtp(false);
      } catch (error) {
        status.textContent = friendlyAuthError(error.message);
      } finally {
        submit.disabled = false;
        toggle.disabled = false;
      }
    });
    authDialog.dataset.mode = "login";
    authDialog._setMode = value => { mode = value || "login"; paintMode(); };
    return authDialog;
  }

  function friendlyAuthError(message) {
    const text = String(message || "");
    if (/otp_expired|token has expired|invalid.*token|token.*invalid/i.test(text)) return "كود التحقق غير صحيح أو انتهت صلاحيته. اطلب كودًا جديدًا وحاول مرة أخرى.";
    if (/user not found|user does not exist|unable to find user/i.test(text)) return "هذا البريد غير مسجل. اختر «إنشاء حساب جديد» لإتمام التسجيل.";
    if (/already registered|User already registered/i.test(text)) return "هذا البريد مسجّل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد.";
    if (/Email not confirmed/i.test(text)) return "أكّد بريدك الإلكتروني من الرسالة التي وصلتك ثم سجّل الدخول.";
    if (/captcha_failed|captcha protection|captcha_token/i.test(text)) return "التسجيل متوقف بسبب إعداد CAPTCHA في خدمة المصادقة. يجب ضبط إعداد CAPTCHA في لوحة Supabase؛ ليست المشكلة في البريد أو كلمة المرور.";
    if (/redirect.*(allow|url)|not allowed.*redirect|invalid.*redirect/i.test(text)) return "رابط العودة بعد تأكيد البريد غير مسموح به في إعدادات Supabase Auth. أضف رابط منصة أسيوط عقار إلى قائمة Redirect URLs المسموح بها.";
    if (/rate limit|over_email_send_rate_limit/i.test(text)) return "تم تجاوز عدد محاولات الإرسال المسموح. انتظر قليلًا ثم حاول مرة أخرى.";
    if (/email_address_invalid|invalid email/i.test(text)) return "صيغة البريد الإلكتروني غير صحيحة. راجع كتابة البريد وحاول مرة أخرى.";
    if (/signup_disabled|signups not allowed/i.test(text)) return "إنشاء الحسابات متوقف حاليًا من إعدادات المنصة. يلزم تفعيل التسجيل في إعدادات Supabase Auth.";
    return text.length < 220 ? text : "تعذر إتمام العملية. راجع البريد الإلكتروني وحاول مجددًا.";
  }
  function updateAuthButton() {
    const button = $("loginBtn");
    const listingsLink = $("myListingsLink");
    const api = window.LAYAN_SUPABASE;
    if (!button || !api) return;
    const user = api.getUser();
    // Short, fixed-width label so the header never overflows with long e-mails; the address stays in the tooltip.
    button.textContent = user ? "تسجيل الخروج" : "تسجيل الدخول";
    button.title = user ? "مسجّل الدخول باسم " + (user.email || "حسابك") + " — اضغط لتسجيل الخروج" : "تسجيل الدخول بالبريد الإلكتروني وكود التحقق";
    button.setAttribute("aria-label", user ? "تسجيل الخروج من حساب " + (user.email || "") : "تسجيل الدخول بالبريد الإلكتروني وكود التحقق");
    if (listingsLink) listingsLink.hidden = !user;
  }
  window.addEventListener("layan:auth-ready", () => {
    updateAuthButton();
    setStatus("تم تأكيد بريدك الإلكتروني وتسجيل دخولك بنجاح. أهلًا بك في أسيوط عقار.");
  });
  window.addEventListener("layan-auth-state-changed", updateAuthButton);
  function openAuth(mode = "login") {
    const d = ensureAuthDialog();
    d._setMode(mode);
    if (!d.open) d.showModal();
  }
  // Used by the mascot and by links like "./?auth=signup" from other pages.
  window.AsyutOpenAuth = mode => openAuth(mode === "signup" ? "signup" : "login");
  {
    const authParam = new URLSearchParams(window.location.search).get("auth");
    if (authParam === "login" || authParam === "signup") window.setTimeout(() => openAuth(authParam), 0);
  }

  function continueCompanyRegistration() {
    if (sessionStorage.getItem("layanCompanyRegistrationPending") !== "1") return false;
    sessionStorage.removeItem("layanCompanyRegistrationPending");
    window.location.href = "./companies.html?resumeCompanyRegistration=1";
    return true;
  }

  let offers = [];
  let activeKind = "";
  const OFFERS_PER_PAGE = 12;
  let offersPage = 1;
  const FAVORITES_KEY = "asyutAqarFavoriteOffers";
  let activeDealKind = "";
  let activeRentalPeriodFilter = "";
  let selectedAccountType = "individual";
  let selectedPromotionDuration = 15;
  const LAYAN_PHONE = "201024334156";

  window.LAYAN_CATEGORY_MATCHES = (offer, category) => categoryMatches(offer, category);
  function categoryMatches(offer, category) {
    const normalize = (value) => String(value || "")
      .trim().toLowerCase()
      .replace(/[أإآ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/[\u064B-\u065F\u0670]/g, "");
    const text = normalize([
      offer.property_type, offer.title, offer.description
    ].filter(Boolean).join(" "));
    const has = (...words) => words.some((word) => text.includes(normalize(word)));
    if (category === "سكني") return has("سكن", "شقة", "شقق", "فيلا", "فلل", "عمارة", "برج", "دوبلكس", "استوديو", "تاون", "بنتهاوس", "residential");
    if (category === "تجاري") return has("تجار", "محل", "معرض", "مخزن", "مول", "كافيه", "مطعم", "مكتب تجاري", "commercial");
    if (category === "إداري") return has("اداري", "مكتب", "مقر", "مبني اداري", "office", "administrative");
    if (category === "طبي") return has("طبي", "عياده", "عيادات", "مركز طبي", "مستشفي", "medical", "clinic");
    if (category === "أراضي مطروحة للبناء") return has("أرض مطروحة للبناء", "أراضي مطروحة للبناء", "أرض بناء", "أراضي بناء");
    if (category === "أراضي التنازلات") return has("أرض تنازل", "أراضي التنازلات", "أرض للتنازل", "أراضي للتنازل");
    return false;
  }


  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const money = (v) =>
    num(v).toLocaleString("ar-EG-u-nu-latn", {
      maximumFractionDigits: 2
    }) + " ج.م";

  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);

  const offerCode = (offer) => {
    const id = String(offer?.id || "");
    return id
      ? "ASY-" + id.replace(/-/g, "").slice(0, 8).toUpperCase()
      : "قيد المراجعة";
  };

  function favoriteIds() { try { return new Set(JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]").map(String)); } catch (_) { return new Set(); } }
  async function toggleFavorite(id) {
    const ids=favoriteIds(), key=String(id), wasSaved=ids.has(key);
    wasSaved ? ids.delete(key) : ids.add(key);
    try{localStorage.setItem(FAVORITES_KEY,JSON.stringify([...ids]));}catch(_){}
    render();
    const api=window.LAYAN_SUPABASE;
    if(api?.isAuthenticated?.()){
      try { wasSaved ? await api.removeFavoriteOffer(key) : await api.addFavoriteOffer(key); }
      catch(error){ console.warn("تعذر مزامنة المفضلة مع الحساب:",error); }
    }
  }
  const COMPARE_KEY = "asyutAqarCompareOffers";
  function compareIds() { try { const v=JSON.parse(localStorage.getItem(COMPARE_KEY)||"[]"); return Array.isArray(v)?[...new Set(v.map(String))].slice(0,3):[]; } catch (_) { return []; } }
  function updateCompareTray() {
    const tray=$("compareTray"), count=$("compareTrayCount"), open=$("openCompareBtn"); if(!tray||!count||!open)return;
    let ids=compareIds(); const availableIds=ids.filter(id=>offers.some(offer=>String(offer.id)===id)); if(availableIds.length!==ids.length){ids=availableIds;localStorage.setItem(COMPARE_KEY,JSON.stringify(ids));} tray.hidden=ids.length===0; count.textContent=ids.length+" من 3 عقارات محددة"; open.disabled=ids.length<2;
    document.querySelectorAll("[data-compare-id]").forEach(button=>{const yes=ids.includes(String(button.dataset.compareId));button.classList.toggle("is-compared",yes);button.setAttribute("aria-pressed",String(yes));button.textContent=yes?"✓ تمت الإضافة":"＋ قارن";});
  }
  function toggleCompare(id) {
    const key=String(id),ids=compareIds();
    if(ids.includes(key)) localStorage.setItem(COMPARE_KEY,JSON.stringify(ids.filter(x=>x!==key)));
    else { if(ids.length>=3){setStatus("يمكنك مقارنة 3 عقارات فقط. أزل أحد الاختيارات أولًا.");return;} localStorage.setItem(COMPARE_KEY,JSON.stringify([...ids,key]));setStatus("تمت إضافة العقار للمقارنة."); }
    updateCompareTray();
  }
  function compareValue(value,kind) {
    if(value===null||value===undefined||value==="")return "غير متاح";
    if(kind==="money")return Number(value)>0?money(value):"غير محدد";
    if(kind==="area")return Number(value)>0?Number(value).toLocaleString("ar-EG-u-nu-latn")+" م²":"غير متاح";
    if(kind==="count")return Number(value)>0?Number(value).toLocaleString("ar-EG-u-nu-latn"):"غير متاح";
    return esc(value);
  }
  function openPropertyComparison() {
    const selected=compareIds().map(id=>offers.find(o=>String(o.id)===id)).filter(Boolean); if(selected.length<2)return;
    const samePurpose = selected.every(o => normalizeListingPurpose(o.listing_purpose) === normalizeListingPurpose(selected[0].listing_purpose));
    const comparisonPurpose = normalizeListingPurpose(selected[0].listing_purpose);
    const rows=[["نوع المعاملة",o=>compareValue(normalizeListingPurpose(o.listing_purpose))],["نوع العقار",o=>compareValue(o.property_type)],["المدينة / المركز",o=>compareValue(o.city)],["الحي / المنطقة",o=>compareValue(o.area)],["القيمة المعلنة",o=>o.price_on_request ? (normalizeListingPurpose(o.listing_purpose) === "استبدال" ? "فرق السعر عند التواصل" : "السعر عند التواصل") : compareValue(o.total_price,"money")],["المساحة",o=>compareValue(o.area_m2,"area")],["غرف النوم",o=>showsBedrooms(o)?compareValue(o.bedrooms,"count"):"—"],["الحمامات",o=>kindOf(o.property_type)==="building"?"—":compareValue(o.bathrooms,"count")]];
    if (samePurpose && comparisonPurpose === "تنازل") rows.push(["المقدم عند التعاقد",o=>compareValue(o.down_payment,"money")],["إجمالي المدفوع (شامل المقدم)",o=>compareValue(o.paid_amount,"money")],["المبلغ المتبقي",o=>compareValue(o.remaining_amount,"money")],["القسط الشهري",o=>compareValue(o.monthly_installment,"money")],["رسوم التنازل",o=>compareValue(o.assignment_fee,"money")]);
    rows.push(["المطور / الشركة",o=>compareValue(o.developer_name)],["كود الإعلان",o=>compareValue(offerCode(o))]);
    const wrap=$("compareTableWrap"); if(!wrap)return;
    const head="<table class=compare-table><thead><tr><th>بيانات المقارنة</th>"+selected.map(o=>"<th><div class=compare-property-head><strong>"+esc(o.title)+"</strong><small>"+esc(offerCode(o))+"</small><button type=button data-remove-compare="+esc(o.id)+">إزالة</button></div></th>").join("")+"</tr></thead><tbody>";
    const body=rows.map(r=>"<tr><th scope=row>"+r[0]+"</th>"+selected.map(o=>"<td>"+r[1](o)+"</td>").join("")+"</tr>").join("");
    const tail="<tr><th>تفاصيل الإعلان</th>"+selected.map(o=>"<td><button type=button class=compare-details-btn data-open-compare-offer="+esc(o.id)+">عرض التفاصيل</button></td>").join("")+"</tr></tbody></table>";
    wrap.innerHTML=head+body+tail; const dialog=$("compareDialog"); if(dialog&&!dialog.open)dialog.showModal();
  }
  function renderPagination(total) {
    const box = $("offersPagination");
    if (!box) return;
    const pages = Math.max(1, Math.ceil(total / OFFERS_PER_PAGE));
    offersPage = Math.min(Math.max(1, offersPage), pages);
    box.hidden = isHomePreview || total <= OFFERS_PER_PAGE;
    if (box.hidden) { box.replaceChildren(); return; }
    const visiblePages = pages <= 7
      ? Array.from({ length: pages }, (_, index) => index + 1)
      : [...new Set([1, offersPage - 1, offersPage, offersPage + 1, pages])].filter(page => page >= 1 && page <= pages).sort((a, b) => a - b);
    let previous = 0;
    const pageMarkup = visiblePages.map(page => {
      const gap = previous && page - previous > 1 ? '<span class="pagination-ellipsis" aria-hidden="true">…</span>' : '';
      previous = page;
      return gap + '<button type="button" class="pagination-page' + (page === offersPage ? ' is-current' : '') +
        '" data-page-number="' + page + '" aria-label="الصفحة ' + page + '"' +
        (page === offersPage ? ' aria-current="page"' : '') + '>' + page + '</button>';
    }).join("");
    box.innerHTML =
      '<button type="button" class="pagination-prev" data-page-nav="prev" ' + (offersPage === 1 ? 'disabled' : '') + '>السابق</button>' +
      '<div class="pagination-pages" aria-label="اختيار صفحة">' + pageMarkup + '</div>' +
      '<span class="pagination-status">صفحة ' + offersPage + ' من ' + pages + '</span>' +
      '<button type="button" class="pagination-next" data-page-nav="next" ' + (offersPage === pages ? 'disabled' : '') + '>عرض الإعلانات التالية ←</button>';
  }

  function setStatus(message) {
    const text = String(message || "");
    const isBusy = /^جارٍ/.test(text.trim());
    [statusBox, formStatusBox].filter(Boolean).forEach(box => {
      box.textContent = text;
      box.setAttribute("aria-busy", isBusy ? "true" : "false");
    });
    if (formStatusBox) {
      formStatusBox.dataset.state = isBusy ? "busy" : text ? "message" : "idle";
      formStatusBox.closest(".lf-submit-dock")?.classList.toggle("has-status", Boolean(text));
    }
  }

  function normalize(row = {}) {
    let images = row.image_urls || [];

    if (typeof images === "string") {
      try {
        images = JSON.parse(images);
      } catch {
        images = [];
      }
    }

    if (!Array.isArray(images)) images = [];
    const illustrativeImages = {
      "شقة سكنية عصرية": "assets/layan-property-9.svg",
      "شقة داخل كمبوند": "assets/layan-property-10.svg",
      "شقة فرصة للتنازل": "assets/layan-property-11.svg"
    };
    if (!images.length && illustrativeImages[row.title]) {
      images = [illustrativeImages[row.title]];
    }

    const paid = num(row.paid_amount);
    const discount = num(row.discount_amount);

    return {
      ...row,
      title: row.title || "عرض عقاري",
      listing_purpose: normalizeListingPurpose(row.listing_purpose),
      land_ownership_authority: row.land_ownership_authority || "",
      land_permit_details: row.land_permit_details || "",
      land_utilities: row.land_utilities || "",
      land_zoning: row.land_zoning || "",
      city: row.city || "",
      area: row.area || "",
      area_m2: num(row.area_m2),
      area_details: row.area_details || "",
      bedrooms: num(row.bedrooms),
      bedrooms_details: row.bedrooms_details || "",
      price_details: row.price_details || "",
      video_url: row.video_url || "",
      bathrooms: num(row.bathrooms),
      monthly_installment: num(row.monthly_installment),
      property_type: row.property_type || "شقة",
      price_on_request: row.price_on_request === true,
      total_price: num(row.total_price),
      down_payment: num(row.down_payment),
      paid_amount: paid,
      remaining_amount: num(row.remaining_amount ?? row.remaining_installments),
      assignment_fee: num(row.assignment_fee ?? row.transfer_fee),
      assignment_fee_percentage: num(row.assignment_fee_percentage ?? row.transfer_fee_percentage),
      discount_amount: discount,
      description: row.description || "",
      developer_name: row.developer_name || "",
      image_urls: images.filter(
        (url) => typeof url === "string" && (/^https?:\/\//i.test(url) || /^assets\//i.test(url))
      ),
      status: row.status || "pending"
    };
  }

  function updateAreaFilter() {
    const assiutCenters = ["مدينة أسيوط", "أسيوط الجديدة", "ديروط", "القوصية", "منفلوط", "أبنوب", "الفتح", "ساحل سليم", "البداري", "أبو تيج", "صدفا", "الغنايم"];
    const scope = regionFilter?.value || "assiut";
    const scopedOffers = offers.filter(o => scope === "outside"
      ? String(o.governorate || "أسيوط").trim() !== "أسيوط"
      : String(o.governorate || "أسيوط").trim() === "أسيوط");
    if (cityFilter) {
      const previousCity = cityFilter.value;
      const cities = [...new Set([...(scope === "assiut" ? assiutCenters : []), ...scopedOffers.map(o => String(o.city || "").trim()).filter(Boolean)])];
      cityFilter.innerHTML = '<option value="">' + (scope === "assiut" ? "كل مدن ومراكز أسيوط" : "كل المدن خارج أسيوط") + '</option>' + cities.map(city => '<option value="' + esc(city) + '">' + esc(city) + '</option>').join("");
      if (cities.includes(previousCity)) cityFilter.value = previousCity;
    }
    if (areaFilter) {
      const previousArea = areaFilter.value;
      const areas = [...new Set([...(scope === "assiut" ? ["الهضبة"] : []), ...scopedOffers.map(o => String(o.area || "").trim()).filter(Boolean)])].sort((a,b) => a.localeCompare(b,"ar"));
      areaFilter.innerHTML = '<option value="">كل الأحياء والمناطق</option>' + areas.map(area => '<option value="' + esc(area) + '">' + esc(area) + '</option>').join("");
      if (areas.includes(previousArea)) areaFilter.value = previousArea;
    }
    const areaHints = $("asyut-neighborhoods");
    if (areaHints) {
      const areas = [...new Set(["الهضبة", ...offers.filter(o => String(o.governorate || "أسيوط").trim() === "أسيوط").map(o => String(o.area || "").trim()).filter(Boolean)])].sort((a,b) => a.localeCompare(b,"ar"));
      areaHints.innerHTML = areas.map(area => '<option value="' + esc(area) + '"></option>').join("");
    }
    const notice = $("regionScopeNotice");
    if (notice) notice.hidden = scope !== "outside";
  }

  function render() {
    if (!grid) {
      console.error("ASYUT AQAR: العنصر offersGrid غير موجود في index.html");
      return;
    }

    const normalizeSearch = (value) => String(value || "")
      .trim().toLowerCase()
      .replace(/[أإآ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/^مدينه\s+/, "")
      .replace(/[\u064B-\u065F\u0670]/g, "")
      .replace(/[ـ]/g, "")
      .replace(/\s+/g, " ");
    const search = normalizeSearch($("searchInput")?.value || "");
    const type = normalizeSearch($("typeFilter")?.value || "");
    const purpose = normalizeSearch($("purposeFilter")?.value || "");
    const city = normalizeSearch(cityFilter?.value || "");
    const area = normalizeSearch(areaFilter?.value || "");
    const region = regionFilter?.value || "assiut";
    const totalPriceMaxRaw = $("totalPriceMaxFilter")?.value ?? "";
    const downPaymentMaxRaw = $("downPaymentMaxFilter")?.value ?? "";
    const monthlyMaxRaw = $("monthlyMaxFilter")?.value ?? "";
    const minBedroomsRaw = $("minBedroomsFilter")?.value ?? "";
    const dealKind = activeDealKind;
    const totalPriceMax = totalPriceMaxRaw.trim() === "" ? null : num(totalPriceMaxRaw);
    const downPaymentMax = downPaymentMaxRaw.trim() === "" ? null : num(downPaymentMaxRaw);
    const monthlyMax = monthlyMaxRaw.trim() === "" ? null : num(monthlyMaxRaw);
    const minBedrooms = minBedroomsRaw.trim() === "" ? null : num(minBedroomsRaw);
    const sort = $("sortFilter")?.value || "newest";
    const companyQuery = normalizeSearch($("companySearchInput")?.value || "");
    // Advertiser page (advertiser.html?id=<owner>&name=<advertiser name>) shows one advertiser's listings only:
    // same account AND same advertiser name, so one account posting for several companies gets a page per company.
    const pageParams = new URLSearchParams(window.location.search);
    const rentalPeriodFilter = normalizeSearch(activeRentalPeriodFilter);
    const ownerFilter = String(pageParams.get("id") || "").trim();
    const brandFilter = window.LAYAN_BRAND_KEY(pageParams.get("name") || "");
    const onAdvertiserPage = document.body.classList.contains("page-advertiser");

    const filtered = offers.filter((o) => {
      if (onAdvertiserPage && String(o.owner_id || "") !== ownerFilter) return false;
      if (onAdvertiserPage && brandFilter && window.LAYAN_BRAND_KEY(window.LAYAN_ADVERTISER_NAME(o)) !== brandFilter) return false;
      const text = [
        o.title, o.city, o.area, o.property_type,
        o.description, o.developer_name
      ].join(" ");
      const normalizedText = normalizeSearch(text);

      const isAssiutOffer = normalizeSearch(o.governorate || "أسيوط") === normalizeSearch("أسيوط");
      return (region === "outside" ? !isAssiutOffer : isAssiutOffer) &&
        (!search || normalizedText.includes(search)) &&
        (!companyQuery || normalizeSearch(o.developer_name).includes(companyQuery)) &&
        (!type || normalizeSearch(o.property_type) === type) &&
        (!purpose || normalizeSearch(o.listing_purpose) === purpose) &&
        (!city || normalizeSearch(o.city) === city) &&
        (!area || normalizeSearch(o.area) === area) &&
        (!rentalPeriodFilter || (normalizeSearch(o.listing_purpose) === "ايجار" && normalizeSearch(o.rental_period) === rentalPeriodFilter)) &&
        (totalPriceMax === null || (!o.price_on_request && num(o.total_price) <= totalPriceMax)) &&
        (purpose === "تنازل" ? (downPaymentMax === null || num(o.down_payment) <= downPaymentMax) : true) &&
        (purpose === "تنازل" ? (monthlyMax === null || (num(o.monthly_installment) > 0 && num(o.monthly_installment) <= monthlyMax)) : true) &&
        (minBedrooms === null || num(o.bedrooms) >= minBedrooms) &&
        (!activeKind || categoryMatches(o, activeKind)) && (!dealKind || normalizeSearch(o.listing_purpose) === normalizeSearch(dealKind));
    });

    window.LAYAN_FILTERED_PROPERTY_OFFERS = filtered;
    window.dispatchEvent(new CustomEvent("layan-offers-rendered", { detail: { offers: filtered } }));

    filtered.sort((a, b) => {
      const aFeatured = a.is_featured && (!a.featured_until || new Date(a.featured_until) > new Date());
      const bFeatured = b.is_featured && (!b.featured_until || new Date(b.featured_until) > new Date());
      const featuredOrder = Number(bFeatured) - Number(aFeatured);

      // Default order: currently featured offers first in the administrator's
      // manual order; all remaining offers newest first. Unfeatured rows also
      // receive a placement rank, so rank must never override their date order.
      if (sort === "newest") {
        // The active admin placement rank is the public default order for every
        // listing in this page, not only the listings carrying a featured badge.
        // Unplaced/expired rows already follow active placements in newest-first order.
        const aAdminRank = Number(a.__content_placement_rank);
        const bAdminRank = Number(b.__content_placement_rank);
        if (Number.isFinite(aAdminRank) && Number.isFinite(bAdminRank) && aAdminRank !== bAdminRank) {
          return aAdminRank - bAdminRank;
        }
        // Compatibility fallback for environments where the placement helper is unavailable.
        if (featuredOrder) return featuredOrder;
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      }

      if (featuredOrder) return featuredOrder;
      if (sort === "price-asc" || sort === "price-desc") {
        const aUnknownPrice = a.price_on_request || num(a.total_price) <= 1;
        const bUnknownPrice = b.price_on_request || num(b.total_price) <= 1;
        if (aUnknownPrice !== bUnknownPrice) return aUnknownPrice ? 1 : -1;
        const difference = num(a.total_price) - num(b.total_price);
        return sort === "price-asc" ? difference : -difference;
      }
      if (sort === "paid-asc") return num(a.paid_amount || a.down_payment) - num(b.paid_amount || b.down_payment);
      if (sort === "monthly-asc") {
        const av = num(a.monthly_installment), bv = num(b.monthly_installment);
        if (!av && bv) return 1;
        if (av && !bv) return -1;
        return av - bv;
      }
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });

    const resultsSummary = $("resultsSummary");
    if (resultsSummary) {
      const activeFilters = Boolean((regionFilter && region !== "assiut") || search || companyQuery || type || purpose || city || area || rentalPeriodFilter || totalPriceMaxRaw.trim() || downPaymentMaxRaw.trim() || monthlyMaxRaw.trim() || minBedroomsRaw.trim() || activeKind || activeDealKind);
      resultsSummary.replaceChildren();
      const count = document.createElement("strong");
      count.textContent = String(filtered.length);
      const label = document.createElement("span");
      label.textContent = filtered.length === 1 ? "عرض متاح" : "عروض متاحة";
      const reset = $("resetFiltersBtn");
      if (reset) reset.hidden = !activeFilters;
      resultsSummary.append(count, label);
    }

    if (!filtered.length) {
      if (resultsSummary && !isHomePreview) resultsSummary.textContent = "لا توجد إعلانات مطابقة للفلاتر الحالية";
      renderPagination(0);
      grid.innerHTML = `
        <div class="empty-state">
          <h3>لا توجد عروض منشورة حاليًا</h3>
          <p>يمكنك تعديل البحث أو العودة لاحقًا.</p>
        </div>`;
      return;
    }

    const pages=Math.max(1,Math.ceil(filtered.length/OFFERS_PER_PAGE));
    offersPage=Math.min(Math.max(1,offersPage),pages);
    const pageStart = (offersPage - 1) * OFFERS_PER_PAGE;
    const pageRows = filtered.slice(pageStart, pageStart + OFFERS_PER_PAGE);
    renderPagination(filtered.length);
    if (resultsSummary && !isHomePreview) {
      const firstVisible = filtered.length ? pageStart + 1 : 0;
      const lastVisible = pageStart + pageRows.length;
      resultsSummary.textContent = "بتعرض الإعلانات " + firstVisible + "–" + lastVisible + " من إجمالي " + filtered.length + " إعلان";
    }
    const favorites=favoriteIds();
    updateCompareTray();
    grid.innerHTML = pageRows.map((o) => {
      const image = o.image_urls[0];
      const favorite = favorites.has(String(o.id));
      const purposeText = normalizeListingPurpose(o.listing_purpose);
      const isAssignment = purposeText === "تنازل";
      const isExchange = purposeText === "استبدال";
      const isFeatured = o.is_featured && (!o.featured_until || new Date(o.featured_until) > new Date());
      const photoCount = o.image_urls.length;
      const rentPeriod = ["يومي", "شهري", "سنوي"].includes(o.rental_period) ? o.rental_period : "شهري";
      const priceLabel = purposeText === "إيجار" ? "الإيجار " + rentPeriod + " المعلن" :
        purposeText === "تنازل" ? "القيمة المعلنة للتنازل" :
        purposeText === "استبدال" ? "فرق السعر المطلوب للاستبدال" :
        purposeText === "بيع" ? "سعر البيع المعلن" : "السعر المعلن";

      const typeText = String(o.property_type || "عقار");
      const dealLabel = purposeText === "غير محدد" ? typeText + " · نوع المعاملة غير محدد" :
        purposeText === "استبدال" ? typeText + " للاستبدال" :
        /تنازل/.test(typeText) ? typeText
        : purposeText === "إيجار" ? typeText + " للإيجار"
        : purposeText === "تنازل" ? typeText + " للتنازل"
        : typeText + " للبيع";
      const isRent = purposeText === "إيجار";
      const advertiser = String(o.contact_name || o.developer_name || "").trim() || "معلن على أسيوط عقار";
      const isCompany = Boolean(o.company_ad_id || o.trust_badge === "company" || /شركة|مكتب|للتطوير|العقارية/.test(advertiser));
      const initial = advertiser.replace(/^(ال)/, "").trim().charAt(0) || "أ";
      const isWholeBuilding = kindOf(o.property_type) === "building";
      const specs = [
        o.area_m2 ? `${esc(o.area_m2)} م²` : "",
        o.area_details ? esc(o.area_details) : "",
        o.bedrooms && showsBedrooms(o) ? `${esc(o.bedrooms)} ${Number(o.bedrooms) === 2 ? "غرفتان" : "غرف"}` : "",
        o.bedrooms_details && showsBedrooms(o) ? esc(o.bedrooms_details) : "",
        o.bathrooms && !["land", "project", "building"].includes(kindOf(o.property_type)) ? `${esc(o.bathrooms)} حمام` : "",
        isWholeBuilding && o.building_floors ? `${esc(o.building_floors)} دور` : "",
        isWholeBuilding && o.building_units_count ? `${esc(o.building_units_count)} وحدة إجمالًا` : "",
        isWholeBuilding && o.building_available_units_count != null ? `${esc(o.building_available_units_count)} وحدة متاحة` : ""
      ].filter(Boolean);
      const money2 = value => num(value) > 1 ? Math.round(num(value)).toLocaleString("en-US") + " ج.م" : "السعر غير معلن";
      const finance = isAssignment ? [
        num(o.down_payment) > 0 ? `<span>مقدم عند التعاقد <b>${money2(o.down_payment)}</b></span>` : "",
        num(o.paid_amount) > 0 ? `<span>إجمالي المدفوع (شامل المقدم) <b>${money2(o.paid_amount)}</b></span>` : "",
        num(o.remaining_amount) > 0 ? `<span>متبقي <b>${money2(o.remaining_amount)}</b></span>` : "",
        num(o.monthly_installment) > 0 ? `<span>قسط <b>${money2(o.monthly_installment)}</b>/شهر</span>` : "",
        num(o.remaining_installments) > 0 ? `<span>أقساط متبقية <b>${esc(o.remaining_installments)}</b></span>` : "",
        num(o.assignment_fee) > 0 ? `<span>رسوم التنازل <b>${money2(o.assignment_fee)}</b></span>` : ""
      ].filter(Boolean) : [];
      const detailsHref = "./property.html?id=" + encodeURIComponent(String(o.id));
      const advertiserHref = o.owner_id ? "./advertiser.html?id=" + encodeURIComponent(String(o.owner_id)) + (String(o.contact_name || o.developer_name || "").trim() ? "&name=" + encodeURIComponent(window.LAYAN_ADVERTISER_NAME(o)) : "") : "";

      return `
        <article class="offer-card listing-card${isFeatured ? " is-featured" : ""}" data-listing-id="${esc(o.id)}">
          <div class="offer-card-media">
            <a href="${detailsHref}" class="offer-media-link" tabindex="-1" aria-hidden="true">${
              image
                ? `<img class="offer-image" src="${esc(image)}" alt="${esc(o.title)}" loading="lazy" decoding="async">`
                : `<div class="offer-image offer-image-placeholder"><span>ASYUT AQAR</span><small>لا توجد صور بعد</small></div>`
            }</a>
            <span class="listing-deal-label">${esc(dealLabel)}</span>
            ${isFeatured ? '<span class="listing-featured">★ مميز</span>' : ""}
            <button type="button" class="favorite-button listing-heart ${favorite ? "is-favorite" : ""}" data-favorite-id="${esc(o.id)}" aria-pressed="${favorite}" aria-label="${favorite ? "إزالة من المفضلة" : "حفظ في المفضلة"}">${favorite ? "♥" : "♡"}</button>
            ${photoCount > 1 ? `<span class="offer-photo-count">▧ ${photoCount}</span>` : ""}
            <button type="button" class="compare-card-button listing-compare" data-compare-id="${esc(o.id)}" aria-pressed="false" title="أضف للمقارنة">＋ قارن</button>
          </div>
          <div class="offer-card-content">
            <div class="listing-head">
              <h3><a href="${detailsHref}">${esc(o.title)}</a></h3>
              <strong class="listing-price" aria-label="${priceLabel}">${o.price_on_request ? (isExchange ? "فرق السعر عند التواصل" : "السعر عند التواصل") : money2(o.total_price)}${!o.price_on_request && isRent ? " / " + rentPeriod : ""}</strong>
            </div>
            ${o.price_details ? `<p class="listing-price-details">${esc(o.price_details)}</p>` : ""}
            <p class="offer-location"><span aria-hidden="true">⌖</span> ${esc([normalizeSearch(o.governorate || "أسيوط") !== normalizeSearch("أسيوط") ? o.governorate : "", o.city, o.area].filter(Boolean).join("، ") || "أسيوط")}</p>
            ${specs.length ? `<p class="listing-specs">${specs.join(" <i>•</i> ")}</p>` : ""}
            ${finance.length ? `<p class="listing-finance">${finance.join("")}</p>` : ""}
            <p class="listing-meta"><span>${esc(offerCode(o))}</span><span>${postedAgo(o.created_at)}</span>${trustBadge(o)}</p>
            <div class="listing-footer">
              <div class="listing-advertiser">
                <span class="listing-avatar${isCompany ? " is-company" : ""}" aria-hidden="true"${o.owner_id ? ` data-owner-avatar="${esc(o.owner_id)}" data-brand="${esc(window.LAYAN_ADVERTISER_NAME(o))}"` : ""}>${isCompany ? "▦" : esc(initial)}</span>
                <div><b>${esc(advertiser)}</b>${advertiserHref ? `<a href="${advertiserHref}">كل إعلانات المعلن</a>` : ""}</div>
              </div>
              <div class="listing-actions">
                <a class="details-button" href="${detailsHref}">عرض التفاصيل</a>
              </div>
            </div>
          </div>
        </article>`;
    }).join("");
    updateCompareTray();
  }

  function updateAccountForm() {
    const select = $("accountTypeSelect");
    const companyField = $("companyNameField");
    const companyInput = $("companyNameInput");
    if (select) select.value = selectedAccountType;
    if (companyField) companyField.hidden = selectedAccountType !== "company";
    if (companyInput) {
      companyInput.required = selectedAccountType === "company";
      if (selectedAccountType !== "company") companyInput.value = "";
    }
    const guest = !window.LAYAN_SUPABASE?.isAuthenticated?.();
    const contactName = form?.querySelector('[name="contact_name"]');
    const contactPhone = form?.querySelector('[name="contact_phone"]');
    if (contactName) contactName.required = guest;
    if (contactPhone) contactPhone.required = guest;
  }

  function updatePromotionNote() {
    const plan = $("promotionPlanSelect")?.value || "standard";
    const note = $("promotionPlanNote");
    if (!note) return;
    const contact = '<a href="https://wa.me/201024334156?text=%D8%A3%D8%B1%D8%BA%D8%A8%20%D9%81%D9%8A%20%D9%85%D8%B9%D8%B1%D9%81%D8%A9%20%D8%AA%D9%81%D8%A7%D8%B5%D9%8A%D9%84%20%D9%88%D8%B3%D8%B9%D8%B1%20%D8%A5%D8%B9%D9%84%D8%A7%D9%86%20%D8%A3%D8%B3%D9%8A%D9%88%D8%B7%20%D8%B9%D9%82%D8%A7%D8%B1" target="_blank" rel="noopener noreferrer">اسأل إدارة أسيوط عقار عبر واتساب</a>';
    if (plan === "featured_15" || plan === "featured_30") note.innerHTML = "طلب التمييز اختياري. المميزات والمدة والسعر النهائي يتم تأكيدها عبر واتساب قبل أي اتفاق. " + contact;
    else note.innerHTML = "الإعلان العقاري العادي مجاني. وأي خدمة تسويق أو متابعة بالنيابة عنك يتم الاتفاق على مقابلها أو عمولتها مسبقًا. " + contact;
  }

  function renderCompanies() {
    const companyGrid = $("companyGrid");
    if (!companyGrid) return;
    const query = ($("companySearchInput")?.value || "").trim().toLowerCase();
    const groups = new Map();

    offers.filter(o => o.developer_name && String(o.developer_name).trim()).forEach(o => {
      const name = String(o.developer_name).trim();
      // New company ads are grouped by their database ID; older listings remain discoverable by company name.
      const key = o.company_ad_id ? "ad:" + o.company_ad_id : "legacy:" + name.toLocaleLowerCase();
      if (!groups.has(key)) groups.set(key, {name, id: o.company_ad_id || null, properties: []});
      groups.get(key).properties.push(o);
    });

    const found = [...groups.values()].filter(c => !query || c.name.toLowerCase().includes(query));
    companyGrid.innerHTML = found.length ? found.map(c => {
      const propertyRows = c.properties.slice(0, 6).map(o => `
        <li class="company-property">
          <span class="company-property-type">${esc(o.property_type || "عقار")}</span>
          <strong>${esc(o.title || "عرض عقاري")}</strong>
          <span>${esc([o.city, o.area].filter(Boolean).join("، ") || "أسيوط")}</span>
          <b>${o.price_on_request ? (o.listing_purpose === "استبدال" ? "فرق السعر عند التواصل" : "السعر عند التواصل") : money(o.total_price)}</b>
        </li>`).join("");
      const countLabel = c.id
        ? `${c.properties.length} عقار منشور ضمن إعلان الشركة`
        : `${c.properties.length} عقار مرتبط باسم الشركة`;
      return `
        <article class="company-card">
          <div class="company-card-heading"><h3>${esc(c.name)}</h3><span class="company-count">${c.properties.length}</span></div>
          <p>${countLabel}</p>
          <ul class="company-property-list">${propertyRows}</ul>
          <button class="btn btn-outline-dark" type="button" data-company-name="${esc(c.name)}">عرض التفاصيل في قائمة العروض</button>
        </article>`;
    }).join("") : `<p class="company-empty">${query ? "لا توجد شركة بهذا الاسم ضمن العروض المنشورة حاليًا." : "ستظهر الشركات هنا بعد نشر عروضها وموافقة الإدارة."}</p>`;
  }

  function openDialog() {
    updateAccountForm();
    updatePromotionNote();
    if (!dialog) {
      setStatus("نموذج الإضافة غير موجود في الصفحة.");
      return;
    }
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function closeDialog() {
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
  }

  function showDetails(o) {
    let d = $("detailsDialog");

    if (!d) {
      d = document.createElement("dialog");
      d.id = "detailsDialog";
      d.className = "details-dialog";
      d.innerHTML = `
        <div class="details-dialog-header">
          <h2>تفاصيل الوحدة</h2>
          <button id="closeDetailsDialog" type="button" aria-label="إغلاق التفاصيل">×</button>
        </div>
        <div id="detailsContent"></div>`;
      document.body.appendChild(d);
      $("closeDetailsDialog").addEventListener("click", () => {
        if (typeof d.close === "function") d.close();
        else d.removeAttribute("open");
      });
      d.addEventListener("click", (event) => {
        if (event.target === d) {
          if (typeof d.close === "function") d.close();
          else d.removeAttribute("open");
        }
      });
      d.addEventListener("close", () => {
        const current = new URL(window.location.href);
        if (current.searchParams.has("offer")) {
          current.searchParams.delete("offer");
          window.history.replaceState({}, "", current.pathname + current.search + current.hash);
        }
      });
    }

    const content = $("detailsContent");
    const galleryImages = Array.isArray(o.image_urls) ? o.image_urls.filter(Boolean) : [];
    const purposeText = normalizeListingPurpose(o.listing_purpose);
    const isAssignment = purposeText === "تنازل";
    const isExchange = purposeText === "استبدال";
    const isRent = purposeText === "إيجار";
    const rentalPeriod = ["يومي", "شهري", "سنوي"].includes(o.rental_period) ? o.rental_period : "شهري";
    const rentalUnit = isRent ? (rentalPeriod === "يومي" ? " / يوم" : rentalPeriod === "سنوي" ? " / سنة" : " / شهر") : "";
    const displayedPriceLabel = isRent ? "الإيجار " + rentalPeriod + " المعلن" : isAssignment ? "القيمة المعلنة للتنازل" : isExchange ? "فرق السعر المطلوب للاستبدال" : purposeText === "بيع" ? "سعر البيع المعلن" : "السعر المعلن";
    const galleryMarkup = galleryImages.length
      ? `
        <div class="details-gallery" aria-label="معرض صور الوحدة">
          <div class="details-gallery-main">
            <button type="button" class="gallery-arrow gallery-prev" aria-label="الصورة السابقة" ${galleryImages.length < 2 ? "hidden" : ""}>‹</button>
            <img id="detailsMainImage" class="details-image" src="${esc(galleryImages[0])}" alt="${esc(o.title)} — صورة 1">
            <button type="button" class="gallery-arrow gallery-next" aria-label="الصورة التالية" ${galleryImages.length < 2 ? "hidden" : ""}>›</button>
            <span class="gallery-counter" id="galleryCounter">1 / ${galleryImages.length}</span>
          </div>
          ${galleryImages.length > 1 ? `<div class="details-thumbnails">${galleryImages.map((url,index)=>`<button type="button" class="details-thumb ${index===0?"active":""}" data-gallery-index="${index}" aria-label="عرض الصورة ${index+1}" aria-pressed="${index===0?"true":"false"}"><img src="${esc(url)}" alt=""></button>`).join("")}</div>` : ""}
        </div>`
      : `<div class="offer-image offer-image-placeholder details-placeholder">ASYUT AQAR</div>`;

    content.innerHTML = `
      ${galleryMarkup}
      <span class="offer-type">${esc(o.property_type)}</span>
      <h2>${esc(o.title)}</h2>
      <p class="offer-code">كود الإعلان: <strong>${esc(offerCode(o))}</strong></p>
      <div class="details-price-highlight" aria-label="القيمة المعلنة">
        <div><span>${displayedPriceLabel}</span><strong>${o.price_on_request ? (isExchange ? "فرق السعر عند التواصل" : "السعر عند التواصل") : money(o.total_price) + rentalUnit}</strong></div>
        ${isAssignment ? `
          ${num(o.down_payment) > 0 ? `<div><span>المقدم عند التعاقد</span><strong>${money(o.down_payment)}</strong></div>` : ""}
          ${num(o.paid_amount) > 0 ? `<div><span>إجمالي المدفوع</span><strong>${money(o.paid_amount)}</strong></div>` : ""}
          ${num(o.remaining_amount) > 0 ? `<div><span>المتبقي</span><strong>${money(o.remaining_amount)}</strong></div>` : ""}
          ${num(o.remaining_installments) > 0 ? `<div><span>عدد الأقساط المتبقية</span><strong>${esc(o.remaining_installments)}</strong></div>` : ""}
        ` : ""}
      </div>
      <div class="details-info">
        <p><span>المدينة / المركز</span><strong>${esc(o.city || "أسيوط")}</strong></p>
        <p><span>المنطقة</span><strong>${esc(o.area || "غير محدد")}</strong></p>
        ${o.latitude != null && o.longitude != null ? `<p><span>موقع العقار</span><strong><a href="https://www.google.com/maps?q=${encodeURIComponent(Number(o.latitude)+","+Number(o.longitude))}" target="_blank" rel="noopener noreferrer">فتح الموقع على الخريطة</a></strong></p>` : ""}
        ${o.developer_name ? `<p><span>المطور العقاري</span><strong>${esc(o.developer_name)}</strong></p>` : ""}
        ${o.project_name ? `<p><span>المشروع / الكمبوند</span><strong>${esc(o.project_name)}</strong></p>` : ""}
        ${o.land_ownership_authority ? `<p><span>جهة الولاية / التخصيص</span><strong>${esc(o.land_ownership_authority)}</strong></p>` : ""}
        ${o.land_permit_details ? `<p><span>اشتراطات البناء</span><strong>${esc(o.land_permit_details)}</strong></p>` : ""}
        ${o.land_utilities ? `<p><span>المرافق</span><strong>${esc(o.land_utilities)}</strong></p>` : ""}
        ${o.land_zoning ? `<p><span>استخدام الأرض</span><strong>${esc(o.land_zoning)}</strong></p>` : ""}
        ${o.area_m2 ? `<p><span>المساحة</span><strong>${esc(o.area_m2)} م²</strong></p>` : ""}
        ${o.area_details ? `<p><span>تفاصيل المساحة</span><strong>${esc(o.area_details)}</strong></p>` : ""}
        ${kindOf(o.property_type) === "building" && o.building_floors ? `<p><span>عدد الأدوار</span><strong>${esc(o.building_floors)}</strong></p>` : ""}
        ${kindOf(o.property_type) === "building" && o.building_units_count ? `<p><span>إجمالي الشقق والوحدات</span><strong>${esc(o.building_units_count)}</strong></p>` : ""}
        ${kindOf(o.property_type) === "building" && o.building_available_units_count != null ? `<p><span>الوحدات المتاحة للبيع أو الإيجار</span><strong>${esc(o.building_available_units_count)}</strong></p>` : ""}
        ${o.bedrooms && showsBedrooms(o) ? `<p><span>غرف النوم</span><strong>${esc(o.bedrooms)}</strong></p>` : ""}
        ${o.bedrooms_details && showsBedrooms(o) ? `<p><span>تفاصيل الغرف</span><strong>${esc(o.bedrooms_details)}</strong></p>` : ""}
        ${o.bathrooms && kindOf(o.property_type) !== "building" ? `<p><span>الحمامات</span><strong>${esc(o.bathrooms)}</strong></p>` : ""}
        <p><span>${displayedPriceLabel}</span><strong>${o.price_on_request ? (isExchange ? "فرق السعر عند التواصل" : "السعر عند التواصل") : money(o.total_price) + rentalUnit}</strong></p>
        ${o.price_details ? `<p><span>تفاصيل السعر</span><strong>${esc(o.price_details)}</strong></p>` : ""}
        ${isAssignment ? `
          ${num(o.down_payment) > 0 ? `<p><span>المقدم عند التعاقد</span><strong>${money(o.down_payment)}</strong></p>` : ""}
          ${num(o.paid_amount) > 0 ? `<p><span>إجمالي المدفوع حتى الآن (شامل المقدم)</span><strong>${money(o.paid_amount)}</strong></p>` : ""}
          ${num(o.remaining_amount) > 0 ? `<p><span>المبلغ المتبقي</span><strong>${money(o.remaining_amount)}</strong></p>` : ""}
          ${num(o.monthly_installment) > 0 ? `<p><span>القسط الشهري</span><strong>${money(o.monthly_installment)}</strong></p>` : ""}
          ${num(o.remaining_installments) > 0 ? `<p><span>عدد الأقساط المتبقية</span><strong>${esc(o.remaining_installments)}</strong></p>` : ""}
          ${num(o.assignment_fee) > 0 ? `<p><span>رسوم التنازل</span><strong>${money(o.assignment_fee)}</strong></p>` : ""}
        ` : ""}
        ${o.discount_amount ? `<p><span>قيمة الخصم</span><strong>${money(o.discount_amount)}</strong></p>` : ""}
        ${o.discount_percent ? `<p><span>نسبة الخصم</span><strong>${esc(o.discount_percent)}٪</strong></p>` : ""}
      </div>
      <p>${esc(o.description || "لا يوجد وصف إضافي.")}</p>
      <h3>تواصل مباشرة مع صاحب الإعلان</h3>
      <p>أسيوط عقار منصة إعلانات فقط؛ التواصل والاتفاق يتمان مباشرة بين المعلن والمهتم بالعقار.</p>
      <div class="details-contact">
        ${o.contact_phone ? `<a class="btn btn-gold" href="tel:${esc(String(o.contact_phone).replace(/[^0-9+]/g, ""))}">اتصال بصاحب الإعلان</a>
        <a class="btn btn-dark" target="_blank" rel="noopener noreferrer"
          href="https://wa.me/${String(o.contact_phone).replace(/[^0-9]/g, "").replace(/^0/, "2")}?text=${encodeURIComponent("مرحبًا، أنا مهتم بإعلانك: " + o.title + " - كود " + offerCode(o) + "، من منصة ASYUT AQAR.")}">واتساب صاحب الإعلان</a>` : `<p class="details-warning">لم يضف صاحب الإعلان رقم تواصل؛ يمكنك الرجوع لاحقًا أو اختيار عرض آخر.</p>`}
      </div>
      <p class="details-warning">تحقق من العقد والمستندات وموافقة المطوّر قبل دفع أي مبلغ.</p>
      <div class="details-actions">
        <button type="button" class="btn btn-outline-dark" id="shareOfferBtn">مشاركة الإعلان</button>
        <a class="btn btn-outline-dark" id="reportOfferBtn" target="_blank" rel="noopener noreferrer"
          href="https://wa.me/201024334156?text=${encodeURIComponent("أرغب في الإبلاغ عن إعلان على ASYUT AQAR: " + o.title + " - كود الإعلان " + offerCode(o))}">الإبلاغ عن الإعلان</a>
      </div>
    `;

    if (galleryImages.length > 1) {
      let activeImage = 0;
      const mainImage = $("detailsMainImage");
      const counter = $("galleryCounter");
      const paintGallery = (nextIndex) => {
        activeImage = (nextIndex + galleryImages.length) % galleryImages.length;
        mainImage.src = galleryImages[activeImage];
        mainImage.alt = `${o.title} — صورة ${activeImage + 1}`;
        counter.textContent = `${activeImage + 1} / ${galleryImages.length}`;
        content.querySelectorAll("[data-gallery-index]").forEach((thumb) => {
          const active = Number(thumb.dataset.galleryIndex) === activeImage;
          thumb.classList.toggle("active", active);
          thumb.setAttribute("aria-pressed", active ? "true" : "false");
        });
      };
      content.querySelector(".gallery-prev")?.addEventListener("click", () => paintGallery(activeImage - 1));
      content.querySelector(".gallery-next")?.addEventListener("click", () => paintGallery(activeImage + 1));
      content.querySelectorAll("[data-gallery-index]").forEach((thumb) => {
        thumb.addEventListener("click", () => paintGallery(Number(thumb.dataset.galleryIndex)));
      });
    }

    const shareButton = $("shareOfferBtn");
    shareButton?.addEventListener("click", async () => {
      // Share the listing's own page so WhatsApp/Facebook show its photo, title and price.
      const shareUrl = o.id != null
        ? new URL("./ads/" + encodeURIComponent(String(o.id)) + ".html", window.location.href)
        : new URL("./offers.html", window.location.href);
      const cleanUrl = cleanShareUrl(shareUrl);
      const shareData = {title: "ASYUT AQAR | " + o.title, text: "إعلان عقاري على أسيوط عقار: " + o.title + " — كود الإعلان " + offerCode(o), url: cleanUrl};
      try {
        if (navigator.share) await navigator.share(shareData);
        else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareData.text + "\n" + cleanUrl);
          setStatus("تم نسخ تفاصيل الإعلان ورابط أسيوط عقار للمشاركة.");
        } else {
          window.prompt("انسخ تفاصيل الإعلان ورابط أسيوط عقار:", shareData.text + "\n" + cleanUrl);
        }
      } catch (error) {
        if (error?.name !== "AbortError") setStatus("تعذرت المشاركة تلقائيًا. يمكنك نسخ رابط أسيوط عقار ومشاركة كود الإعلان: " + offerCode(o));
      }
    });

    if (!d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    }
  }


  const myOffersButton = $("loadMyOffersBtn");
  myOffersButton?.addEventListener("click", async () => {
    const status = $("myOffersStatus");
    const list = $("myOffersList");
    const api = window.LAYAN_SUPABASE;
    if (!api?.isAuthenticated?.()) {
      status.textContent = "سجّل الدخول أولًا لعرض إعلاناتك.";
      openAuth("login");
      return;
    }
    myOffersButton.disabled = true;
    status.textContent = "جارٍ تحميل عروضك...";
    list.replaceChildren();
    try {
      const offers = await api.getMyOffers();
      if (!offers.length) {
        status.textContent = "لا توجد عروض مرتبطة بحسابك حتى الآن. يمكنك إرسال عقارك من نموذج «اعرض وحدتك».";
        return;
      }
      const labels = {
        pending: "قيد المراجعة",
        available: "متاح للمهتمين",
        reserved: "محجوز",
        sold: "تم البيع"
      };
      const summary = document.createElement("div");
      summary.className = "my-offers-summary";
      summary.setAttribute("aria-label", "ملخص حالات عروضك");
      const counts = [
        ["pending", "قيد المراجعة"],
        ["available", "متاح"],
        ["reserved", "محجوز"],
        ["sold", "تم البيع"]
      ];
      counts.forEach(([key, label]) => {
        const item = document.createElement("div");
        item.className = "my-offers-summary-item";
        const count = document.createElement("strong");
        count.textContent = String(offers.filter(offer => offer.status === key).length);
        const caption = document.createElement("span");
        caption.textContent = label;
        item.append(count, caption);
        summary.appendChild(item);
      });
      list.appendChild(summary);
      offers.forEach(offer => {
        const card = document.createElement("article");
        card.className = "my-offer-card";
        const heading = document.createElement("h3");
        heading.textContent = offer.title || "عرض عقاري";
        const meta = document.createElement("p");
        meta.textContent = "رقم العرض: " + offer.id;
        meta.className = "my-offer-meta";
        const location = document.createElement("p");
        location.className = "my-offer-location";
        location.textContent = [offer.city || "أسيوط", offer.area].filter(Boolean).join(" · ") || "الموقع غير محدد";
        const financials = document.createElement("div");
        financials.className = "my-offer-financials";
        [
          ["المقدم", offer.down_payment],
          ["المتبقي", offer.remaining_amount],
          ["القسط الشهري", offer.monthly_installment]
        ].forEach(([label, value]) => {
          if (value === null || value === undefined || value === "") return;
          const item = document.createElement("div");
          const caption = document.createElement("span");
          caption.textContent = label;
          const amount = document.createElement("strong");
          amount.textContent = money(value);
          item.append(caption, amount);
          financials.appendChild(item);
        });
        const state = document.createElement("span");
        state.className = "my-offer-state";
        state.textContent = labels[offer.status] || "الحالة: " + (offer.status || "غير محددة");
        const date = document.createElement("small");
        const parsed = offer.created_at ? new Date(offer.created_at) : null;
        date.textContent = parsed && !Number.isNaN(parsed.getTime())
          ? "تاريخ الإرسال: " + parsed.toLocaleDateString("ar-EG-u-nu-latn")
          : "تاريخ الإرسال غير متاح";
        card.append(heading, meta, location);
        if (financials.childElementCount) card.appendChild(financials);
        card.append(state, date);
        if (offer.status === "available") {
          const viewLink = document.createElement("a");
          viewLink.className = "my-offer-view-link";
          viewLink.href = "?offer=" + encodeURIComponent(String(offer.id)) + "#offers";
          viewLink.textContent = "فتح الإعلان المنشور";
          viewLink.setAttribute("aria-label", "فتح الإعلان المنشور: " + (offer.title || "عرض عقاري"));
          card.appendChild(viewLink);
        } else {
          const note = document.createElement("small");
          note.className = "my-offer-private-note";
          note.textContent = offer.status === "pending"
            ? "سيظهر رابط الإعلان بعد اعتماده ونشره."
            : "هذا الإعلان غير متاح حاليًا للعرض العام.";
          card.appendChild(note);
        }
        list.appendChild(card);
      });
      status.textContent = "تم تحميل " + offers.length + " من عروضك.";
    } catch (error) {
      console.error("تعذر تحميل عروض الحساب:", error);
      status.textContent = "تعذر تحميل عروضك حاليًا. " + (error.message || "حاول مرة أخرى.");
    } finally {
      myOffersButton.disabled = false;
    }
  });

  $("loginBtn")?.addEventListener("click", async () => {
    const api = window.LAYAN_SUPABASE;
    if (api?.isAuthenticated()) {
      if (!window.confirm("هل تريد تسجيل الخروج من حساب أسيوط عقار؟")) return;
      try { await api.signOut(); updateAuthButton(); window.dispatchEvent(new CustomEvent("layan-auth-state-changed", { detail: { authenticated: false } })); setStatus("تم تسجيل الخروج."); }
      catch (error) { setStatus(friendlyAuthError(error.message)); }
    } else openAuth("login");
  });
  function startAddOffer() {
    const api = window.LAYAN_SUPABASE;
    const authenticated = !!api?.isAuthenticated?.();
    selectedAccountType = selectedAccountType || "individual";
    if (!authenticated && selectedAccountType === "company") {
      pendingAddOfferAfterAuth = true;
      openAuth("login");
      setStatus("إعلانات الشركات تتطلب تسجيل الدخول بالبريد الإلكتروني وكود التحقق. يمكنك إضافة إعلان فردي كزائر دون إنشاء حساب.");
      return;
    }
    pendingAddOfferAfterAuth = false;
    openDialog();
    if (!authenticated) {
      setStatus("يمكنك إضافة إعلانك كزائر دون حساب. اكتب اسم صاحب الإعلان ورقم التواصل؛ وسيظل الإعلان خاصًا حتى تراجعه الإدارة وتوافق على نشره.");
    }
  }
  $("addOfferTop")?.addEventListener("click", () => { selectedAccountType = "individual"; startAddOffer(); });
  document.querySelectorAll("[data-open-add-offer]").forEach(button => button.addEventListener("click", () => { selectedAccountType = "individual"; startAddOffer(); }));
  // Other pages link to "./?add=1" to open the add-listing flow directly.
  if (new URLSearchParams(window.location.search).get("add") === "1") {
    selectedAccountType = "individual";
    window.setTimeout(startAddOffer, 0);
  }
  $("addOfferBtn")?.addEventListener("click", () => { selectedAccountType = "individual"; startAddOffer(); });
  $("mobileAddOfferBtn")?.addEventListener("click", () => { selectedAccountType = "individual"; startAddOffer(); });
  document.querySelectorAll("[data-account-type]").forEach(button => {
    button.addEventListener("click", () => {
      selectedAccountType = button.dataset.accountType || "individual";
      const duration = Number(button.dataset.promotionDuration);
      if (duration === 15 || duration === 30) {
        selectedPromotionDuration = duration;
        const plan = $("promotionPlanSelect");
        if (plan) plan.value = duration === 15 ? "featured_15" : "featured_30";
      }
      startAddOffer();
    });
  });
  $("accountTypeSelect")?.addEventListener("change", event => {
    if (event.target.value === "company" && !window.LAYAN_SUPABASE?.isAuthenticated?.()) {
      selectedAccountType = "company";
      pendingAddOfferAfterAuth = true;
      openAuth("login");
      setStatus("إعلانات الشركات تتطلب حسابًا موثقًا بالبريد وكود التحقق. بعد تأكيد بريدك سيفتح نموذج إعلان الشركة.");
      return;
    }
    selectedAccountType = event.target.value;
    updateAccountForm();
  });
  $("promotionPlanSelect")?.addEventListener("change", updatePromotionNote);
  $("companySearchInput")?.addEventListener("input", renderCompanies);
  $("companySearchBtn")?.addEventListener("click", renderCompanies);
  $("companyGrid")?.addEventListener("click", event => {
    const button = event.target.closest("[data-company-name]");
    if (!button) return;
    offersPage = 1;
    const search = $("searchInput");
    if (search) search.value = button.dataset.companyName;
    const companySearch = $("companySearchInput");
    if (companySearch) companySearch.value = "";
    renderCompanies();
    showResults();
  });
  $("closeDialog")?.addEventListener("click", closeDialog);

  dialog?.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog();
  });

  window.addEventListener("layan-open-offer", event => {
    const id = String(event.detail?.id ?? "");
    const offer = offers.find(item => String(item.id) === id);
    if (offer) showDetails(offer);
  });

  grid?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-offer-index]");
    if (!button) return;

    const index = Number(button.dataset.offerIndex);
    if (Number.isInteger(index) && offers[index]) {
      showDetails(offers[index]);
    }
  });

  document.querySelectorAll("[data-kind]").forEach((button) => {
    button.addEventListener("click", () => {
      offersPage = 1;
      activeKind = button.dataset.kind || "";
      document.querySelectorAll("[data-kind]").forEach((item) => {
        item.classList.toggle("active", item === button);
      });
      render();
    });
  });

  document.querySelectorAll("[data-deal-kind]").forEach(button => button.addEventListener("click", () => { offersPage = 1; activeDealKind = button.dataset.dealKind || ""; activeKind = ""; showResults(); }));
  const landDetails = $("landDetailsFields");
  const buildingDetails = $("buildingDetailsFields");
  const updateLandFields = () => {
    const type = String(form?.querySelector('[name="property_type"]')?.value || "");
    const kind = kindOf(type);
    if (landDetails) landDetails.hidden = kind !== "land";
    if (buildingDetails) {
      const hideBuildingFields = kind !== "building";
      buildingDetails.hidden = hideBuildingFields;
      buildingDetails.querySelectorAll("input, select, textarea").forEach(control => {
        control.disabled = hideBuildingFields;
        if (hideBuildingFields) control.value = "";
      });
    }
    // Bedrooms only for homes; bathrooms not for land, whole projects, or whole buildings.
    const beds = form?.querySelectorAll('[data-rooms-field="bedrooms"], [data-rooms-field="bedrooms-details"]'), bath = form?.querySelector('[data-rooms-field="bathrooms"]');
    beds?.forEach(bed => { bed.hidden = kind !== "residential"; if (bed.hidden) bed.querySelector("input").value = ""; });
    if (bath) { bath.hidden = kind === "land" || kind === "project" || kind === "building"; if (bath.hidden) bath.querySelector("input").value = ""; }
    // A project ad may be published without a price ("السعر عند التواصل").
    updateTransactionFormFields();
    if (kind === "project" && listingPurposeInput?.value !== "إيجار" && priceLabel) {
      priceLabel.textContent = "سعر يبدأ من (اختياري للمشروعات)";
    }
    if (totalPriceInput && !priceOnRequestToggle?.checked) totalPriceInput.required = kind !== "project";
  };
  form?.querySelector('[name="property_type"]')?.addEventListener("change", updateLandFields);
  updateLandFields();
  $("resetFiltersBtn")?.addEventListener("click", () => {
    offersPage = 1;
    ["searchInput", "purposeFilter", "typeFilter", "cityFilter", "areaFilter", "totalPriceMaxFilter", "downPaymentMaxFilter", "monthlyMaxFilter", "minBedroomsFilter"].forEach(id => {
      const field = $(id);
      if (field) field.value = "";
    });
    if (regionFilter) regionFilter.value = "assiut";
    updateAreaFilter();
    if ($("sortFilter")) $("sortFilter").value = "newest";
    const advancedFilters = $("advancedPropertyFilters");
    const advancedToggle = $("toggleAdvancedFilters");
    if (advancedFilters) advancedFilters.hidden = true;
    if (advancedToggle) { advancedToggle.setAttribute("aria-expanded", "false"); advancedToggle.textContent = "＋ فلاتر إضافية"; }
    activeKind = "";
    activeDealKind = "";
    activeRentalPeriodFilter = "";
    const currentUrl = new URL(window.location.href);
    ["q", "region", "purpose", "type", "city", "area", "rental_period", "max", "down", "monthly", "beds", "sort", "kind", "deal"]
      .forEach(key => currentUrl.searchParams.delete(key));
    window.history.replaceState({}, "", currentUrl.pathname + currentUrl.search + currentUrl.hash);
    syncPurposeFilterControls();
    document.querySelectorAll("[data-category-kind]").forEach(tile => {
      tile.classList.remove("active");
      tile.setAttribute("aria-pressed", "false");
    });
    render();
  });
  $("searchInput")?.addEventListener("input", () => { offersPage = 1; render(); });
  $("typeFilter")?.addEventListener("change", () => { offersPage = 1; render(); });
  $("purposeFilter")?.addEventListener("change", () => {
    offersPage = 1;
    if (purposeFilter?.value !== "تنازل") {
      if ($("downPaymentMaxFilter")) $("downPaymentMaxFilter").value = "";
      if ($("monthlyMaxFilter")) $("monthlyMaxFilter").value = "";
    }
    syncPurposeFilterControls();
    render();
  });
  $("totalPriceMaxFilter")?.addEventListener("input", () => { offersPage = 1; render(); });
  $("minBedroomsFilter")?.addEventListener("change", () => { offersPage = 1; render(); });
  $("toggleAdvancedFilters")?.addEventListener("click", () => {
    const panel = $("advancedPropertyFilters");
    const button = $("toggleAdvancedFilters");
    if (!panel || !button) return;
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded", String(!panel.hidden));
    button.textContent = panel.hidden ? "＋ فلاتر إضافية" : "− إخفاء الفلاتر";
  });
  regionFilter?.addEventListener("change", () => {
    offersPage = 1;
    if (cityFilter) cityFilter.value = "";
    if (areaFilter) areaFilter.value = "";
    updateAreaFilter();
    const url = new URL(window.location.href);
    if (regionFilter.value === "outside") url.searchParams.set("region", "outside");
    else url.searchParams.delete("region");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    render();
  });
  cityFilter?.addEventListener("change", () => { offersPage = 1; render(); });
  areaFilter?.addEventListener("change", () => { offersPage = 1; render(); });
  $("sortFilter")?.addEventListener("change", () => { offersPage = 1; render(); });
  $("downPaymentMaxFilter")?.addEventListener("input", () => { offersPage = 1; render(); });
  $("monthlyMaxFilter")?.addEventListener("input", () => { offersPage = 1; render(); });
  $("searchBtn")?.addEventListener("click", () => { offersPage = 1; render(); });

  // Wire the hero's quick-search controls to the same canonical filters as the main results.
  $("heroQuickSearch")?.addEventListener("submit", (event) => {
    event.preventDefault();
    offersPage = 1;
    const purpose = $("heroPurposeFilter")?.value || "";
    const type = $("heroTypeFilter")?.value || "";
    const place = $("heroAreaFilter")?.value || "";
    const budget = $("heroBudgetFilter")?.value || "";

    // Reset any previous free-text query so the quick-search choices work independently.
    if ($("searchInput")) $("searchInput").value = "";
    if ($("purposeFilter")) $("purposeFilter").value = purpose;
    if ($("typeFilter")) $("typeFilter").value = type;
    if (cityFilter) cityFilter.value = place && place !== "الهضبة" ? place : "";
    if (areaFilter) areaFilter.value = place === "الهضبة" ? place : "";
    if ($("totalPriceMaxFilter")) $("totalPriceMaxFilter").value = budget;

    // Clear hidden advanced filters so the quick search does not inherit old criteria.
    ["downPaymentMaxFilter", "monthlyMaxFilter", "minBedroomsFilter"].forEach(id => {
      const field = $(id);
      if (field) field.value = "";
    });
    if ($("sortFilter")) $("sortFilter").value = "newest";
    activeKind = "";
    activeDealKind = "";
    document.querySelectorAll("[data-category-kind]").forEach(tile => {
      tile.classList.remove("active");
      tile.setAttribute("aria-pressed", "false");
    });
    showResults();
  });

  const calcContract = $("calcContract");
  const calcPaid = $("calcPaid");
  const calcFees = $("calcFees");
  const formatCalc = (value) => num(value).toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }) + " ج.م";
  function updateCalculator() {
    if (!calcContract || !calcPaid || !calcFees) return;
    const contract = num(calcContract.value);
    const paid = num(calcPaid.value);
    const fees = num(calcFees.value);
    const remaining = Math.max(0, contract - paid);
    $("calcRemaining").textContent = formatCalc(remaining);
    $("calcTotal").textContent = formatCalc(paid + fees);
    if (paid > contract && contract > 0) {
      $("calcRemaining").textContent = "راجع المبلغ المدفوع";
    }
  }
  [calcContract, calcPaid, calcFees].forEach((input) => input?.addEventListener("input", updateCalculator));
  updateCalculator();

  let pendingGuestSubmissionId = null;
  let offerSubmissionInProgress = false;
  dialog?.addEventListener("cancel", event => {
    if (!offerSubmissionInProgress) return;
    event.preventDefault();
    setStatus("جارٍ إرسال الإعلان ورفع ملفاته. اترك النموذج مفتوحًا حتى تظهر رسالة التأكيد.");
  });
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (offerSubmissionInProgress || !form.reportValidity()) return;

    offerSubmissionInProgress = true;
    const submitButton = form.querySelector('[type="submit"]');
    const submitButtonLabel = submitButton?.textContent || "إرسال العرض";
    const closeButton = $("closeDialog");
    const closeButtonWasDisabled = Boolean(closeButton?.disabled);
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "جارٍ الإرسال...";
      submitButton.setAttribute("aria-busy", "true");
    }
    if (closeButton) closeButton.disabled = true;
    setStatus("جارٍ تجهيز الإعلان والتحقق من الملفات...");
    try {
      await submitPropertyOffer(submitButton);
    } catch (error) {
      console.error("فشل تجهيز العرض:", error);
      setStatus("لم يتم إرسال الإعلان. " + (error?.message || "تعذر تجهيز الملفات. حاول مرة أخرى."));
    } finally {
      offerSubmissionInProgress = false;
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = submitButtonLabel;
        submitButton.removeAttribute("aria-busy");
      }
      if (closeButton) closeButton.disabled = closeButtonWasDisabled;
    }
  });

  async function submitPropertyOffer(submitButton) {
    window.ASYUT_PROPERTY_TEXT_FIELDS?.syncForm(form);
    const data = new FormData(form);
    const value = (name) => String(data.get(name) || "").trim();
    const amount = (name) => num(data.get(name));
    const parsePropertyField = (name, kind) => {
      const raw = String(form.querySelector('[name="' + name + '"]')?.value ?? data.get(name) ?? "").trim();
      return window.ASYUT_PROPERTY_TEXT_FIELDS?.parse(raw, kind) || {
        number: raw === "" ? null : num(raw),
        details: null
      };
    };
    const areaEntry = parsePropertyField("area_m2", "area");
    const bedroomsEntry = parsePropertyField("bedrooms", "bedrooms");
    const priceEntry = parsePropertyField("total_price", "price");
    if (bedroomsEntry.number !== null &&
        (!Number.isInteger(bedroomsEntry.number) || bedroomsEntry.number < 0 || bedroomsEntry.number > 20)) {
      setStatus("عدد غرف النوم يجب أن يكون رقمًا صحيحًا من 0 إلى 20، أو اكتب التفاصيل بدلًا منه.");
      form.querySelector('[name="bedrooms"]')?.focus();
      return;
    }

    // Keep new property offers searchable by requiring a real city/center and area.
    const city = value("city");
    const area = value("area");
    if (!city || !area) {
      setStatus("حدد المدينة / المركز والمنطقة قبل إرسال الإعلان.");
      form.querySelector(!city ? '[name="city"]' : '[name="area"]')?.focus();
      return;
    }

    const offer = {
      title: value("title"),
      listing_purpose: value("listing_purpose"),
      land_ownership_authority: value("land_ownership_authority"),
      land_permit_details: value("land_permit_details"),
      land_utilities: value("land_utilities"),
      land_zoning: value("land_zoning"),
      governorate: "أسيوط",
      city: value("city"),
      area: value("area"),
      latitude: value("latitude") === "" ? null : Number(value("latitude")),
      longitude: value("longitude") === "" ? null : Number(value("longitude")),
      area_m2: areaEntry.number,
      area_details: areaEntry.details || "",
      bedrooms_details: bedroomsEntry.details || "",
      price_details: priceEntry.details || "",
      building_floors: kindOf(value("property_type")) === "building" && value("building_floors") !== "" ? Math.floor(amount("building_floors")) : null,
      building_units_count: kindOf(value("property_type")) === "building" && value("building_units_count") !== "" ? Math.floor(amount("building_units_count")) : null,
      building_available_units_count: kindOf(value("property_type")) === "building" && value("building_available_units_count") !== "" ? Math.floor(amount("building_available_units_count")) : null,
      bedrooms: bedroomsEntry.number === null
        ? (bedroomsEntry.details ? null : 0)
        : Math.floor(bedroomsEntry.number),
      bathrooms: Math.floor(amount("bathrooms")),
      monthly_installment: value("listing_purpose") === "تنازل" ? amount("monthly_installment") : 0,
      rental_period: value("listing_purpose") === "إيجار" ? (["يومي", "شهري", "سنوي"].includes(value("rental_period")) ? value("rental_period") : "شهري") : null,
      rental_furnishing: value("listing_purpose") === "إيجار" ? (value("rental_furnishing") || null) : null,
      rental_security_deposit: value("listing_purpose") === "إيجار" && value("rental_security_deposit") !== "" ? amount("rental_security_deposit") : null,
      rental_minimum_months: value("listing_purpose") === "إيجار" && value("rental_minimum_months") !== "" ? Math.floor(amount("rental_minimum_months")) : null,
      property_type: value("property_type") || "شقة",
      description: value("description"),
      price_on_request: priceOnRequestToggle?.checked === true || priceEntry.number === null,
      total_price: priceEntry.number ?? 0,
      video_url: "",
      down_payment: value("listing_purpose") === "تنازل" ? amount("down_payment") : 0,
      paid_amount: value("listing_purpose") === "تنازل" ? amount("paid_amount") : 0,
      remaining_amount: value("listing_purpose") === "تنازل" ? amount("remaining_amount") : 0,
      remaining_installments: value("listing_purpose") === "تنازل" ? Math.floor(amount("remaining_installments")) : 0,
      assignment_fee: value("listing_purpose") === "تنازل" ? amount("assignment_fee") : 0,
      assignment_fee_percentage: 0,
      discount_amount: value("listing_purpose") === "بيع" ? amount("discount_amount") : 0,
      discount_percent: value("listing_purpose") === "بيع" ? amount("discount_percent") : 0,
      contact_name: value("contact_name"),
      developer_name: value("developer_name"),
      project_name: value("project_name"),
      company_business_name: selectedAccountType === "company" ? value("company_business_name") : "",
      contact_phone: value("contact_phone"),
      contact_consent: data.get("contact_consent") === "on",
      featured_requested: value("promotion_plan") === "featured_15" || value("promotion_plan") === "featured_30",
      promotion_status: (value("promotion_plan") === "featured_15" || value("promotion_plan") === "featured_30") ? "requested" : "none",
      is_featured: false,
      image_urls: []
    };

    if (kindOf(offer.property_type) === "building"
        && offer.building_available_units_count !== null
        && offer.building_units_count !== null
        && offer.building_available_units_count > offer.building_units_count) {
      setStatus("عدد الوحدات المتاحة لا يمكن أن يتجاوز إجمالي عدد الوحدات.");
      form.querySelector('[name="building_available_units_count"]')?.focus();
      return;
    }

    const hasLatitude = value("latitude") !== "";
    const hasLongitude = value("longitude") !== "";
    if (hasLatitude !== hasLongitude) {
      setStatus("أدخل خط العرض وخط الطول معًا، أو اترك الاثنين فارغين.");
      return;
    }
    if (hasLatitude && (!Number.isFinite(offer.latitude) || offer.latitude < -90 || offer.latitude > 90 ||
        !Number.isFinite(offer.longitude) || offer.longitude < -180 || offer.longitude > 180)) {
      setStatus("إحداثيات الموقع غير صحيحة. راجع خط العرض والطول.");
      return;
    }

    if (offer.contact_phone && !data.get("contact_consent") && window.LAYAN_SUPABASE?.isAuthenticated?.()) {
      setStatus("لنشر رقم التواصل داخل الإعلان يجب الموافقة صراحةً على نشره. اترك الرقم فارغًا إن لم ترغب في نشره.");
      return;
    }

    if (selectedAccountType === "company" && !offer.company_business_name) {
      setStatus("اكتب اسم الشركة صاحبة الإعلان.");
      return;
    }

    if (!offer.title) {
      setStatus("اكتب عنوان العرض أولًا.");
      return;
    }

    {
      const kind = kindOf(offer.property_type);
      if (kind !== "residential") offer.bedrooms = 0;
      if (kind === "land" || kind === "project" || kind === "building") offer.bathrooms = 0;
      if (kind === "project" && !(offer.total_price > 0)) { offer.price_on_request = true; offer.total_price = 0; }
    }
    const exchangeWithoutDifference = offer.listing_purpose === "استبدال" && offer.total_price === 0;
    if (!offer.price_on_request && offer.total_price <= 0 && !exchangeWithoutDifference) {
      setStatus(offer.listing_purpose === "استبدال"
        ? "اكتب فرق السعر أو 0 إذا كان الاستبدال دون فرق نقدي."
        : "اكتب إجمالي سعر صحيحًا أكبر من صفر.");
      return;
    }
    if (offer.listing_purpose === "تنازل" && value("down_payment") !== "" && value("paid_amount") !== "" && offer.paid_amount + 0.01 < offer.down_payment) {
      setStatus("إجمالي المدفوع (شامل المقدم) لا يمكن أن يكون أقل من المقدم. راجع القيم قبل الإرسال.");
      form.querySelector('[name="paid_amount"]')?.focus();
      return;
    }
    if (offer.listing_purpose === "تنازل" && !offer.price_on_request && (offer.down_payment < 0 || offer.down_payment > offer.total_price)) {
      setStatus("المقدم يجب أن يكون بين صفر وإجمالي قيمة التنازل.");
      return;
    }
    if (offer.listing_purpose === "تنازل" && !offer.price_on_request && (offer.paid_amount < 0 || offer.paid_amount > offer.total_price)) {
      setStatus("المبلغ المدفوع يجب ألا يتجاوز إجمالي قيمة التنازل.");
      return;
    }
    if (offer.listing_purpose === "تنازل" && !offer.price_on_request && (offer.remaining_amount < 0 || offer.remaining_amount > offer.total_price)) {
      setStatus("المبلغ المتبقي يجب أن يكون بين صفر وإجمالي قيمة التنازل.");
      return;
    }
    if (offer.listing_purpose === "تنازل" && !offer.price_on_request && offer.paid_amount + offer.remaining_amount > offer.total_price + 0.01) {
      setStatus("مجموع المبلغ المدفوع والمتبقي أكبر من إجمالي قيمة التنازل؛ راجع الأرقام قبل الإرسال.");
      return;
    }
    if (offer.listing_purpose === "إيجار" &&
        (offer.rental_security_deposit != null && offer.rental_security_deposit < 0 ||
         offer.rental_minimum_months != null && (offer.rental_minimum_months < 1 || offer.rental_minimum_months > 600))) {
      setStatus("راجع قيمة التأمين والحد الأدنى لمدة الإيجار.");
      return;
    }
    if (offer.discount_percent < 0 || offer.discount_percent > 100) {
      setStatus("نسبة الخصم يجب أن تكون بين 0 و100٪.");
      return;
    }
    if (offer.assignment_fee < 0 || offer.discount_amount < 0) {
      setStatus("رسوم التنازل والخصم لا يمكن أن تكون أرقامًا سالبة.");
      return;
    }

    // PNG / HEIC / WebP photos from phones are converted to JPEG here instead of being rejected.
    const files = await Promise.all(Array.from(photosInput?.files || []).map(file => (window.LAYAN_TO_JPEG ? window.LAYAN_TO_JPEG(file) : file)));
    const documentFiles = Array.from(documentsInput?.files || []);
    const selectedVideo = Array.from(videoFileInput?.files || [])[0] || null;
    const youtubeUrl = value("video_url");
    const normalizeYouTubeUrl = raw => {
      if (!raw) return "";
      let parsed;
      try { parsed = new URL(raw); } catch { throw new Error("رابط الفيديو غير صحيح."); }
      if (parsed.protocol !== "https:") throw new Error("رابط الفيديو يجب أن يبدأ بـ https.");
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      let videoId = "";
      if (host === "youtu.be") videoId = parsed.pathname.split("/").filter(Boolean)[0] || "";
      else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
        const parts = parsed.pathname.split("/").filter(Boolean);
        videoId = parsed.pathname === "/watch" ? parsed.searchParams.get("v") || "" :
          ["shorts", "embed"].includes(parts[0]) ? parts[1] || "" : "";
      }
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) throw new Error("استخدم رابط فيديو يوتيوب عادي أو Shorts صالحًا.");
      return "https://www.youtube.com/watch?v=" + videoId;
    };
    if (selectedVideo && youtubeUrl) { /* file takes precedence; link is ignored */ }
    else if (!selectedVideo && youtubeUrl) offer.video_url = normalizeYouTubeUrl(youtubeUrl);
    if (selectedVideo) {
      const head = new Uint8Array(await selectedVideo.slice(0, 12).arrayBuffer());
      const isMp4 = selectedVideo.type === "video/mp4" && head.length >= 12 && String.fromCharCode(...head.slice(4, 8)) === "ftyp";
      if (!isMp4 || selectedVideo.size < 12 || selectedVideo.size > 15 * 1024 * 1024) {
        setStatus("اختر فيديو MP4 سليمًا، بحجم لا يتجاوز 15 ميجابايت.");
        return;
      }
    }
    if (files.some((file) => file.type !== "image/jpeg" || !/\.jpe?g$/i.test(file.name))) {
      setStatus("تعذر قراءة إحدى الصور. جرّب صورة أخرى أو التقطها بالكاميرا.");
      return;
    }
    if (files.some((file) => file.size > 15 * 1024 * 1024)) {
      setStatus("حجم الصورة الواحدة يجب ألا يتجاوز 15 ميجابايت.");
      return;
    }

    let uploadedImageUrls = [];
    let uploadedDocumentPaths = [];
    let uploadedVideoPath = "";
    let offerWasCreated = false;
    let offerCreationAttempted = false;
    let guestSubmission = false;
    let apiForCleanup = null;
    try {
      const api = window.LAYAN_SUPABASE;
      apiForCleanup = api;
      if (!api?.createOffer) throw new Error("اتصال Supabase غير جاهز.");
      if (!api.isAuthenticated()) {
        if (selectedAccountType === "company") throw new Error("إعلانات الشركات تتطلب تسجيل الدخول بالبريد الإلكتروني وكود التحقق. يمكنك إرسال إعلان فردي كزائر.");
        if (!api.submitGuestProperty) throw new Error("خدمة استقبال إعلانات الزوار غير جاهزة. حدّث الصفحة وحاول مرة أخرى.");
        if (!offer.contact_name || !offer.contact_phone) throw new Error("لإرسال إعلان دون حساب، اكتب اسم صاحب العرض ورقم تواصل صحيحًا.");
        setStatus("جارٍ ضغط الصور وتجهيز الملفات للرفع الآمن...");
        const guestImages = await Promise.all(files.map(compressGuestImage));
        const guestDocumentMaxBytes = 5 * 1024 * 1024;
        if (documentFiles.some(file => file.size > guestDocumentMaxBytes)) {
          throw new Error("حجم كل مستند عند الإرسال كزائر يجب ألا يتجاوز 5 ميجابايت. احذف المستند الكبير أو قلّل حجمه.");
        }
        if (selectedVideo) {
          const sizeLabel = (selectedVideo.size / (1024 * 1024)).toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 1 });
          setStatus(`جارٍ رفع ملفات الإعلان والفيديو (${sizeLabel} ميجابايت) إلى مساحة خاصة. اترك النموذج مفتوحًا حتى يظهر تأكيد الاستلام.`);
        } else {
          setStatus("جارٍ رفع الصور والمستندات إلى مساحة خاصة...");
        }
        if (!pendingGuestSubmissionId) pendingGuestSubmissionId = crypto.randomUUID();
        await api.submitGuestProperty(offer, guestImages, documentFiles, selectedVideo, value("website"), pendingGuestSubmissionId);
        pendingGuestSubmissionId = null;
        guestSubmission = true;
      } else {
        if (files.length) {
          if (!api.uploadImages) throw new Error("رفع الصور غير مفعّل.");
          setStatus("جارٍ رفع الصور...");
          uploadedImageUrls = await api.uploadImages(files);
          offer.image_urls = uploadedImageUrls;
        }

        if (selectedVideo) {
          if (!api.uploadPropertyVideo) throw new Error("رفع الفيديو غير جاهز. حدّث الصفحة وحاول مرة أخرى.");
          const sizeLabel = (selectedVideo.size / (1024 * 1024)).toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 1 });
          setStatus(`جارٍ رفع فيديو العقار (${sizeLabel} ميجابايت) إلى مساحة خاصة. اترك النموذج مفتوحًا حتى يكتمل الرفع.`);
          uploadedVideoPath = await api.uploadPropertyVideo(selectedVideo);
          offer.video_staging_path = uploadedVideoPath;
          offer.video_url = null;
        }
        setStatus(selectedAccountType === "company" ? "جارٍ ربط العقار بإعلان الشركة..." : "جارٍ حفظ العرض...");
        if (documentFiles.length) {
          if (!api.uploadPropertyDocuments) throw new Error("رفع مستندات العقار غير جاهز. حدّث الصفحة وحاول مرة أخرى.");
          setStatus("جارٍ رفع المستندات إلى مساحة خاصة...");
          uploadedDocumentPaths = await api.uploadPropertyDocuments(documentFiles);
          offer.document_urls = uploadedDocumentPaths;
        }

        if (selectedAccountType === "company") {
          if (!api.getOrCreateCompanyAd) throw new Error("ميزة إعلانات الشركات غير جاهزة. حدّث الصفحة وحاول مرة أخرى.");
          offer.company_ad_id = await api.getOrCreateCompanyAd(offer.company_business_name);
        }
        // A dropped response can occur after the database has committed the offer.
        // Do not delete its uploaded media unless the server clearly rejected the request.
        offerCreationAttempted = true;
        await api.createOffer(offer);
      }
      offerWasCreated = true;

      form.reset();
      updateTransactionFormFields();
      updateLandFields();
      clearPhotoPreview();
      closeDialog();
      setStatus(guestSubmission
        ? "استلمنا إعلانك كزائر بنجاح. لا تحتاج إلى إنشاء حساب؛ الإعلان والصور والمستندات ستظل خاصة ولن تظهر للزوار إلا بعد مراجعة الإدارة والموافقة عليها."
        : offer.featured_requested
          ? "تم إرسال العرض وطلب الإعلان المميز للمراجعة. ستتواصل معك إدارة أسيوط عقار عبر واتساب لتوضيح تفاصيل الخدمة؛ لا تحوّل أي مبلغ قبل تأكيد التفاصيل رسميًا من الإدارة."
          : selectedAccountType === "company"
            ? "تم إرسال العقار للمراجعة وربطه بإعلان الشركة. يمكنك إضافة عقارين آخرين كحد أقصى إلى إعلان الشركة نفسه باستخدام اسم الشركة ذاته. قاعدة البيانات تمنع إضافة عقار رابع إلى الإعلان الواحد."
            : "تم إرسال العرض للمراجعة، وسيظهر بعد الموافقة.");
    } catch (error) {
      console.error("فشل حفظ العرض:", error);
      const definiteOfferRejection = Number(error?.status) >= 400 && Number(error?.status) < 500;
      const mediaCanBeCleaned = !offerCreationAttempted || definiteOfferRejection;
      if (!offerWasCreated && mediaCanBeCleaned && uploadedDocumentPaths.length && apiForCleanup?.deleteUploadedPropertyDocuments) {
        try { await apiForCleanup.deleteUploadedPropertyDocuments(uploadedDocumentPaths); } catch (cleanupError) { console.warn("تعذر تنظيف المستندات المؤقتة:", cleanupError); }
      }
      if (!offerWasCreated && mediaCanBeCleaned && uploadedVideoPath && apiForCleanup?.deleteUploadedPropertyVideo) {
        try { await apiForCleanup.deleteUploadedPropertyVideo(uploadedVideoPath); uploadedVideoPath = ""; } catch (cleanupError) { console.warn("تعذر تنظيف الفيديو المؤقت:", cleanupError); }
      }
      if (!offerWasCreated && mediaCanBeCleaned && uploadedImageUrls.length && apiForCleanup?.deleteUploadedImages) {
        setStatus("تعذر حفظ الإعلان. جارٍ حذف الصور التي رُفعت لهذا الإعلان غير المكتمل...");
        try {
          await apiForCleanup.deleteUploadedImages(uploadedImageUrls);
          uploadedImageUrls = [];
        } catch (cleanupError) {
          console.warn("تعذر تنظيف الصور المؤقتة:", cleanupError);
        }
      }
      const rawMessage = String(error?.message || "");
      const friendlyMessage = /failed to fetch|network|load failed/i.test(rawMessage)
        ? "تعذر الاتصال بالخادم. راجع الإنترنت وحاول مرة أخرى."
        : /duplicate|already exists|unique/i.test(rawMessage)
          ? "تعذر إكمال العملية بسبب سجل موجود بالفعل. حدّث الصفحة وحاول مرة أخرى."
          : rawMessage || "لم يتم حفظ الإعلان. حاول مرة أخرى بعد مراجعة البيانات.";
      setStatus("لم يتم إرسال الإعلان. " + friendlyMessage);
    }
  }

  async function loadPartnerAdSlots() {
    const section = $("partner-ads");
    const config = window.LAYAN_CONFIG || {};
    if (!section || !config.SUPABASE_URL || !config.SUPABASE_PUBLISHABLE_KEY) return;
    try {
      const base = config.SUPABASE_URL.replace(/\/$/, "");
      const response = await fetch(base + "/rest/v1/partner_ad_slots?select=slot_key,category,title,description,is_free_trial,status&status=eq.active&order=display_order.asc", {
        headers: { apikey: config.SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + config.SUPABASE_PUBLISHABLE_KEY }
      });
      if (!response.ok) throw new Error("تعذر تحميل مساحات الشركاء من قاعدة البيانات.");
      const rows = await response.json();
      const byKey = new Map((Array.isArray(rows) ? rows : []).map(row => [row.slot_key, row]));
      section.querySelectorAll("[data-partner-slot]").forEach(card => {
        const row = byKey.get(card.dataset.partnerSlot);
        if (!row) { card.hidden = true; return; }
        card.hidden = false;
        const category = card.querySelector(".partner-ad-category");
        const title = card.querySelector("h3");
        const description = card.querySelector(".partner-ad-content p");
        const note = card.querySelector(".partner-ad-content small");
        if (category) category.textContent = row.category || "";
        if (title) title.textContent = row.title || "";
        if (description) description.textContent = row.description || "";
        if (note) note.textContent = "مساحة إعلانية للشركات — تُضاف بيانات النشاط بعد موافقة صاحبه واعتماد الإعلان من إدارة أسيوط عقار.";
      });
      const visible = [...section.querySelectorAll("[data-partner-slot]")].some(card => !card.hidden);
      if (!visible) section.hidden = true;
    } catch (error) {
      console.warn("ASYUT AQAR partner ad slots:", error.message);
    }
  }

  function updateOffersStructuredData(rows) {
    const scriptId = "offersItemListStructuredData";
    const existing = document.getElementById(scriptId);
    const items = (Array.isArray(rows) ? rows : [])
      .filter(offer => String(offer?.id || "").trim() && Number.isSafeInteger(Number(offer.id)) && String(offer?.title || "").trim())
      .map((offer, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: String(offer.title).trim(),
        url: new URL("ads/" + encodeURIComponent(String(offer.id)) + ".html", window.location.origin).href
      }));
    if (!items.length) {
      existing?.remove();
      return;
    }
    const script = existing || document.createElement("script");
    script.id = scriptId;
    script.type = "application/ld+json";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "العقارات المنشورة في أسيوط عقار",
      numberOfItems: items.length,
      itemListElement: items
    });
    if (!existing) document.head.appendChild(script);
  }

  async function loadOffers() {
    setStatus("جارٍ تحميل العروض...");

    try {
      const api = window.LAYAN_SUPABASE;
      if (!api?.getOffers) {
        throw new Error("ملف Supabase غير جاهز أو لم يتم تحميله.");
      }

      const rows = await api.getOffers();
      if (!Array.isArray(rows)) {
        throw new Error("استجابة غير صحيحة من قاعدة البيانات.");
      }

      // Preview deployments use an isolated test database. Never show explicitly synthetic
      // fixture records to visitors, even when those rows are marked available/verified.
      const isProduction = String(window.LAYAN_CONFIG?.ENVIRONMENT || "").toLowerCase() === "production";
      const visibleRows = isProduction ? rows : rows.filter(row => {
        const markerText = [
          row?.title, row?.city, row?.area, row?.description,
          row?.developer_name, row?.project_name
        ].filter(Boolean).join(" ");
        return !/(?:اختبار|وهمي|وهمية|لا تتصل|افتراضي\s+للاختبار)/i.test(markerText);
      });
      offers = visibleRows.map(normalize);
      try {
        const placementKey = /(?:^|\/)offers\.html$/.test(window.location.pathname) ? "offers" : "home_properties";
        if (window.AsyutContentPlacements?.sortRows) {
          offers = await window.AsyutContentPlacements.sortRows(placementKey, "property_offer", offers);
        }
      } catch (placementError) {
        console.warn("ASYUT AQAR content placement order unavailable; retaining the default offer order:", placementError);
      }
      updateOffersStructuredData(offers);
      window.ASYUT_OFFERS = offers.slice();
      window.dispatchEvent(new CustomEvent("asyut:offers-loaded"));
      updateAreaFilter();
      applyUrlFilters();
      updateAreaFilter();
      syncPurposeFilterControls();
      renderCompanies();
      render();

      const requestedOfferId = new URLSearchParams(window.location.search).get("offer");
      if (requestedOfferId) {
        const requestedOffer = offers.find(item => String(item.id) === requestedOfferId);
        if (requestedOffer) {
          showDetails(requestedOffer);
          setStatus("أنت تشاهد تفاصيل الإعلان المطلوب.");
        } else {
          setStatus("لم نعثر على هذا الإعلان؛ ربما لم يعد منشورًا.");
        }
      } else {
        setStatus(
          offers.length
            ? "" // the results count above the grid already says how many offers are shown
            : "لا توجد عروض منشورة حاليًا."
        );
      }
    } catch (error) {
      console.error("خطأ تحميل العروض:", error);
      offers = [];
      updateAreaFilter();
      renderCompanies();
      render();
      setStatus("تعذر تحميل العروض. راجع إعدادات الاتصال والصلاحيات.");
    }
  }

  $("offersPagination")?.addEventListener("click", event => {
    const button = event.target.closest("[data-page-nav], [data-page-number]");
    if (!button || button.disabled) return;
    if (button.dataset.pageNumber) offersPage = Number(button.dataset.pageNumber);
    else offersPage += button.dataset.pageNav === "next" ? 1 : -1;
    render();
    $("offers")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("offersGrid")?.addEventListener("click", event => {
    const compareButton = event.target.closest("[data-compare-id]");
    if (compareButton) { toggleCompare(compareButton.dataset.compareId); return; }
    const favoriteButton = event.target.closest("[data-favorite-id]");
    if (favoriteButton) toggleFavorite(favoriteButton.dataset.favoriteId);
  });
  $("openCompareBtn")?.addEventListener("click", openPropertyComparison);
  $("clearCompareBtn")?.addEventListener("click", () => { localStorage.removeItem(COMPARE_KEY); updateCompareTray(); });
  $("closeCompareDialog")?.addEventListener("click", () => $("compareDialog")?.close());
  $("compareTableWrap")?.addEventListener("click", event => {
    const removeButton = event.target.closest("[data-remove-compare]");
    if (removeButton) {
      toggleCompare(removeButton.dataset.removeCompare);
      $("compareDialog")?.close();
      openPropertyComparison();
      return;
    }
    const detailsButton = event.target.closest("[data-open-compare-offer]");
    if (detailsButton) {
      const offer = offers.find(item => String(item.id) === String(detailsButton.dataset.openCompareOffer));
      $("compareDialog")?.close();
      if (offer) showDetails(offer);
    }
  });
  updateCompareTray();

  async function syncFavoritesToAccount() {
    const api=window.LAYAN_SUPABASE;
    if(!api?.isAuthenticated?.()) return;
    try {
      const merged=[...new Set([...favoriteIds(),...(await api.getFavoriteOfferIds())])];
      await api.syncFavoriteOffers(merged);
      localStorage.setItem(FAVORITES_KEY,JSON.stringify(merged));
    } catch(error) { console.warn("تعذر مزامنة المفضلة:",error); }
  }
  syncFavoritesToAccount();

  function handleAuthCallback(event) {
    if (event.detail?.success) {
      window.LAYAN_SUPABASE?.syncEmailNotificationSubscription?.().catch(error => console.warn("Email notification callback sync failed:", error));
      updateAuthButton();
      if (continueCompanyRegistration()) return;
      setStatus("تم تأكيد البريد الإلكتروني وتسجيل الدخول بنجاح. أهلًا بك في أسيوط عقار.");
    } else if (event.detail?.message) {
      setStatus("تعذر إكمال تأكيد البريد. افتح أحدث رسالة تأكيد في نفس المتصفح الذي أنشأت منه الحساب، أو اضغط إعادة الإرسال.");
      console.warn("ASYUT AQAR auth callback:", event.detail.message);
    }
  }
  window.addEventListener("layan-auth-callback", handleAuthCallback);
  // The Supabase client may finish exchanging the callback code before app.js attaches its listener.
  if (window.LAYAN_AUTH_CALLBACK_RESULT) {
    handleAuthCallback({ detail: window.LAYAN_AUTH_CALLBACK_RESULT });
  }
  updateAuthButton();
  if (new URLSearchParams(window.location.search).get("company-register") === "1") {
    sessionStorage.setItem("layanCompanyRegistrationPending", "1");
    if (window.LAYAN_SUPABASE?.isAuthenticated?.()) continueCompanyRegistration();
    else { openAuth("login"); setStatus("سجّل الدخول أو أنشئ حسابًا مجانيًا، وسنعود بك تلقائيًا إلى نموذج تسجيل الشركة."); }
  }
  await Promise.all([loadOffers(), loadPartnerAdSlots()]);
});
