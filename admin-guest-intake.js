(() => {
  "use strict";
  const root = document.getElementById("adminGuestIntake");
  if (!root) return;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const date = value => value ? new Date(value).toLocaleString("ar-EG-u-nu-latn", { dateStyle:"medium", timeStyle:"short" }) : "—";
  const config = window.LAYAN_CONFIG || {};
  let loaded = false, busy = false, role = "unknown", propertyRows = [], serviceRows = [], buyerRows = [];
  let offerRows = [], offersLoaded = false, offersLoading = false, offersError = "";
  let countBusy = false, countTimer = null, lastPendingIds = null, pendingListRefresh = false;
  const guestNavCount = document.querySelector("[data-guest-intake-count]");
  function status(message) { const el=root.querySelector("[data-guest-status]"); if(el) el.textContent=message; }

  function updateQueueCount(properties, services, buyers) {
    const lists = [
      { key:"property", rows:Array.isArray(properties)?properties:[], target:"[data-guest-property-count]" },
      { key:"service", rows:Array.isArray(services)?services:[], target:"[data-guest-service-count]" },
      { key:"buyer", rows:Array.isArray(buyers)?buyers:[], target:"[data-guest-buyer-count]" }
    ];
    const pendingIds = new Set();
    let total = 0;
    for (const item of lists) {
      total += item.rows.length;
      const count = root.querySelector(item.target);
      if (count) count.textContent = String(item.rows.length);
      for (const row of item.rows) {
        if (row?.id !== undefined && row?.id !== null) pendingIds.add(item.key + ":" + String(row.id));
      }
    }
    const newlyArrived = lastPendingIds === null
      ? 0
      : [...pendingIds].filter(id => !lastPendingIds.has(id)).length;
    lastPendingIds = pendingIds;

    if (guestNavCount) {
      guestNavCount.textContent = total > 99 ? "99+" : String(total);
      guestNavCount.hidden = total === 0;
      guestNavCount.setAttribute("aria-label", "طلبات الزوار التي تنتظر الإجراء: " + total);
      guestNavCount.title = "طلبات الزوار التي تنتظر الإجراء: " + total;
    }
    const alert = root.querySelector("[data-guest-alert]");
    if (alert) {
      alert.hidden = total === 0;
      alert.textContent = total === 0
        ? ""
        : newlyArrived > 0
          ? "وصلت طلبات جديدة إلى لوحة الإدارة: " + newlyArrived + " — إجمالي الطلبات المنتظرة: " + total + "."
          : "توجد " + total + " طلبات زوار تنتظر المراجعة أو التواصل.";
    }
    return newlyArrived;
  }

  function stopQueueWatcher() {
    if (countTimer) window.clearInterval(countTimer);
    countTimer = null;
    countBusy = false;
    lastPendingIds = null;
    pendingListRefresh = false;
    if (guestNavCount) {
      guestNavCount.hidden = true;
      guestNavCount.textContent = "";
    }
    const alert = root.querySelector("[data-guest-alert]");
    if (alert) { alert.hidden = true; alert.textContent = ""; }
  }

  function guestIntakeViewIsOpen() {
    return document.querySelector('[data-view-panel="guest-intake"]')?.hidden === false;
  }

  async function refreshGuestListForArrival(newlyArrived) {
    loaded = false;
    await load(true);
    const alert = root.querySelector("[data-guest-alert]");
    if (alert && newlyArrived > 0 && guestIntakeViewIsOpen()) {
      alert.hidden = false;
      alert.textContent = "وصلت طلبات جديدة إلى لوحة الإدارة: " + newlyArrived + " — تم تحديث قائمة طلبات الزوار.";
    }
  }

  async function refreshQueueCount() {
    if (countBusy || document.visibilityState === "hidden") return;
    const admin = window.AsyutAdmin;
    if (!admin?.request) return;
    countBusy = true;
    try {
      const body = JSON.stringify({ p_limit:100 });
      const [properties, services, buyers] = await Promise.all([
        admin.request("/rest/v1/rpc/layan_admin_list_guest_property_submissions", { method:"POST", body }),
        admin.request("/rest/v1/rpc/layan_admin_list_guest_service_submissions", { method:"POST", body }),
        admin.request("/rest/v1/rpc/layan_admin_list_guest_buyer_requests_with_publication", { method:"POST", body })
      ]);
      if (!Array.isArray(properties) || !Array.isArray(services) || !Array.isArray(buyers)) {
        throw new Error("استجابة عدّاد طلبات الزوار غير صالحة.");
      }
      const newlyArrived = updateQueueCount(properties, services, buyers);
      if (newlyArrived > 0 && guestIntakeViewIsOpen()) {
        if (busy) pendingListRefresh = true;
        else await refreshGuestListForArrival(newlyArrived);
      }
    } catch (error) {
      console.warn("تعذر تحديث عدّاد طلبات الزوار:", error);
      if (/انتهت جلسة الإدارة|غير مخوّل|جلسة الإدارة غير صالحة/i.test(String(error?.message || error))) {
        stopQueueWatcher();
      }
    } finally {
      countBusy = false;
    }
  }

  function startQueueWatcher() {
    stopQueueWatcher();
    refreshQueueCount();
    countTimer = window.setInterval(refreshQueueCount, 60000);
  }

  window.addEventListener("asyut:admin-ready", startQueueWatcher);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshQueueCount();
  });
  document.getElementById("adminLogout")?.addEventListener("click", stopQueueWatcher);
  async function call(action, extra = {}) {
    const session = window.LAYAN_SUPABASE?.getSession?.();
    if (!session?.access_token) throw new Error("انتهت جلسة الإدارة. سجّل الدخول بالبريد وكود التحقق.");
    if (!config.SUPABASE_URL || !config.SUPABASE_PUBLISHABLE_KEY) throw new Error("إعدادات الاتصال غير جاهزة.");
    const response = await fetch(String(config.SUPABASE_URL).replace(/\/$/, "") + "/functions/v1/guest-intake", {
      method:"POST",
      headers:{ apikey:config.SUPABASE_PUBLISHABLE_KEY, Authorization:"Bearer "+session.access_token, "Content-Type":"application/json" },
      body:JSON.stringify({ action, ...extra }),
      redirect:"error"
    });
    const raw=await response.text(); let data=null;
    try { data=raw?JSON.parse(raw):null; } catch { data=null; }
    if(!response.ok) throw new Error(data?.error || "تعذر تنفيذ طلب مراجعة الزوار.");
    return data;
  }
  function propertyCard(row) {
    const p=row.payload||{};
    const images=(row.image_urls||[]).map((url,i)=>'<a class="agi-image" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer"><img src="'+esc(url)+'" alt="صورة العقار '+(i+1)+'" loading="lazy"></a>').join("");
    const docs=(row.document_urls||[]).map((url,i)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">فتح المستند '+(i+1)+'</a>').join(" · ");
    const video=row.video_preview_url ? '<video controls playsinline preload="metadata" style="display:block;width:min(100%,520px);max-height:280px;margin:12px 0;border-radius:10px;background:#17120f" src="'+esc(row.video_preview_url)+'"></video>' : p.video_url ? '<a href="'+esc(p.video_url)+'" target="_blank" rel="noopener noreferrer">فتح رابط فيديو يوتيوب</a>' : '<span>لا يوجد فيديو مرفق</span>';
    const phone=esc(row.contact_phone||"");
    const fields=[
      ["المساحة بالمتر","area_m2"],["تفاصيل المساحة","area_details"],["تفاصيل الغرف","bedrooms_details"],["تفاصيل السعر","price_details"],["عدد الأدوار","building_floors"],["إجمالي الشقق والوحدات","building_units_count"],["الشقق والوحدات المتاحة","building_available_units_count"],["غرف النوم","bedrooms"],["الحمامات","bathrooms"],
      ["فترة الإيجار","rental_period"],["التأثيث","rental_furnishing"],
      ["التأمين","rental_security_deposit"],["الحد الأدنى للإيجار بالشهور","rental_minimum_months"],
      ["المقدم","down_payment"],["إجمالي المدفوع","paid_amount"],["المتبقي","remaining_amount"],
      ["عدد الأقساط المتبقية","remaining_installments"],["القسط الشهري","monthly_installment"],
      ["رسوم التنازل","assignment_fee"],["خصم نقدي","discount_amount"],["نسبة الخصم","discount_percent"],
      ["اسم المطور","developer_name"],["اسم المشروع","project_name"],
      ["جهة ملكية الأرض","land_ownership_authority"],["تفاصيل الترخيص","land_permit_details"],
      ["المرافق","land_utilities"],["اشتراطات البناء","land_zoning"],
      ["خط العرض","latitude"],["خط الطول","longitude"]
    ].filter(([label,key])=>p[key]!==undefined&&p[key]!==null&&p[key]!=="");
    const detailHtml=fields.map(([label,key])=>'<span><b>'+esc(label)+':</b> '+esc(p[key])+'</span>').join("");
    const actions=role==="owner"
      ? '<div class="agi-actions"><button type="button" class="btn btn-gold" data-guest-property-decision="approve" data-id="'+esc(row.id)+'">اعتماد ونشر الإعلان</button><button type="button" class="btn btn-outline-dark" data-guest-property-decision="reject" data-id="'+esc(row.id)+'">رفض الطلب</button></div>'
      : '<p class="agi-note">عرض ومراجعة فقط. اعتماد ونشر إعلان الزائر متاح لمالك المنصة.</p>';
    return '<article class="agi-card" data-guest-property="'+esc(row.id)+'"><div class="agi-card-head"><div><span class="agi-kicker">إعلان زائر · '+esc(date(row.created_at))+'</span><h3>'+esc(p.title||"إعلان بلا عنوان")+'</h3></div><span class="agi-state">بانتظار المراجعة</span></div>'
      +'<p><b>'+esc(p.listing_purpose||"")+'</b> · '+esc(p.property_type||"")+' · '+esc(p.city||"")+' · '+esc(p.area||"")+'</p>'
      +'<details class="agi-review-details"><summary>افتح التفاصيل الكاملة والصور والمستندات قبل المراجعة</summary><div class="agi-review-body">'
      +'<p>'+esc(p.description||"لا يوجد وصف إضافي.")+'</p><div class="agi-details">'+detailHtml+'</div>'
      +'<p>المعلن: '+esc(row.contact_name)+' · <a href="tel:'+phone+'">'+phone+'</a> · موافقة نشر الرقم: '+(row.contact_consent?"نعم":"لا؛ سيظل الرقم خاصًا")+'</p>'
      +'<p>السعر: '+esc(p.price_on_request?"عند التواصل":p.total_price||"—")+'</p>'
      +'<div class="agi-images">'+(images||"<span>لا توجد صور مرفقة</span>")+'</div><div class="agi-video-review">'+video+'</div><p class="agi-docs">'+(docs||"لا توجد مستندات مرفقة")+'</p>'
      +'</div></details>'+actions+'</article>';
  }
  function serviceCard(row) {
    const p=row.payload||{}, phone=esc(row.contact_phone||"");
    const images=(row.image_urls||[]).map((url,i)=>'<a class="agi-image" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer"><img src="'+esc(url)+'" alt="صورة الخدمة '+(i+1)+'" loading="lazy"></a>').join("");
    const fields=[
      ["نوع الإعلان","listing_type"],["المدينة","city"],["المنطقة","area"],
      ["نوع العقار المرتبط","property_type"],["السعر","price"],["مدة السعر","price_period"],
      ["خط العرض","latitude"],["خط الطول","longitude"]
    ].filter(([label,key])=>p[key]!==undefined&&p[key]!==null&&p[key]!=="");
    const detailHtml=fields.map(([label,key])=>'<span><b>'+esc(label)+':</b> '+esc(p[key])+'</span>').join("");
    const categoryDetails=Object.entries(p.details||{}).map(([key,value])=>'<span><b>'+esc(key)+':</b> '+esc(value)+'</span>').join("");
    const actions=role==="owner"
      ? '<div class="agi-actions"><button type="button" class="btn btn-gold" data-guest-service-decision="approve" data-id="'+esc(row.id)+'">اعتماد ونشر إعلان الخدمة</button><button type="button" class="btn btn-outline-dark" data-guest-service-decision="reject" data-id="'+esc(row.id)+'">رفض الطلب</button></div>'
      : '<p class="agi-note">عرض ومراجعة فقط. النشر النهائي متاح لمالك المنصة.</p>';
    return '<article class="agi-card" data-guest-service="'+esc(row.id)+'"><div class="agi-card-head"><div><span class="agi-kicker">إعلان خدمة من زائر · '+esc(date(row.created_at))+'</span><h3>'+esc(p.title||"إعلان خدمة بلا عنوان")+'</h3></div><span class="agi-state">بانتظار المراجعة</span></div>'
      +'<p><b>'+esc(p.category||"")+'</b> · '+esc(p.listing_type||"خدمة")+' · '+esc(p.city||"")+' · '+esc(p.area||"")+'</p>'
      +'<details class="agi-review-details"><summary>افتح التفاصيل والصور وبيانات التواصل قبل المراجعة</summary><div class="agi-review-body">'
      +'<p>'+esc(p.description||"لا يوجد وصف إضافي.")+'</p><div class="agi-details">'+detailHtml+categoryDetails+'</div>'
      +'<p>مقدم الخدمة: '+esc(row.contact_name||"—")+' · <a href="tel:'+phone+'">'+phone+'</a>'
      +(row.whatsapp?' · واتساب: <a href="https://wa.me/'+esc(String(row.whatsapp).replace(/[^0-9]/g,""))+'" target="_blank" rel="noopener noreferrer">'+esc(row.whatsapp)+'</a>':"")
      +'</p><p>موافقة إظهار رقم التواصل للعامة بعد النشر: '+(row.contact_public_consent?"نعم":"لا؛ سيظل الرقم مخفيًا")+'</p>'
      +'<div class="agi-images">'+(images||"<span>لا توجد صور مرفقة</span>")+'</div></div></details>'+actions+'</article>';
  }
  const normalizeMatchText = value => String(value || "").trim().toLocaleLowerCase()
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/^مدينه\s+/, "").replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/ـ/g, "").replace(/\s+/g, " ");

  function requestPurpose(payload) {
    const direct = String(payload?.request_purpose || "").trim();
    if (["شراء", "إيجار", "تمليك بالتقسيط", "تنازل"].includes(direct)) return direct;
    const match = String(payload?.notes || "").match(/(?:^|\n)\s*الغرض من العقار:\s*(شراء|إيجار|تمليك بالتقسيط|تنازل)/);
    return match ? match[1] : "شراء";
  }

  function propertyTypeMatches(requested, offered) {
    const wanted = normalizeMatchText(requested || "أي نوع");
    const actual = normalizeMatchText(offered || "");
    if (!actual || ["اي نوع", "عقار استثماري"].includes(wanted)) return Boolean(actual);
    if (wanted === "ارض مباني") return actual.includes("ارض") && (actual.includes("مباني") || actual === "ارض");
    if (wanted === "ارض زراعيه") return (actual.includes("ارض") && actual.includes("زراعي")) || actual.includes("مزرعه");
    if (wanted === "مزرعه") return actual.includes("مزرعه");
    if (["عماره", "عماره سكنيه", "عماره سكنيه كامله", "برج"].includes(wanted)) {
      return actual.includes("عماره") || actual.includes("برج");
    }
    if (wanted.includes("منزل") || wanted.includes("بيت")) return actual.includes("منزل") || actual.includes("بيت");
    if (wanted === "مكتب اداري") return actual.includes("مكتب");
    if (wanted === "عياده طبيه") return actual.includes("عياده");
    if (wanted === "محل") return actual.includes("محل");
    if (wanted === "مشروع عقاري") return actual.includes("مشروع") || actual.includes("كمبوند");
    return wanted === actual;
  }

  function scoreBuyerOffer(payload, offer) {
    if (!propertyTypeMatches(payload.property_type, offer.property_type)) return null;
    const wantedPurpose = requestPurpose(payload);
    const listingPurpose = String(offer.listing_purpose || "").trim();
    const purposeMatch = listingPurpose ? true : null;
    if (listingPurpose) {
      if (wantedPurpose === "إيجار" && listingPurpose !== "إيجار") return null;
      if (wantedPurpose === "تنازل" && listingPurpose !== "تنازل") return null;
      if ((wantedPurpose === "شراء" || wantedPurpose === "تمليك بالتقسيط") && listingPurpose !== "بيع") return null;
    }

    const checks = [];
    let score = 0;
    const add = (label, weight, state) => {
      if (state === true) score += weight;
      else if (state === null) score += Math.round(weight / 2);
      checks.push({ label, state });
    };

    add("نوع العقار", 25, true);
    add("الغرض", 20, purposeMatch);

    const wantedCity = normalizeMatchText(payload.city);
    const offerCity = normalizeMatchText(offer.city);
    const cityMatch = !wantedCity ? true : !offerCity ? null : wantedCity === offerCity;
    add("المركز / المدينة", 15, cityMatch);

    const wantedArea = normalizeMatchText(payload.area);
    const offerArea = normalizeMatchText(offer.area);
    const areaMatch = !wantedArea
      ? true
      : !offerArea
        ? null
        : (offerArea.includes(wantedArea) || wantedArea.includes(offerArea));
    add("المنطقة", 10, areaMatch);

    const maxPrice = Number(payload.max_total_price || 0);
    const offerPrice = Number(offer.total_price || 0);
    add("السعر الإجمالي", 15, !maxPrice ? true : (offer.price_on_request || !offerPrice ? null : offerPrice <= maxPrice));

    const maxUpfront = Number(payload.max_upfront || 0);
    // paid_amount already includes down_payment in the listing form; adding both would double-count it.
    const upfront = Number(offer.paid_amount || 0) + Number(offer.assignment_fee || 0);
    add("المبلغ المتاح مقدمًا", 5, !maxUpfront ? true : (!upfront ? null : upfront <= maxUpfront));

    const maxMonthly = Number(payload.max_monthly_installment || 0);
    const rawMonthly = offer.monthly_installment;
    const monthlyKnown = rawMonthly !== null && rawMonthly !== undefined && rawMonthly !== "";
    const monthly = Number(rawMonthly);
    if (wantedPurpose === "تمليك بالتقسيط") {
      // Sale listings do not currently store financing terms; show this as unknown, not a rejection.
      add("إمكانية التقسيط", 5, null);
    } else {
      // monthly_installment is currently used by the listing form for assignment offers only.
      const monthlyApplies = String(offer.listing_purpose || "").trim() === "تنازل";
      add("القسط الشهري", 5, !maxMonthly ? true : (!monthlyApplies || !monthlyKnown || !Number.isFinite(monthly) ? null : monthly <= maxMonthly));
    }

    const minBedrooms = Number(payload.min_bedrooms || 0);
    const bedrooms = Number(offer.bedrooms || 0);
    add("عدد غرف النوم", 5, !minBedrooms ? true : (!bedrooms ? null : bedrooms >= minBedrooms));

    return { offer, score, checks };
  }

  function rankedBuyerOffers(payload) {
    return offerRows
      .filter(row => row && row.status === "available")
      .map(row => scoreBuyerOffer(payload || {}, row))
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || Date.parse(b.offer.created_at || 0) - Date.parse(a.offer.created_at || 0));
  }

  async function loadMatchingOffers(force = false) {
    if (offersLoading || (offersLoaded && !force)) return;
    const admin = window.AsyutAdmin;
    if (!admin?.request) throw new Error("جلسة الإدارة غير جاهزة لقراءة العقارات المنشورة.");
    offersLoading = true;
    offersError = "";
    try {
      const query = "/rest/v1/property_offers?select=id,title,governorate,city,area,property_type,listing_purpose,total_price,price_on_request,paid_amount,assignment_fee,monthly_installment,bedrooms,status,created_at&status=eq.available&order=created_at.desc&limit=500";
      const rows = await admin.request(query);
      if (!Array.isArray(rows)) throw new Error("استجابة قائمة العقارات المنشورة غير صالحة.");
      offerRows = rows;
      offersLoaded = true;
    } catch (error) {
      offersError = error.message || "تعذر تحميل العقارات المنشورة للمطابقة.";
      throw error;
    } finally {
      offersLoading = false;
    }
  }

  function buyerCard(row) {
    const p = row.payload || {}, phone = esc(row.contact_phone || "");
    const matches = offersLoaded ? rankedBuyerOffers(p).filter(item => item.score >= 55) : [];
    const cards = matches.slice(0, 5).map(item => {
      const o = item.offer;
      const price = o.price_on_request ? "السعر عند التواصل" : (Number(o.total_price || 0) > 0 ? Number(o.total_price).toLocaleString("ar-EG-u-nu-latn") + " ج.م" : "غير محدد");
      const place = [o.city || o.governorate, o.area].filter(Boolean).join(" · ") || "أسيوط";
      const level = item.score >= 85 ? "مطابقة عالية" : item.score >= 70 ? "مطابقة جيدة" : "مطابقة محتملة";
      const signals = item.checks.map(check => '<span class="agi-match-chip ' + (check.state === true ? "is-pass" : check.state === null ? "is-unknown" : "is-miss") + '">' + (check.state === true ? "✓ " : check.state === null ? "◌ " : "– ") + esc(check.label) + '</span>').join("");
      return '<article class="agi-match-card"><div class="agi-match-card-head"><span class="agi-match-score">' + item.score + '%</span><span class="agi-match-level">' + level + '</span></div>'
        + '<h4>' + esc(o.title || "عرض عقاري") + '</h4><p>' + esc(o.property_type || "عقار") + ' · ' + esc(place) + '</p><p><b>السعر:</b> ' + esc(price) + (Number(o.monthly_installment || 0) > 0 ? ' · <b>القسط:</b> ' + esc(Number(o.monthly_installment).toLocaleString("ar-EG-u-nu-latn")) + ' ج.م' : '') + '</p>'
        + '<div class="agi-match-chips">' + signals + '</div><a class="agi-match-link" href="./property.html?id=' + encodeURIComponent(String(o.id)) + '" target="_blank" rel="noopener noreferrer">فتح الإعلان</a></article>';
    }).join("");
    const summary = !offersLoaded
      ? '<p class="agi-match-empty">' + esc(offersError || "جارٍ تجهيز قائمة العقارات للمطابقة.") + '</p>'
      : matches.length
        ? '<p class="agi-match-summary">تم العثور على ' + matches.length + ' عقار مناسب أو قريب من الطلب. أفضل النتائج أولًا.</p><div class="agi-match-list">' + cards + '</div>' + (matches.length > 5 ? '<p class="agi-match-empty">يظهر أفضل 5 نتائج من أصل ' + matches.length + '.</p>' : '')
        : '<p class="agi-match-empty">لا توجد عقارات منشورة مناسبة لهذا الطلب حاليًا. حدّث القائمة عند إضافة عقارات جديدة.</p>';
    return '<article class="agi-card" data-guest-buyer="' + esc(row.id) + '"><div class="agi-card-head"><div><span class="agi-kicker">طلب باحث عن عقار · ' + esc(date(row.created_at)) + '</span><h3>' + esc(row.contact_name) + '</h3></div><span class="agi-state">بانتظار التواصل</span></div>'
      + '<p>الهاتف: <a href="tel:' + phone + '">' + phone + '</a> · النوع: ' + esc(p.property_type || "أي نوع") + ' · الغرض: ' + esc(requestPurpose(p)) + '</p>'
      + '<p>المركز: ' + esc(p.city || "كل مراكز أسيوط") + ' · المنطقة: ' + esc(p.area || "غير محددة") + '</p>'
      + '<p>أقصى سعر: ' + esc(p.max_total_price || "غير محدد") + ' · المبلغ المتاح: ' + esc(p.max_upfront || "غير محدد") + ' · القسط: ' + esc(p.max_monthly_installment || "غير محدد") + '</p>'
      + '<p>تفاصيل: ' + esc(p.notes || "لا توجد تفاصيل إضافية.") + '</p>'
      + '<details class="agi-match-panel"><summary>العقارات المطابقة <strong>' + (offersLoaded ? matches.length : "—") + '</strong></summary><div class="agi-match-content">' + summary + '</div></details>'
      + '<div class="agi-actions"><button type="button" class="btn btn-gold" data-guest-buyer-decision="contacted" data-id="' + esc(row.id) + '">تم التواصل</button><button type="button" class="btn btn-outline-dark" data-guest-buyer-decision="rejected" data-id="' + esc(row.id) + '">إغلاق الطلب</button></div></article>';
  }
  function render() {
    const properties=root.querySelector("[data-guest-properties]");
    const services=root.querySelector("[data-guest-services]");
    const buyers=root.querySelector("[data-guest-buyers]");
    const pc=root.querySelector("[data-guest-property-count]");
    const sc=root.querySelector("[data-guest-service-count]");
    const bc=root.querySelector("[data-guest-buyer-count]");
    if(pc) pc.textContent=String(propertyRows.length);
    if(sc) sc.textContent=String(serviceRows.length);
    if(bc) bc.textContent=String(buyerRows.length);
    const cleanupButton=root.querySelector("[data-guest-cleanup]"); if(cleanupButton) cleanupButton.hidden=role!=="owner";
    if(properties) properties.innerHTML=propertyRows.map(propertyCard).join("")||'<p class="agi-empty">لا توجد إعلانات عقارية من زوار تنتظر المراجعة.</p>';
    if(services) services.innerHTML=serviceRows.map(serviceCard).join("")||'<p class="agi-empty">لا توجد إعلانات خدمات من زوار تنتظر المراجعة.</p>';
    if(buyers) buyers.innerHTML=buyerRows.map(buyerCard).join("")||'<p class="agi-empty">لا توجد طلبات باحثين تنتظر المراجعة.</p>';
  }
  async function load(force=false) {
    if(busy || (loaded&&!force)) return;
    busy=true; status("جارٍ تحميل طلبات الزوار...");
    try {
      const data=await call("admin-list");
      role=data.role||"unknown";
      propertyRows=Array.isArray(data.properties)?data.properties:[];
      serviceRows=Array.isArray(data.services)?data.services:[];
      buyerRows=Array.isArray(data.buyers)?data.buyers:[];
      updateQueueCount(propertyRows, serviceRows, buyerRows);
      if(buyerRows.length) {
        try { await loadMatchingOffers(force); }
        catch(error) { console.warn("تعذر تحديث مطابقة العقارات:", error); }
      }
      render(); loaded=true;
      const withMatches=offersLoaded?buyerRows.filter(row=>rankedBuyerOffers(row.payload||{}).some(item=>item.score>=55)).length:0;
      const baseMessage=role==="owner"?"يمكنك مراجعة الإعلانات ونشر المقبول منها، ومتابعة طلبات الباحثين.":"يمكنك متابعة طلبات الباحثين ومراجعة بيانات الإعلانات؛ النشر النهائي متاح لمالك المنصة.";
      status(buyerRows.length && offersLoaded
        ? baseMessage+" تم فحص "+offerRows.length+" إعلانًا منشورًا، وظهر تطابق لعدد "+withMatches+" من "+buyerRows.length+" طلبًا."
        : offersError ? baseMessage+" تعذّر تحميل العقارات للمطابقة: "+offersError : baseMessage);
    } catch(error) { status(error.message||"تعذر تحميل طلبات الزوار."); }
    finally {
      busy=false;
      if (pendingListRefresh) {
        pendingListRefresh = false;
        if (guestIntakeViewIsOpen()) refreshGuestListForArrival(1);
      }
    }
  }
  root.addEventListener("click",async event=>{
    const cleanupButton=event.target.closest("[data-guest-cleanup]");
    if(cleanupButton&&!busy) {
      if(!confirm("تنظيف الملفات الخاصة الأقدم من 7 أيام التي لا ترتبط بطلب عقار ما زال قيد المراجعة؟"))return;
      busy=true; cleanupButton.disabled=true; status("جارٍ فحص الملفات المؤقتة...");
      try {
        const result=await call("admin-cleanup");
        status("تم تنظيف "+Number(result.removed||0)+" ملف مؤقت. الطلبات التي ما زالت قيد المراجعة لم تتأثر.");
      } catch(error) { status(error.message||"تعذر تنظيف الملفات المؤقتة."); }
      finally { busy=false; cleanupButton.disabled=false; }
      return;
    }
    const button=event.target.closest("[data-guest-property-decision], [data-guest-service-decision], [data-guest-buyer-decision]");
    if(!button||busy)return;
    const id=button.dataset.id, pd=button.dataset.guestPropertyDecision, sd=button.dataset.guestServiceDecision, bd=button.dataset.guestBuyerDecision;
    if((pd||sd)&&!button.closest(".agi-card")?.querySelector("details.agi-review-details")?.open){status("افتح التفاصيل الكاملة وراجع البيانات والصور والمستندات قبل اتخاذ القرار.");return;}
    if(pd&&!confirm(pd==="approve"?"اعتماد إعلان الزائر ونشره؟ ستُنقل الصور والفيديو من التخزين الخاص إلى مساحة الإعلانات العامة.":"رفض طلب الإعلان وحذف ملفاته المؤقتة؟"))return;
    if(sd&&!confirm(sd==="approve"?"اعتماد إعلان الخدمة ونشره في سوق الخدمات؟ ستُنقل الصور من التخزين الخاص، ولن يظهر رقم التواصل إلا وفق موافقة صاحبه.":"رفض طلب الخدمة وحذف صوره المؤقتة؟"))return;
    if(bd&&!confirm(bd==="contacted"?"تأكيد أنه تم التواصل مع الباحث؟":"إغلاق طلب الباحث؟"))return;
    busy=true; button.disabled=true; status("جارٍ تنفيذ قرار المراجعة...");
    try {
      if(pd) {
        const result=await call("admin-review-property",{id,decision:pd});
        status(result.status==="approved"?(result.temporary_file_cleanup_pending?"تم نشر الإعلان، لكن بقيت صور مؤقتة تحتاج تنظيفًا آمنًا.":"تم نشر إعلان الزائر بنجاح."):(result.temporary_file_cleanup_pending?"تم رفض الطلب، لكن بقيت ملفات مؤقتة تحتاج تنظيفًا.":"تم رفض طلب الإعلان."));
      } else if(sd) {
        const result=await call("admin-review-service",{id,decision:sd});
        status(result.status==="approved"?(result.temporary_file_cleanup_pending?"تم نشر إعلان الخدمة، لكن بقيت صور خاصة تحتاج تنظيفًا آمنًا.":"تم نشر إعلان الخدمة في سوق الخدمات."):(result.temporary_file_cleanup_pending?"تم رفض الخدمة، لكن بقيت صور مؤقتة تحتاج تنظيفًا.":"تم رفض طلب الخدمة."));
      } else {
        await call("admin-review-buyer",{id,decision:bd});
        status(bd==="contacted"?"تم تسجيل التواصل مع الباحث.":"تم إغلاق طلب الباحث.");
      }
      loaded=false; busy=false; await load(true);
    } catch(error) { status(error.message||"تعذر تنفيذ قرار المراجعة."); button.disabled=false; }
    finally { busy=false; }
  });
  window.addEventListener("asyut:admin-view",event=>{if(event.detail?.name==="guest-intake")load();});
  root.querySelector("[data-guest-refresh]")?.addEventListener("click",()=>load(true));
})();
