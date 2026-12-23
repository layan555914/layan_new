import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "asyut-guest-intake";
const PUBLIC_BUCKET = "layan_real_estat";
const PUBLIC_VIDEO_BUCKET = "layan_property_videos";
const allowedOrigins = new Set([
  "https://asyutq.com",
  "https://www.asyutq.com",
  "https://layannew-git-fix-restore-public-buyer-reque-da74d5-mostafa-6511.vercel.app",
  "https://layannew-git-feat-property-text-details-vid-0e5316-mostafa-6511.vercel.app",
  "https://layan-mdfd2oc5w-mostafa-6511.vercel.app",
]);
const originAllowed = (origin: string | null) => !origin || allowedOrigins.has(origin)
  || /^https:\/\/layan[a-z0-9-]*-mostafa-6511\.vercel\.app$/i.test(origin);
function allowedOwnerVideoPath(path: string, ownerId: string) {
  return new RegExp("^owner-pending/" + ownerId + "/videos/[0-9a-f-]{36}\\.mp4$", "i").test(path);
}
const json = (body: unknown, status = 200, origin: string | null = null) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    ...(origin && originAllowed(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  },
});
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const phonePattern = /^[0-9+() -]{7,20}$/;
const cleanString = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const extFor = (mime: string) => mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : mime === "application/pdf" ? "pdf" : mime === "video/mp4" ? "mp4" : "";

