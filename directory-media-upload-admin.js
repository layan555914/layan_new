document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const form = document.getElementById("dirAdminUploadForm");
  if (!form) return;
  const cfg = window.LAYAN_CONFIG || {};
  const base = String(cfg.SUPABASE_URL || "").replace(/\/$/, "");
  const key = cfg.SUPABASE_PUBLISHABLE_KEY || "";
  const auth = window.LAYAN_SUPABASE;
  const entitySelect = document.getElementById("dirAdminUploadEntity");
  const projectSelect = document.getElementById("dirAdminUploadProject");
  const projectWrap = document.getElementById("dirAdminUploadProjectWrap");
  const kindSelect = document.getElementById("dirAdminUploadKind");
  const fileInput = document.getElementById("dirAdminUploadFiles");
  const status = document.getElementById("dirAdminUploadStatus");
  const submit = form.querySelector('button[type="submit"]');
  const bucket = "asyut-directory-media";
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  let session = null;
  let initialized = false;

  const say = value => { status.textContent = value || ""; };
  const esc = value => String(value ?? "").replace(/[&<>"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
  async function fresh() {
    if (!auth?.requireAuthenticated) throw new Error("خدمة تسجيل الدخول غير جاهزة.");
    session = await auth.requireAuthenticated();
    if (!session?.access_token || !session?.user?.id) throw new Error("سجّل الدخول بحساب الإدارة.");
    return session;
  }
  async function api(path, options = {}) {
    const current = await fresh();
    const response = await fetch(base + path, {
      ...options,
      headers: { apikey:key, Authorization:"Bearer " + current.access_token, ...(options.headers || {}) }
    });
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) { data = raw; }
    if (!response.ok) throw new Error(data?.message || data?.details || data?.error || ("فشل الطلب (HTTP " + response.status + ")."));
    return data;
  }
  async function requireAdmin() {
    const value = await api("/rest/v1/rpc/layan_is_admin", {method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
    if (value !== true) throw new Error("رفع صور ملفات الشركات والمشروعات متاح للإدارة فقط.");
  }
  function extension(type) {
    return ({"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif"})[type];
  }
  function storagePath(path) { return path.split("/").map(encodeURIComponent).join("/"); }

  async function loadEntities() {
    await requireAdmin();
    const entities = await api("/rest/v1/directory_entities?select=id,name_ar,entity_type&order=name_ar.asc&limit=1000");
    entitySelect.innerHTML = '<option value="">اختر الشركة أو النشاط</option>' +
      (entities || []).map(row => '<option value="' + esc(row.id) + '">' + esc(row.name_ar) + '</option>').join("");
    say("تم تحميل الملفات. اختر الشركة أو النشاط لرفع الصور.");
  }
  async function loadProjects() {
    const entityId = entitySelect.value;
    projectSelect.innerHTML = '<option value="">اختر المشروع</option>';
    if (!entityId) return;
    const links = await api("/rest/v1/directory_project_entities?select=project_id,relation_type&entity_id=eq." +
      encodeURIComponent(entityId) + "&relation_type=in.(developer,land_owner)");
    const ids = [...new Set((links || []).map(row => row.project_id).filter(Boolean))];
    if (!ids.length) return;
    const projects = await api("/rest/v1/directory_projects?select=id,name_ar&id=in.(" + ids.map(encodeURIComponent).join(",") + ")&order=name_ar.asc");
    projectSelect.innerHTML = '<option value="">اختر المشروع</option>' +
      (projects || []).map(row => '<option value="' + esc(row.id) + '">' + esc(row.name_ar) + '</option>').join("");
  }
  function syncKind() {
    const projectMode = kindSelect.value === "project_gallery";
    projectWrap.hidden = !projectMode;
    projectSelect.required = projectMode;
    if (!projectMode) projectSelect.value = "";
  }
  entitySelect.addEventListener("change", () => loadProjects().catch(error => say(error.message)));
  kindSelect.addEventListener("change", syncKind);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    submit.disabled = true;
    let uploadedPath = "";
    try {
      const current = await fresh();
      await requireAdmin();
      const entityId = entitySelect.value;
      const kind = kindSelect.value;
      const files = [...(fileInput.files || [])];
      if (!entityId) throw new Error("اختر الشركة أو النشاط أولًا.");
      if (!files.length) throw new Error("اختر صورة واحدة على الأقل.");
      if (kind === "project_gallery" && !projectSelect.value) throw new Error("اختر المشروع المرتبط بالشركة.");
      if (files.length > 12) throw new Error("يمكن رفع 12 صورة كحد أقصى في العملية الواحدة.");
      let done = 0;
      for (const file of files) {
        if (!allowed.has(file.type) || file.size < 1 || file.size > 10 * 1024 * 1024) {
          throw new Error("الصور يجب أن تكون JPG أو PNG أو WEBP أو AVIF وبحجم لا يتجاوز 10 ميجابايت للصورة.");
        }
        const path = entityId + "/" + current.user.id + "/" + crypto.randomUUID() + "." + extension(file.type);
        uploadedPath = path;
        const storage = await fetch(base + "/storage/v1/object/" + bucket + "/" + storagePath(path), {
          method:"POST",
          headers:{apikey:key,Authorization:"Bearer " + current.access_token,"Content-Type":file.type,"x-upsert":"false","cache-control":"3600"},
          body:await file.arrayBuffer()
        });
        if (!storage.ok) {
          const detail = await storage.json().catch(() => ({}));
          throw new Error(detail.message || "تعذر رفع الصورة إلى التخزين الآمن.");
        }
        try {
          const payload = {
            directory_entity_id:entityId,
            project_id:kind === "project_gallery" ? projectSelect.value : null,
            owner_user_id:current.user.id,
            media_kind:kind,
            bucket_id:bucket,
            storage_path:path,
            caption:String(form.elements.caption.value || "").trim(),
            status:"approved",
            reviewed_by:current.user.id,
            reviewed_at:new Date().toISOString()
          };
          const created = await api("/rest/v1/directory_media_assets", {
            method:"POST",
            headers:{"Content-Type":"application/json","Prefer":"return=representation"},
            body:JSON.stringify(payload)
          });
          if (!Array.isArray(created) || created.length !== 1) throw new Error("لم يؤكد الخادم حفظ بيانات الصورة.");
        } catch (metadataError) {
          await fetch(base + "/storage/v1/object/" + bucket + "/" + storagePath(path), {
            method:"DELETE",headers:{apikey:key,Authorization:"Bearer " + current.access_token}
          }).catch(() => {});
          uploadedPath = "";
          throw metadataError;
        }
        uploadedPath = "";
        done++;
        say("تم حفظ " + done + " من " + files.length + " صورة واعتمادها.");
      }
      form.reset();
      syncKind();
      say("تم رفع واعتماد " + done + " صورة للملف المختار. الصور المنشورة ستظهر في صفحة الشركة أو المشروع.");
      document.getElementById("mediaAdminRefresh")?.click();
    } catch (error) {
      say(error.message || "تعذر رفع الصور.");
    } finally {
      submit.disabled = false;
    }
  });
  async function init() {
    if (initialized) return;
    initialized = true;
    try { await loadEntities(); }
    catch (error) { initialized = false; say(error.message || "تعذر تهيئة أداة رفع الصور."); }
  }
  window.addEventListener("asyut-directory-admin-ready", init);
  window.addEventListener("asyut-directory-admin-entities-updated", () => {
    if (initialized) loadEntities().catch(error => say(error.message || "تعذر تحديث قائمة ملفات الشركات."));
  });
  window.addEventListener("asyut-directory-admin-projects-updated", () => {
    if (initialized) loadProjects().catch(error => say(error.message || "تعذر تحديث قائمة مشروعات الشركة."));
  });
  if (!document.getElementById("dirAdminLoginPanel")?.hidden && auth?.getSession?.()?.access_token) {
    // The admin controller performs the authoritative server-side check before revealing its panel.
    window.addEventListener("asyut-directory-admin-ready", init, {once:true});
  }
  syncKind();
});