function serviceKeyFromEnv() {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || keys.default || "";
  } catch {
    return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  }
}
async function fingerprint(req: Request, secret: string) {
  const forwarded = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
  const userAgent = cleanString(req.headers.get("user-agent"), 180);
  const source = forwarded ? forwarded : "no-ip:" + userAgent;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(source));
  return [...new Uint8Array(signature)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function nonNegative(p: Record<string, unknown>, key: string, max = 1000000000) {
  if (p[key] === undefined || p[key] === null || p[key] === "") return true;
  const n = Number(p[key]);
  return Number.isFinite(n) && n >= 0 && n <= max;
}
function youtubeVideoId(raw: unknown) {
  const value = cleanString(raw, 2048);
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return "";
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const parts = parsed.pathname.split("/").filter(Boolean);
    const id = host === "youtu.be" ? parts[0] || ""
      : ["youtube.com", "m.youtube.com", "youtube-nocookie.com"].includes(host)
        ? (parsed.pathname === "/watch" ? parsed.searchParams.get("v") || ""
          : ["shorts", "embed"].includes(parts[0]) ? parts[1] || "" : "")
        : "";
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}
function validPropertyPayload(p: Record<string, unknown>) {
  const project = /مشروع/.test(String(p.property_type || ""));
  const priceOnRequest = p.price_on_request === true;
  const exchangeWithoutDifference = p.listing_purpose === "استبدال"
    && p.total_price !== undefined && p.total_price !== null && p.total_price !== ""
    && Number(p.total_price) === 0;
  const textDetailsOk = ["area_details", "bedrooms_details", "price_details"].every(key => String(p[key] || "").length <= 240);
  const videoUrlOk = !p.video_url || Boolean(youtubeVideoId(p.video_url));
  const numericOk = ["area_m2","bedrooms","bathrooms","monthly_installment","rental_security_deposit",
    "rental_minimum_months","total_price","down_payment","paid_amount","remaining_amount",
    "remaining_installments","assignment_fee","assignment_fee_percentage","discount_amount","discount_percent"]
    .every(key => nonNegative(p,key));
  const building = ["عمارة", "برج"].includes(String(p.property_type || ""));
  const buildingKeys = ["building_floors", "building_units_count", "building_available_units_count"];
  const buildingIntegersOk = building
    ? buildingKeys.every(key => {
        if (p[key] === undefined || p[key] === null || p[key] === "") return true;
        const n = Number(p[key]);
        return Number.isInteger(n) && n >= (key === "building_available_units_count" ? 0 : 1)
          && n <= (key === "building_floors" ? 200 : 10000);
      })
    : buildingKeys.every(key => p[key] === undefined || p[key] === null || p[key] === "");
  const totalBuildingUnits = p.building_units_count == null || p.building_units_count === "" ? null : Number(p.building_units_count);
  const availableBuildingUnits = p.building_available_units_count == null || p.building_available_units_count === "" ? null : Number(p.building_available_units_count);
  const buildingCountsConsistent = availableBuildingUnits === null || totalBuildingUnits === null
    || availableBuildingUnits <= totalBuildingUnits;
  const lat = p.latitude == null || p.latitude === "" ? null : Number(p.latitude);
  const lng = p.longitude == null || p.longitude === "" ? null : Number(p.longitude);
  return cleanString(p.title, 180).length >= 5
    && String(p.title || "").length <= 180
    && ["بيع", "إيجار", "تنازل", "استبدال"].includes(String(p.listing_purpose))
    && cleanString(p.property_type, 80).length >= 2
    && cleanString(p.city, 100).length >= 2
    && cleanString(p.area, 100).length >= 2
    && cleanString(p.contact_name, 120).length >= 2
    && phonePattern.test(cleanString(p.contact_phone, 20))
    && typeof p.contact_consent === "boolean"
    && String(p.description || "").length <= 3000
    && textDetailsOk
    && videoUrlOk
    && numericOk
    && buildingIntegersOk
    && buildingCountsConsistent
    && (priceOnRequest || project || exchangeWithoutDifference || Number(p.total_price) > 0)
    && (p.listing_purpose !== "تنازل" || Number(p.paid_amount || 0) >= Number(p.down_payment || 0))
    && ((lat === null && lng === null) || (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180));
}
function validBuyerPayload(p: Record<string, unknown>) {
  return cleanString(p.contact_name, 120).length >= 2
    && phonePattern.test(cleanString(p.contact_phone, 20))
    && cleanString(p.property_type, 80).length >= 2
    && cleanString(p.city, 100).length <= 100
    && cleanString(p.area, 100).length <= 100
    && String(p.notes || "").length <= 500
    && (p.public_listing_consent === undefined || typeof p.public_listing_consent === "boolean")
    && ["max_total_price","max_upfront","max_monthly_installment","min_bedrooms"].every(key => nonNegative(p,key,1000000000));
}
function validServicePayload(p: Record<string, unknown>) {
  const categories = [
    "مواد البناء والتشطيب",
    "الأثاث والفرش وتجهيز الوحدات",
    "الصيانة وإدارة العقارات",
    "الاستشارات والخدمات العقارية",
    "مكاتب التصميم الهندسي",
    "مهندسو الديكور والتصميم الداخلي",
    "السيراميك والبورسلين والأدوات الصحية",
    "الإضاءة ووحدات الإنارة",
    "الستائر والمفروشات",
  ];
  const details = p.details && typeof p.details === "object" && !Array.isArray(p.details)
    ? p.details as Record<string, unknown> : null;
  const detailsOk = Boolean(details) && Object.entries(details as Record<string, unknown>).length <= 30
    && Object.entries(details as Record<string, unknown>).every(([key, value]) =>
      /^[\w\u0600-\u06FF-]{1,80}$/.test(key) && String(value ?? "").length <= 240);
  const lat = p.latitude == null || p.latitude === "" ? null : Number(p.latitude);
  const lng = p.longitude == null || p.longitude === "" ? null : Number(p.longitude);
  return categories.includes(String(p.category || ""))
    && ["خدمة", "منتج أو توريد"].includes(String(p.listing_type || ""))
    && cleanString(p.title, 180).length >= 4
    && String(p.title || "").length <= 180
    && cleanString(p.description, 3000).length >= 20
    && String(p.description || "").length <= 3000
    && cleanString(p.city, 100).length >= 2
    && cleanString(p.city, 100).length <= 100
    && String(p.area || "").length <= 120
    && String(p.property_type || "").length <= 100
    && String(p.price_period || "").length <= 30
    && (p.price == null || p.price === "" || nonNegative(p, "price"))
    && cleanString(p.contact_name, 120).length >= 2
    && phonePattern.test(cleanString(p.contact_phone, 30))
    && (!p.whatsapp || phonePattern.test(cleanString(p.whatsapp, 30)))
    && typeof p.contact_public_consent === "boolean"
    && detailsOk
    && ((lat === null && lng === null)
      || (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)
        && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180));
}
function allowedPath(path: string, id: string, kind: "images" | "documents" | "videos") {
  const ext = kind === "images" ? "jpg" : kind === "videos" ? "mp4" : "(pdf|jpg|png)";
  return new RegExp("^pending/" + id + "/" + kind + "/[0-9a-f-]{36}\\." + ext + "$", "i").test(path);
}
async function adminContext(req: Request, supabaseUrl: string, publicKey: string) {
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) throw new Error("سجّل الدخول بحساب الإدارة أولًا.");
  const userClient = createClient(supabaseUrl, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const token = authorization.slice(7);
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) throw new Error("جلسة الإدارة غير صالحة.");
  const { data: role, error: roleError } = await userClient.rpc("layan_admin_whoami");
  if (roleError || !["owner", "admin"].includes(String(role))) throw new Error("هذا الحساب غير مخوّل لإدارة طلبات الزوار.");
  return { userClient, role: String(role) };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin && !originAllowed(origin)) return new Response("Origin not allowed", { status: 403 });
    return new Response("ok", { headers: { "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", ...(origin ? { "Access-Control-Allow-Origin": origin } : {}) } });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);
  if (origin && !originAllowed(origin)) return json({ error: "Origin not allowed" }, 403, origin);
  const requestUrl = new URL(req.url);
  const isRawUpload = requestUrl.searchParams.get("action") === "upload-file";
  const isOwnerVideoUpload = requestUrl.searchParams.get("action") === "owner-upload-video";
  const uploadKind = requestUrl.searchParams.get("kind") || "";
  const rawUploadLimit = uploadKind === "videos" || isOwnerVideoUpload ? 15 * 1024 * 1024 : 5 * 1024 * 1024;
  if (Number(req.headers.get("content-length") || 0) > (isRawUpload || isOwnerVideoUpload ? rawUploadLimit : 1024 * 1024)) {
    return json({ error: "حجم الطلب أكبر من المسموح." }, 413, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const publicKey = String(req.headers.get("apikey") || "");
  const serviceKey = serviceKeyFromEnv();
  if (!supabaseUrl || !publicKey || !serviceKey) {
    return json({ error: "تعذر التحقق من إعدادات الاتصال." }, 401, origin);
  }
  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  async function promoteGuestVideo(submission: Record<string, any>, offerId: number) {
    const privatePath = String(submission?.payload?.video_path || "");
    if (!privatePath) return null;
    const submissionId = String(submission.id || "");
    if (!uuidPattern.test(submissionId) || !allowedPath(privatePath, submissionId, "videos")) {
      throw new Error("مسار فيديو الزائر غير صالح.");
    }
    const fileName = privatePath.split("/").pop() || "";
    const publicPath = "offers/guest/" + submissionId + "/" + fileName;
    const publicUrl = service.storage.from(PUBLIC_VIDEO_BUCKET).getPublicUrl(publicPath).data.publicUrl;
    const { data: currentOffer, error: currentError } = await service.from("property_offers")
      .select("video_url").eq("id", offerId).maybeSingle();
    if (currentError) throw new Error("تعذر التحقق من فيديو الإعلان المنشور.");
    if (currentOffer?.video_url === publicUrl) return publicUrl;

    const { data: file, error: downloadError } = await service.storage.from(BUCKET).download(privatePath);
    if (downloadError || !file) throw new Error("تعذر قراءة فيديو الزائر المحفوظ للمراجعة.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length < 12 || String.fromCharCode(...bytes.slice(4, 8)) !== "ftyp") {
      throw new Error("ملف الفيديو المرفوع ليس MP4 سليمًا.");
    }
    const { error: uploadError } = await service.storage.from(PUBLIC_VIDEO_BUCKET).upload(publicPath, bytes, {
      contentType: "video/mp4", upsert: true,
    });
    if (uploadError) throw new Error("تعذر نقل فيديو العقار إلى مساحة الإعلانات المنشورة.");
    const { error: updateError } = await service.from("property_offers").update({ video_url: publicUrl }).eq("id", offerId);
    if (updateError) {
      // The database may have committed the update even when the HTTP response was lost.
      // Confirm the stored URL before deciding the operation failed. Never delete the
      // public object on an uncertain result: a concurrent/retried approval may already
      // reference this deterministic path, and deleting it would break the published ad.
      const { data: confirmedOffer, error: confirmationError } = await service
        .from("property_offers").select("video_url").eq("id", offerId).maybeSingle();
      if (!confirmationError && confirmedOffer?.video_url === publicUrl) return publicUrl;

      console.error(
        "تعذر تأكيد ربط فيديو زائر؛ تم الاحتفاظ بالملف العام لإعادة المحاولة.",
        updateError.message,
        confirmationError?.message || "رابط الفيديو لم يظهر بعد في الإعلان."
      );
      throw new Error("تعذر تأكيد ربط فيديو الزائر بالإعلان. تم الاحتفاظ بالملف لإعادة المحاولة من شاشة المراجعة.");
    }
    return publicUrl;
  }

  try {
    if (isOwnerVideoUpload) {
      const authorization = req.headers.get("Authorization") || "";
      if (!authorization.startsWith("Bearer ")) return json({ error: "سجّل الدخول أولًا قبل رفع فيديو العقار." }, 401, origin);
      const ownerClient = createClient(supabaseUrl, publicKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: authorization } },
      });
      const { data: ownerData, error: ownerError } = await ownerClient.auth.getUser(authorization.slice(7));
      if (ownerError || !ownerData.user) return json({ error: "جلسة الحساب غير صالحة. سجّل الدخول من جديد." }, 401, origin);
      const mime = String(req.headers.get("content-type") || "").split(";")[0].trim();
      if (mime !== "video/mp4") return json({ error: "ارفع فيديو MP4 فقط." }, 400, origin);
      const fp = await fingerprint(req, serviceKey);
      const { data: allowed, error: limitError } = await service.rpc("layan_guest_take_rate_slot", {
        p_kind: "upload", p_fingerprint_hash: fp, p_limit: 15, p_window_minutes: 60,
      });
      if (limitError || allowed !== true) return json({ error: "تم تجاوز عدد محاولات رفع الملفات. حاول لاحقًا." }, 429, origin);
      const reader = req.body?.getReader();
      if (!reader) return json({ error: "ملف الفيديو غير موجود." }, 400, origin);
      const chunks: Uint8Array[] = []; let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > 15 * 1024 * 1024) {
          await reader.cancel();
          return json({ error: "حجم الفيديو يجب ألا يتجاوز 15 ميجابايت." }, 413, origin);
        }
        chunks.push(value);
      }
      reader.releaseLock();
      if (totalBytes < 12) return json({ error: "ملف الفيديو غير صالح." }, 400, origin);
      const bytes = new Uint8Array(totalBytes); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      if (String.fromCharCode(...bytes.slice(4, 8)) !== "ftyp") return json({ error: "محتوى الملف لا يبدو فيديو MP4 سليمًا." }, 400, origin);
      const path = "owner-pending/" + ownerData.user.id + "/videos/" + crypto.randomUUID() + ".mp4";
      const { error: uploadError } = await service.storage.from(BUCKET).upload(path, bytes, {
        contentType: "video/mp4", upsert: false,
      });
      if (uploadError) return json({ error: "تعذر حفظ الفيديو في المساحة الخاصة." }, 500, origin);
      return json({ path }, 201, origin);
    }

    if (requestUrl.searchParams.get("action") === "upload-file") {
      const submissionId = String(requestUrl.searchParams.get("submission_id") || "");
      const kind = String(requestUrl.searchParams.get("kind") || "");
      if (cleanString(requestUrl.searchParams.get("honeypot"), 200) !== "") return json({ error: "تعذر التحقق من الطلب." }, 400, origin);
      const mime = String(req.headers.get("content-type") || "").split(";")[0].trim();
      const ext = extFor(mime);
      if (!uuidPattern.test(submissionId) || !["images", "documents", "videos"].includes(kind)) {
        return json({ error: "بيانات رفع الملف غير صالحة." }, 400, origin);
      }
      const isImage = kind === "images";
      const isVideo = kind === "videos";
      if (!ext || (isImage && mime !== "image/jpeg") || (isVideo && mime !== "video/mp4") || (!isImage && !isVideo && !["application/pdf","image/jpeg","image/png"].includes(mime))) {
        return json({ error: "نوع الملف غير مسموح." }, 400, origin);
      }
      const fp = await fingerprint(req, serviceKey);
      const { data: allowed, error: limitError } = await service.rpc("layan_guest_take_rate_slot", {
        p_kind: "upload", p_fingerprint_hash: fp, p_limit: 15, p_window_minutes: 60,
      });
      if (limitError || allowed !== true) return json({ error: "تم تجاوز عدد محاولات رفع الملفات. حاول لاحقًا." }, 429, origin);
      const maxSize = isVideo ? 15 * 1024 * 1024 : 5 * 1024 * 1024;
      const reader = req.body?.getReader();
      if (!reader) return json({ error: "ملف الرفع غير موجود." }, 400, origin);
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxSize) {
          await reader.cancel();
          return json({ error: isVideo ? "حجم الفيديو يجب ألا يتجاوز 15 ميجابايت." : "حجم الملف يجب ألا يتجاوز 5 ميجابايت." }, 413, origin);
        }
        chunks.push(value);
      }
      reader.releaseLock();
      if (totalBytes < (isImage ? 4 : isVideo ? 12 : 8)) {
        return json({ error: isVideo ? "حجم الفيديو غير صالح." : "حجم الملف يجب ألا يتجاوز 5 ميجابايت." }, 413, origin);
      }
      const bytes = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const validSignature = mime === "image/jpeg"
        ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : mime === "image/png"
          ? bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
          : mime === "video/mp4"
            ? String.fromCharCode(...bytes.slice(4, 8)) === "ftyp"
            : bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
      if (!validSignature) return json({ error: "محتوى الملف لا يطابق نوعه الحقيقي." }, 400, origin);
      const objectPath = "pending/" + submissionId + "/" + kind + "/" + crypto.randomUUID() + "." + ext;
      const { error: uploadError } = await service.storage.from(BUCKET).upload(objectPath, bytes, {
        contentType: mime, upsert: false,
      });
      if (uploadError) return json({ error: "تعذر حفظ الملف المؤقت." }, 500, origin);
      return json({ path: objectPath }, 201, origin);
    }

    const input = await req.json();
    const action = String(input?.action || "");
    const id = String(input?.submission_id || input?.id || "");
    const fp = await fingerprint(req, serviceKey);

    if (action === "owner-delete-video") {
      const authorization = req.headers.get("Authorization") || "";
      if (!authorization.startsWith("Bearer ")) return json({ error: "سجّل الدخول أولًا." }, 401, origin);
      const ownerClient = createClient(supabaseUrl, publicKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: authorization } },
      });
      const { data: ownerData, error: ownerError } = await ownerClient.auth.getUser(authorization.slice(7));
      const path = String(input.path || "");
      if (ownerError || !ownerData.user) return json({ error: "جلسة الحساب غير صالحة." }, 401, origin);
      if (!allowedOwnerVideoPath(path, ownerData.user.id)) return json({ error: "لا يمكنك حذف ملف لا يخص حسابك." }, 403, origin);
      const [directRefs, pendingRefs] = await Promise.all([
        service.from("property_offers").select("id").eq("owner_id", ownerData.user.id).eq("video_staging_path", path).limit(1),
        service.from("property_offers").select("id").eq("owner_id", ownerData.user.id).contains("pending_update", { video_staging_path: path }).limit(1),
      ]);
      if (directRefs.error || pendingRefs.error) return json({ error: "تعذر التأكد من ارتباط الفيديو بإعلان قبل الحذف." }, 500, origin);
      if ((directRefs.data || []).length || (pendingRefs.data || []).length) {
        return json({ error: "لا يمكن حذف فيديو ما زال مرتبطًا بإعلان أو تعديل قيد المراجعة." }, 409, origin);
      }
      const { error } = await service.storage.from(BUCKET).remove([path]);
      if (error) return json({ error: "تعذر حذف الفيديو المؤقت." }, 500, origin);
      return json({ deleted: true }, 200, origin);
    }

    if (action === "admin-preview-owner-video") {
      const { role } = await adminContext(req, supabaseUrl, publicKey);
      if (!["owner","admin"].includes(role)) return json({ error: "معاينة فيديو المراجعة غير متاحة لهذا الحساب." }, 403, origin);
      const kind = String(input.kind || ""), offerId = Number(input.id);
      if (!Number.isSafeInteger(offerId) || offerId < 1 || !["new","edit"].includes(kind)) return json({ error: "بيانات المعاينة غير صالحة." }, 400, origin);
      let row: any = null;
      if (kind === "new") {
        const result = await service.from("property_offers").select("owner_id,video_staging_path,status").eq("id", offerId).maybeSingle();
        if (result.error) return json({ error: "تعذر قراءة بيانات الفيديو المعلّق." }, 500, origin);
        row = result.data;
      } else {
        const result = await service.from("property_offers").select("owner_id,pending_update,update_status").eq("id", offerId).maybeSingle();
        if (result.error) return json({ error: "تعذر قراءة بيانات تعديل الفيديو." }, 500, origin);
        row = result.data;
      }
      const stagedPath = kind === "new" ? String(row?.video_staging_path || "") : String(row?.pending_update?.video_staging_path || "");
      if (!row?.owner_id || !allowedOwnerVideoPath(stagedPath, String(row.owner_id))) return json({ error: "لا يوجد فيديو خاص ينتظر المعاينة." }, 404, origin);
      const { data, error } = await service.storage.from(BUCKET).createSignedUrl(stagedPath, 300);
      if (error || !data?.signedUrl) return json({ error: "تعذر إنشاء معاينة مؤقتة للفيديو." }, 500, origin);
      return json({ preview_url: data.signedUrl, expires_in: 300 }, 200, origin);
    }

    if (action === "admin-review-owner-video") {
      const { userClient, role } = await adminContext(req, supabaseUrl, publicKey);
      const kind = String(input.kind || ""), decision = String(input.decision || ""), offerId = Number(input.id);
      if (role !== "owner" || !Number.isSafeInteger(offerId) || offerId < 1
          || !["new","edit"].includes(kind) || !["approve","reject"].includes(decision)) {
        return json({ error: "اعتماد أو رفض فيديوهات العقارات متاح لمالك المنصة فقط." }, 403, origin);
      }
      let row: any = null;
      if (kind === "new") {
        const result = await service.from("property_offers").select("owner_id,video_staging_path,status,verification_status,video_url").eq("id", offerId).maybeSingle();
        if (result.error) return json({ error: "تعذر قراءة الإعلان." }, 500, origin);
        row = result.data;
        if (row?.status === "available" && !row?.video_staging_path) return json({ status: "approved", already_processed: true }, 200, origin);
      } else {
        const result = await service.from("property_offers").select("owner_id,pending_update,update_status").eq("id", offerId).maybeSingle();
        if (result.error) return json({ error: "تعذر قراءة التعديل." }, 500, origin);
        row = result.data;
        if (row?.update_status !== "pending" && !row?.pending_update?.video_staging_path) return json({ status: "approved", already_processed: true }, 200, origin);
      }
      const stagedPath = kind === "new" ? String(row?.video_staging_path || "") : String(row?.pending_update?.video_staging_path || "");
      const ownerId = String(row?.owner_id || "");
      if (!ownerId || !allowedOwnerVideoPath(stagedPath, ownerId)) return json({ error: "الفيديو الخاص غير موجود أو لم يعد مرتبطًا بهذا الطلب." }, 409, origin);

      if (decision === "reject") {
        const { error } = await userClient.rpc("layan_admin_review_owner_video", {
          p_kind: kind, p_id: offerId, p_staging_path: stagedPath,
          p_public_url: null, p_decision: "reject", p_notes: cleanString(input.note, 500),
        });
        if (error) return json({ error: error.message || "تعذر رفض الفيديو." }, 400, origin);
        const { error: cleanupError } = await service.storage.from(BUCKET).remove([stagedPath]);
        return json({ status: "rejected", temporary_file_cleanup_pending: Boolean(cleanupError) }, 200, origin);
      }

      const { data: privateFile, error: downloadError } = await service.storage.from(BUCKET).download(stagedPath);
      if (downloadError || !privateFile) return json({ error: "تعذر قراءة فيديو MP4 الخاص." }, 500, origin);
      const bytes = new Uint8Array(await privateFile.arrayBuffer());
      if (bytes.length < 12 || String.fromCharCode(...bytes.slice(4, 8)) !== "ftyp") return json({ error: "ملف الفيديو الخاص ليس MP4 سليمًا." }, 400, origin);
      const publicPath = "offers/" + ownerId + "/videos/" + crypto.randomUUID() + ".mp4";
      const { error: uploadError } = await service.storage.from(PUBLIC_VIDEO_BUCKET).upload(publicPath, bytes, { contentType: "video/mp4", upsert: false });
      if (uploadError) return json({ error: "تعذر تجهيز الفيديو للنشر." }, 500, origin);
      const publicUrl = service.storage.from(PUBLIC_VIDEO_BUCKET).getPublicUrl(publicPath).data.publicUrl;
      const { error: reviewError } = await userClient.rpc("layan_admin_review_owner_video", {
        p_kind: kind, p_id: offerId, p_staging_path: stagedPath,
        p_public_url: publicUrl, p_decision: "approve", p_notes: null,
      });
      if (reviewError) {
        const check = await service.from("property_offers").select("video_url,status,update_status").eq("id", offerId).maybeSingle();
        let linked = false;
        if (!check.error && check.data?.video_url === publicUrl) linked = kind === "new" ? check.data?.status === "available" : check.data?.update_status !== "pending";
        if (!linked) {
          if (!check.error && check.data?.video_url !== publicUrl) {
            const { error: orphanError } = await service.storage.from(PUBLIC_VIDEO_BUCKET).remove([publicPath]);
            if (orphanError) console.warn("تعذر تنظيف فيديو عام لم يرتبط بإعلان:", orphanError.message);
          }
          return json({ error: reviewError.message || "تعذر اعتماد الفيديو. لم يتغير الإعلان المنشور." }, 400, origin);
        }
      }
      const { error: cleanupError } = await service.storage.from(BUCKET).remove([stagedPath]);
      return json({ status: "approved", temporary_file_cleanup_pending: Boolean(cleanupError) }, 200, origin);
    }

    if (action === "submit-property") {
      if (!uuidPattern.test(id) || cleanString(input.honeypot, 200) !== "" || !input.payload || typeof input.payload !== "object" || Array.isArray(input.payload) || !validPropertyPayload(input.payload)) {
        return json({ error: "راجع بيانات العقار وبيانات التواصل قبل الإرسال." }, 400, origin);
      }
      const imagePaths = Array.isArray(input.image_paths) ? input.image_paths.map(String) : [];
      const documentPaths = Array.isArray(input.document_paths) ? input.document_paths.map(String) : [];
      const videoPath = String(input.payload.video_path || "");
      if (imagePaths.length > 8 || documentPaths.length > 5
          || new Set(imagePaths).size !== imagePaths.length || new Set(documentPaths).size !== documentPaths.length
          || imagePaths.some((p: string) => !allowedPath(p, id, "images"))
          || documentPaths.some((p: string) => !allowedPath(p, id, "documents"))
          || (videoPath !== "" && !allowedPath(videoPath, id, "videos"))) {
        return json({ error: "قائمة الصور أو المستندات غير صالحة." }, 400, origin);
      }
      const mediaLists = [["images", imagePaths], ["documents", documentPaths], ["videos", videoPath ? [videoPath] : []] ] as const;
      for (const [kind, paths] of mediaLists) {
        if (!paths.length) continue;
        const { data: files, error } = await service.storage.from(BUCKET).list("pending/" + id + "/" + kind, { limit: 20 });
        if (error) return json({ error: "تعذر التحقق من الملفات المرفوعة." }, 500, origin);
        const found = new Set((files || []).map((file: { name: string }) => "pending/" + id + "/" + kind + "/" + file.name));
        if (paths.some((path: string) => !found.has(path))) return json({ error: "لم يكتمل رفع إحدى الصور أو المستندات." }, 400, origin);
      }
      const { data: allowed, error: limitError } = await service.rpc("layan_guest_take_rate_slot", {
        p_kind: "property", p_fingerprint_hash: fp, p_limit: 3, p_window_minutes: 60,
      });
      if (limitError || allowed !== true) return json({ error: "تم تجاوز عدد إعلانات الزوار المسموح به مؤقتًا." }, 429, origin);
      const { data, error } = await service.rpc("layan_guest_submit_property", {
        p_id: id, p_payload: input.payload, p_image_paths: imagePaths,
        p_document_paths: documentPaths, p_fingerprint_hash: fp,
      });
      if (error) return json({ error: error.message || "تعذر استقبال الإعلان." }, 400, origin);
      return json({ id: data, status: "pending" }, 201, origin);
    }

    if (action === "submit-buyer") {
      if (!uuidPattern.test(id) || cleanString(input.honeypot, 200) !== "" || !input.payload || typeof input.payload !== "object" || Array.isArray(input.payload) || !validBuyerPayload(input.payload)) {
        return json({ error: "أكمل بيانات طلب البحث ووسيلة التواصل." }, 400, origin);
      }
      const { data: allowed, error: limitError } = await service.rpc("layan_guest_take_rate_slot", {
        p_kind: "buyer", p_fingerprint_hash: fp, p_limit: 5, p_window_minutes: 60,
      });
      if (limitError || allowed !== true) return json({ error: "تم تجاوز عدد طلبات البحث المسموح به مؤقتًا." }, 429, origin);
      const { data, error } = await service.rpc("layan_guest_submit_buyer", {
        p_id: id, p_payload: input.payload, p_fingerprint_hash: fp,
      });
      if (error) return json({ error: error.message || "تعذر استقبال طلب البحث." }, 400, origin);
      return json({ id: data, status: "pending" }, 201, origin);
    }

    if (action === "submit-service") {
      if (!uuidPattern.test(id) || cleanString(input.honeypot, 200) !== ""
          || !input.payload || typeof input.payload !== "object" || Array.isArray(input.payload)
          || !validServicePayload(input.payload)) {
        return json({ error: "راجع بيانات الخدمة وبيانات التواصل قبل الإرسال. إظهار رقم التواصل للعامة اختياري." }, 400, origin);
      }
      const imagePaths = Array.isArray(input.image_paths) ? input.image_paths.map(String) : [];
      if (imagePaths.length > 5 || new Set(imagePaths).size !== imagePaths.length
          || imagePaths.some((path: string) => !allowedPath(path, id, "images"))) {
        return json({ error: "قائمة صور الخدمة غير صالحة." }, 400, origin);
      }
      if (imagePaths.length) {
        const { data: files, error } = await service.storage.from(BUCKET).list("pending/" + id + "/images", { limit: 20 });
        if (error) return json({ error: "تعذر التحقق من صور الخدمة المرفوعة." }, 500, origin);
        const found = new Set((files || []).map((file: { name: string }) => "pending/" + id + "/images/" + file.name));
        if (imagePaths.some((path: string) => !found.has(path))) {
          return json({ error: "لم يكتمل رفع إحدى صور الخدمة." }, 400, origin);
        }
      }
      const { data: allowed, error: limitError } = await service.rpc("layan_guest_take_rate_slot", {
        p_kind: "service", p_fingerprint_hash: fp, p_limit: 3, p_window_minutes: 60,
      });
      if (limitError || allowed !== true) {
        return json({ error: "تم تجاوز عدد إعلانات الخدمات المسموح به مؤقتًا." }, 429, origin);
      }
      const { data, error } = await service.rpc("layan_guest_submit_service", {
        p_id: id, p_payload: input.payload, p_image_paths: imagePaths, p_fingerprint_hash: fp,
      });
      if (error) return json({ error: error.message || "تعذر استقبال إعلان الخدمة." }, 400, origin);
      return json({ id: data, status: "pending" }, 201, origin);
    }

    if (action === "admin-cleanup") {
      const { userClient, role } = await adminContext(req, supabaseUrl, publicKey);
      if (role !== "owner") return json({ error: "تنظيف الملفات المؤقتة متاح لمالك المنصة فقط." }, 403, origin);
      const [pendingProperties, pendingServices] = await Promise.all([
        service.rpc("layan_guest_pending_property_ids"),
        service.rpc("layan_guest_pending_service_ids"),
      ]);
      if (pendingProperties.error || pendingServices.error) {
        return json({ error: "تعذر تحديد طلبات العقارات والخدمات التي ما زالت قيد المراجعة." }, 500, origin);
      }
      const pendingIds = new Set([
        ...(pendingProperties.data || []),
        ...(pendingServices.data || []),
      ].map((id: string) => String(id)));
      const folders: { name: string }[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: page, error: folderError } = await service.storage.from(BUCKET).list("pending", { limit: 1000, offset });
        if (folderError) return json({ error: "تعذر فحص مساحة الملفات المؤقتة." }, 500, origin);
        folders.push(...(page || []));
        if (!page || page.length < 1000) break;
      }
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      let removed = 0;
      for (const folder of folders) {
        if (!uuidPattern.test(String(folder.name || "")) || pendingIds.has(String(folder.name))) continue;
        for (const kind of ["images", "documents", "videos"]) {
          const prefix = "pending/" + folder.name + "/" + kind;
          const files: { name: string; created_at?: string | null; updated_at?: string | null }[] = [];
          for (let offset = 0; ; offset += 100) {
            const { data: page, error } = await service.storage.from(BUCKET).list(prefix, { limit: 100, offset });
            if (error) return json({ error: "تعذر قراءة ملفات أحد الطلبات أثناء التنظيف؛ لم يكتمل الفحص." }, 500, origin);
            files.push(...(page || []));
            if (!page || page.length < 100) break;
          }
          const expired = files.filter(file => {
            const timestamp = Date.parse(file.created_at || file.updated_at || "");
            return Number.isFinite(timestamp) && timestamp < cutoff;
          }).map(file => prefix + "/" + file.name);
          if (expired.length) {
            const { error: removeError } = await service.storage.from(BUCKET).remove(expired);
            if (!removeError) removed += expired.length;
          }
        }
      }
      return json({ removed, message: "تم تنظيف الملفات الخاصة الأقدم من 7 أيام خارج الطلبات التي ما زالت قيد المراجعة." }, 200, origin);
    }

    if (action === "admin-list") {
      const { userClient, role } = await adminContext(req, supabaseUrl, publicKey);
      const [properties, services, buyers, buyerPublicationCandidates, buyerOffers] = await Promise.all([
        userClient.rpc("layan_admin_list_guest_property_submissions", { p_limit: 100 }),
        userClient.rpc("layan_admin_list_guest_service_submissions", { p_limit: 100 }),
        userClient.rpc("layan_admin_list_guest_buyer_requests_with_publication", { p_limit: 100 }),
        userClient.rpc("layan_admin_list_guest_buyer_publication_candidates", { p_limit: 100 }),
        userClient.rpc("layan_admin_list_guest_buyer_offers", { p_limit: 100 }),
      ]);
      if (properties.error || services.error || buyers.error || buyerPublicationCandidates.error || buyerOffers.error) {
        return json({ error: "تعذر تحميل طلبات العقارات والخدمات والزوار." }, 500, origin);
      }
      const propertyRows = await Promise.all((properties.data || []).map(async (row: Record<string, unknown>) => {
        const imagePaths = Array.isArray(row.image_paths) ? row.image_paths as string[] : [];
        const documentPaths = Array.isArray(row.document_paths) ? row.document_paths as string[] : [];
        const [images, documents] = await Promise.all([
          Promise.all(imagePaths.map(async (path: string) => {
            const { data } = await service.storage.from(BUCKET).createSignedUrl(path, 300);
            return data?.signedUrl || null;
          })),
          Promise.all(documentPaths.map(async (path: string) => {
            const { data } = await service.storage.from(BUCKET).createSignedUrl(path, 300);
            return data?.signedUrl || null;
          })),
        ]);
        const videoPath = String(((row.payload || {}) as Record<string, unknown>).video_path || "");
        const { data: videoData } = videoPath ? await service.storage.from(BUCKET).createSignedUrl(videoPath, 300) : { data: null };
        return { ...row, image_urls: images.filter(Boolean), document_urls: documents.filter(Boolean), video_preview_url: videoData?.signedUrl || null };
      }));
      const serviceRows = await Promise.all((services.data || []).map(async (row: Record<string, unknown>) => {
        const imagePaths = Array.isArray(row.image_paths) ? row.image_paths as string[] : [];
        const images = await Promise.all(imagePaths.map(async (path: string) => {
          const { data } = await service.storage.from(BUCKET).createSignedUrl(path, 300);
          return data?.signedUrl || null;
        }));
        return { ...row, image_urls: images.filter(Boolean) };
      }));
      return json({
        role, properties: propertyRows, services: serviceRows,
        buyers: buyers.data || [], buyerPublicationCandidates: buyerPublicationCandidates.data || [],
        buyerOffers: buyerOffers.data || []
      }, 200, origin);
    }

    if (action === "admin-review-property") {
      const { userClient, role } = await adminContext(req, supabaseUrl, publicKey);
      if (role !== "owner" || !uuidPattern.test(id) || !["approve", "reject"].includes(String(input.decision))) {
        return json({ error: "مراجعة إعلانات الزوار متاحة لمالك المنصة فقط." }, 403, origin);
      }
      const { data: rows, error: getError } = await service.rpc("layan_guest_get_property_submission", { p_id: id });
      const submission = Array.isArray(rows) ? rows[0] : null;
      if (getError || !submission) return json({ error: "الطلب غير موجود." }, 404, origin);
      if (submission.status === "approved" && submission.published_offer_id) {
        try {
          await promoteGuestVideo(submission, Number(submission.published_offer_id));
          const approvedPaths = [...(submission.image_paths || []), ...(submission.document_paths || []), ...(submission.payload?.video_path ? [String(submission.payload.video_path)] : [])] as string[];
          const { error: cleanupError } = approvedPaths.length ? await service.storage.from(BUCKET).remove(approvedPaths) : { error: null };
          return json({ status: "approved", offer_id: submission.published_offer_id, already_processed: true, temporary_file_cleanup_pending: Boolean(cleanupError) }, 200, origin);
        } catch (error) {
          return json({ error: String(error instanceof Error ? error.message : error) }, 500, origin);
        }
      }
      if (submission.status !== "pending") return json({ error: "الطلب تمت مراجعته بالفعل." }, 409, origin);
      if (input.decision === "reject") {
        const { error } = await userClient.rpc("layan_admin_reject_guest_property_submission", { p_id: id, p_note: cleanString(input.note, 300) || null });
        if (error) return json({ error: error.message }, 400, origin);
      } else {
        const publicPaths: string[] = [];
        const publicUrls: string[] = [];
        try {
          for (const privatePath of (submission.image_paths || []) as string[]) {
            const { data: file, error: downloadError } = await service.storage.from(BUCKET).download(privatePath);
            if (downloadError || !file) throw new Error("تعذر قراءة صورة مؤقتة للمراجعة.");
            const bytes = new Uint8Array(await file.arrayBuffer());
            if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error("إحدى الصور المرفوعة ليست JPEG سليمة.");
            const publicPath = "offers/guest/" + id + "/" + crypto.randomUUID() + ".jpg";
            const { error: uploadError } = await service.storage.from(PUBLIC_BUCKET).upload(publicPath, bytes, {
              contentType: "image/jpeg", upsert: false,
            });
            if (uploadError) throw new Error("تعذر تجهيز صورة الإعلان للنشر.");
            publicPaths.push(publicPath);
            publicUrls.push(service.storage.from(PUBLIC_BUCKET).getPublicUrl(publicPath).data.publicUrl);
          }
          const { data: offerId, error: publishError } = await userClient.rpc("layan_admin_publish_guest_property_submission", {
            p_id: id, p_image_urls: publicUrls,
          });
          if (publishError) throw new Error(publishError.message || "تعذر نشر إعلان الزائر.");
          await promoteGuestVideo(submission, Number(offerId));

          // Concurrent approvals are serialized by the publish RPC. If another
          // request won the race, this call returns the existing offer ID; remove
          // only the public objects uploaded by this losing request.
          if (publicPaths.length) {
            const { data: publishedOffer, error: publishedOfferError } = await service
              .from("property_offers")
              .select("image_urls")
              .eq("id", offerId)
              .maybeSingle();
            if (!publishedOfferError && publishedOffer) {
              const storedUrls = Array.isArray(publishedOffer.image_urls)
                ? publishedOffer.image_urls.map(String)
                : [];
              const thisRequestWon = publicUrls.every(url => storedUrls.includes(url));
              if (!thisRequestWon) {
                const { error: orphanCleanupError } = await service.storage.from(PUBLIC_BUCKET).remove(publicPaths);
                if (!orphanCleanupError) publicPaths.length = 0;
              }
            }
          }

          const approvedTempPaths = [...(submission.image_paths || []), ...(submission.document_paths || []), ...(submission.payload?.video_path ? [String(submission.payload.video_path)] : [])] as string[];
          const { error: cleanupError } = approvedTempPaths.length
            ? await service.storage.from(BUCKET).remove(approvedTempPaths)
            : { error: null };
          return json({ status: "approved", offer_id: offerId, temporary_file_cleanup_pending: Boolean(cleanupError) }, 200, origin);
        } catch (error) {
          const { data: latestRows } = await service.rpc("layan_guest_get_property_submission", { p_id: id });
          const latest = Array.isArray(latestRows) ? latestRows[0] : null;
          if (latest?.status === "approved" && latest?.published_offer_id) {
            try {
              await promoteGuestVideo(latest, Number(latest.published_offer_id));
              return json({ status: "approved", offer_id: latest.published_offer_id, recovered_after_connection_error: true }, 200, origin);
            } catch (recoveryError) {
              return json({ error: String(recoveryError instanceof Error ? recoveryError.message : recoveryError) }, 500, origin);
            }
          }
          if (publicPaths.length) await service.storage.from(PUBLIC_BUCKET).remove(publicPaths);
          return json({ error: String(error instanceof Error ? error.message : error) }, 400, origin);
        }
      }
      const paths = [...(submission.image_paths || []), ...(submission.document_paths || []), ...(submission.payload?.video_path ? [String(submission.payload.video_path)] : [])] as string[];
      const { error: cleanupError } = paths.length
        ? await service.storage.from(BUCKET).remove(paths)
        : { error: null };
      return json({ status: "rejected", temporary_file_cleanup_pending: Boolean(cleanupError) }, 200, origin);
    }

    if (action === "admin-review-service") {
      const { userClient, role } = await adminContext(req, supabaseUrl, publicKey);
      if (role !== "owner" || !uuidPattern.test(id)
          || !["approve", "reject"].includes(String(input.decision))) {
        return json({ error: "اعتماد أو رفض إعلانات الخدمات المرسلة من الزوار متاح لمالك المنصة فقط." }, 403, origin);
      }
      const { data: rows, error: getError } = await service.rpc("layan_guest_get_service_submission", { p_id: id });
      const submission = Array.isArray(rows) ? rows[0] : null;
      if (getError || !submission) return json({ error: "طلب الخدمة غير موجود." }, 404, origin);
      const privatePaths = (submission.image_paths || []) as string[];
      if (submission.status === "approved" && submission.published_listing_id) {
        const { error: cleanupError } = privatePaths.length
          ? await service.storage.from(BUCKET).remove(privatePaths)
          : { error: null };
        return json({
          status: "approved", listing_id: submission.published_listing_id,
          already_processed: true, temporary_file_cleanup_pending: Boolean(cleanupError)
        }, 200, origin);
      }
      if (submission.status !== "pending") return json({ error: "طلب الخدمة تمت مراجعته بالفعل." }, 409, origin);

      if (input.decision === "reject") {
        const { error } = await userClient.rpc("layan_admin_reject_guest_service_submission", {
          p_id: id, p_note: cleanString(input.note, 300) || null,
        });
        if (error) return json({ error: error.message || "تعذر رفض طلب الخدمة." }, 400, origin);
        const { error: cleanupError } = privatePaths.length
          ? await service.storage.from(BUCKET).remove(privatePaths)
          : { error: null };
        return json({ status: "rejected", temporary_file_cleanup_pending: Boolean(cleanupError) }, 200, origin);
      }

      const publicPaths: string[] = [];
      const publicUrls: string[] = [];
      try {
        for (const privatePath of privatePaths) {
          if (!allowedPath(privatePath, id, "images")) throw new Error("مسار صورة الخدمة المؤقتة غير صالح.");
          const { data: file, error: downloadError } = await service.storage.from(BUCKET).download(privatePath);
          if (downloadError || !file) throw new Error("تعذر قراءة إحدى صور الخدمة المحفوظة للمراجعة.");
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
            throw new Error("إحدى صور الخدمة المرفوعة ليست JPEG سليمة.");
          }
          const publicPath = "marketplace/guest/" + id + "/" + crypto.randomUUID() + ".jpg";
          const { error: uploadError } = await service.storage.from(PUBLIC_BUCKET).upload(publicPath, bytes, {
            contentType: "image/jpeg", upsert: false,
          });
          if (uploadError) throw new Error("تعذر تجهيز صورة الخدمة للنشر.");
          publicPaths.push(publicPath);
          publicUrls.push(service.storage.from(PUBLIC_BUCKET).getPublicUrl(publicPath).data.publicUrl);
        }

        const { data: listingId, error: publishError } = await userClient.rpc(
          "layan_admin_publish_guest_service_submission", { p_id: id, p_image_urls: publicUrls }
        );
        if (publishError || !listingId) throw new Error(publishError?.message || "تعذر نشر إعلان الخدمة.");

        if (publicUrls.length) {
          const { data: publishedListing, error: lookupError } = await service.from("marketplace_listings")
            .select("image_urls").eq("id", listingId).maybeSingle();
          if (lookupError) throw new Error("تم اعتماد الطلب لكن تعذر تأكيد ارتباط الصور بالإعلان المنشور.");
          const storedUrls = Array.isArray(publishedListing?.image_urls) ? publishedListing.image_urls.map(String) : [];
          if (!publicUrls.every(url => storedUrls.includes(url))) {
            const { error: orphanError } = await service.storage.from(PUBLIC_BUCKET).remove(publicPaths);
            if (orphanError) console.warn("تعذر تنظيف صور عامة لم ترتبط بإعلان الخدمة:", orphanError.message);
            publicPaths.length = 0;
          }
        }

        const { error: cleanupError } = privatePaths.length
          ? await service.storage.from(BUCKET).remove(privatePaths)
          : { error: null };
        return json({
          status: "approved", listing_id: listingId,
          temporary_file_cleanup_pending: Boolean(cleanupError)
        }, 200, origin);
      } catch (error) {
        const { data: latestRows } = await service.rpc("layan_guest_get_service_submission", { p_id: id });
        const latest = Array.isArray(latestRows) ? latestRows[0] : null;
        if (latest?.status === "approved" && latest?.published_listing_id) {
          const { data: listing, error: lookupError } = await service.from("marketplace_listings")
            .select("image_urls").eq("id", latest.published_listing_id).maybeSingle();
          if (!lookupError && listing) {
            const storedUrls = Array.isArray(listing.image_urls) ? listing.image_urls.map(String) : [];
            if (!publicUrls.every(url => storedUrls.includes(url))) {
              await service.storage.from(PUBLIC_BUCKET).remove(publicPaths);
            }
          }
          const { error: cleanupError } = privatePaths.length
            ? await service.storage.from(BUCKET).remove(privatePaths)
            : { error: null };
          return json({
            status: "approved", listing_id: latest.published_listing_id,
            recovered_after_connection_error: true,
            temporary_file_cleanup_pending: Boolean(cleanupError)
          }, 200, origin);
        }
        if (publicPaths.length) await service.storage.from(PUBLIC_BUCKET).remove(publicPaths);
        return json({ error: String(error instanceof Error ? error.message : error) }, 400, origin);
      }
    }

    if (action === "submit-buyer-offer") {
      const requestId = String(input?.request_id || "");
      const offerId = String(input?.id || input?.submission_id || "");
      const payload = input?.payload;
      if (!uuidPattern.test(requestId) || !uuidPattern.test(offerId)
          || cleanString(input.honeypot, 200) !== ""
          || !payload || typeof payload !== "object" || Array.isArray(payload)
          || cleanString(payload.contact_name, 120).length < 2
          || !phonePattern.test(cleanString(payload.contact_phone, 20))
          || cleanString(payload.title, 180).length < 3
          || String(payload.details || "").length > 1000
          || String(payload.price || "").length > 80 || payload.referral_terms_accepted !== true) return json({ error: "راجع بيانات التواصل ووصف العقار والموافقة على شروط الإحالة." }, 400, origin);
      const { data: allowed, error: limitError } = await service.rpc("layan_guest_take_rate_slot", { p_kind: "buyer_offer", p_fingerprint_hash: fp, p_limit: 5, p_window_minutes: 60 });
      if (limitError || allowed !== true) return json({ error: "تم تجاوز عدد العروض المسموح به مؤقتًا. حاول لاحقًا." }, 429, origin);
      const { data, error } = await service.rpc("layan_guest_submit_buyer_offer", { p_id: offerId, p_request_id: requestId, p_payload: payload, p_fingerprint_hash: fp });
      if (error) return json({ error: error.message || "تعذر استقبال العرض." }, 400, origin);
      return json({ id: data, status: "pending" }, 201, origin);
    }

    if (action === "admin-publish-buyer") {
      const { userClient } = await adminContext(req, supabaseUrl, publicKey);
      if (!uuidPattern.test(id) || !["publish", "close"].includes(String(input.decision))) return json({ error: "قرار نشر الطلب غير صالح." }, 400, origin);
      const rpcName = input.decision === "publish" ? "layan_admin_publish_guest_buyer_request" : "layan_admin_unpublish_guest_buyer_request";
      const { error } = await userClient.rpc(rpcName, { p_id: id, p_note: cleanString(input.note, 300) || null });
      if (error) return json({ error: error.message || "تعذر تحديث ظهور الطلب." }, 400, origin);
      return json({ status: input.decision === "publish" ? "published" : "closed" }, 200, origin);
    }

    if (action === "admin-review-buyer-offer") {
      const { userClient } = await adminContext(req, supabaseUrl, publicKey);
      if (!uuidPattern.test(id) || !["contacted", "accepted", "rejected", "closed"].includes(String(input.decision))) return json({ error: "قرار مراجعة العرض غير صالح." }, 400, origin);
      const { error } = await userClient.rpc("layan_admin_review_guest_buyer_offer", { p_id: id, p_status: input.decision, p_note: cleanString(input.note, 300) || null });
      if (error) return json({ error: error.message || "تعذر تحديث حالة العرض." }, 400, origin);
      return json({ status: input.decision }, 200, origin);
    }

    if (action === "admin-review-buyer") {
      const { userClient, role } = await adminContext(req, supabaseUrl, publicKey);
      if (role !== "owner" && role !== "admin") return json({ error: "غير مخوّل." }, 403, origin);
      if (!uuidPattern.test(id) || !["contacted", "rejected"].includes(String(input.decision))) return json({ error: "قرار المراجعة غير صالح." }, 400, origin);
      const { error } = await userClient.rpc("layan_admin_review_guest_buyer_request", {
        p_id: id, p_status: input.decision, p_note: cleanString(input.note, 300) || null,
      });
      if (error) return json({ error: error.message }, 400, origin);
      return json({ status: input.decision }, 200, origin);
    }

    return json({ error: "Action not allowed" }, 400, origin);
  } catch (error) {
    return json({ error: String(error instanceof Error ? error.message : error).slice(0, 300) }, 400, origin);
  }
});
