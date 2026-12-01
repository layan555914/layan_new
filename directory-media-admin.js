document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const cfg = window.LAYAN_CONFIG || {};
  const base = String(cfg.SUPABASE_URL || "").replace(/\/$/, "");
  const key = cfg.SUPABASE_PUBLISHABLE_KEY || "";
  const auth = window.LAYAN_SUPABASE;
  const bucket = "asyut-directory-media";
  const panel = document.getElementById("dirAdminMediaPanel");
  const grid = document.getElementById("mediaAdminGrid");
  const status = document.getElementById("mediaAdminStatus");
  const globalStatus = document.getElementById("mediaAdminGlobalStatus");
  const loadMoreButton = document.getElementById("mediaAdminLoadMore");
  const uploadPanel = document.getElementById("mediaAdminUploadPanel");
  const uploadForm = document.getElementById("mediaAdminUploadForm");
  const uploadStatus = document.getElementById("mediaAdminUploadStatus");
  const entitySelect = document.getElementById("mediaAdminEntity");
  const kindSelect = document.getElementById("mediaAdminKind");
  const projectWrap = document.getElementById("mediaAdminProjectWrap");
  const projectSelect = document.getElementById("mediaAdminProject");
  const pageSize = 50;
  let pendingOffset = 0;
  let loading = false;
  let currentSession = auth?.getSession?.() || null;
  let rows = [];
  if (!panel || !grid || !status || !globalStatus || !loadMoreButton) return;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  async function fresh() {
    if (!auth?.requireAuthenticated) throw new Error("خدمة تسجيل الدخول غير جاهزة.");
    currentSession = await auth.requireAuthenticated();
    if (!currentSession?.access_token || !currentSession?.user?.id) throw new Error("سجّل الدخول أولًا.");
    return currentSession;
  }
  async function api(path, options) {
    const session = await fresh();
    const response = await fetch(base + path, {
      ...options,
      headers: {
        apikey:key,
        Authorization:"Bearer " + session.access_token,
        ...(options?.headers || {})
      }
    });
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) { data = raw; }
    if (!response.ok) {
      throw new Error(data?.message || data?.details || data?.error || ("فشل الطلب (HTTP " + response.status + ")."));
    }
    return data;
  }
  async function requireAdmin() {
    const value = await api("/rest/v1/rpc/layan_is_admin", {
      method:"POST", headers:{"Content-Type":"application/json"}, body:"{}"
    });
    if (value !== true) throw new Error("هذا الحساب غير مخوّل لمراجعة صور الدليل.");
  }
  function encodePath(path) {
    return String(path).split("/").map(encodeURIComponent).join("/");
  }
  async function signedUrl(path) {
    const data = await api("/storage/v1/object/sign/" + bucket + "/" + encodePath(path), {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({expiresIn:3600})
    });
    const value = data?.signedURL || data?.signedUrl;
    if (!value) throw new Error("تعذر فتح الصورة للمراجعة.");
    return /^https?:\/\//i.test(value) ? value : base + (value.startsWith("/storage/v1/") ? value : "/storage/v1" + (value.startsWith("/") ? value : "/" + value));
  }
  const allowedTypes = new Set(["image/jpeg","image/png","image/webp","image/avif"]);
  const extensions = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif"};
  async function loadUploadTargets() {
    if (!uploadForm || !entitySelect || !projectSelect) return;
    const entities = await api("/rest/v1/directory_entities?select=id,name_ar&order=name_ar.asc",{method:"GET"});
    entitySelect.innerHTML = '<option value="">اختر الشركة أو الجهة</option>' +
      (Array.isArray(entities)?entities:[]).map(row=>'<option value="'+esc(row.id)+'">'+esc(row.name_ar)+'</option>').join("");
    await loadEligibleProjects();
  }
  async function loadEligibleProjects() {
    if (!entitySelect?.value || !projectSelect) {
      if(projectSelect)projectSelect.innerHTML='<option value="">اختر المشروع</option>';
      return;
    }
    const links=await api("/rest/v1/directory_project_entities?select=project_id&entity_id=eq."+encodeURIComponent(entitySelect.value)+"&relation_type=in.(developer,land_owner)",{method:"GET"});
    const ids=[...new Set((Array.isArray(links)?links:[]).map(row=>row.project_id).filter(Boolean))];
    if(!ids.length){projectSelect.innerHTML='<option value="">لا توجد مشروعات مرتبطة بهذه الجهة</option>';return;}
    const projects=await api("/rest/v1/directory_projects?select=id,name_ar&id=in.("+ids.map(encodeURIComponent).join(",")+")&order=name_ar.asc",{method:"GET"});
    projectSelect.innerHTML='<option value="">اختر المشروع</option>'+
      (Array.isArray(projects)?projects:[]).map(row=>'<option value="'+esc(row.id)+'">'+esc(row.name_ar)+'</option>').join("");
  }
  function syncProjectField() {
    if(!kindSelect||!projectWrap||!projectSelect)return;
    const needed=kindSelect.value==="project_gallery";
    projectWrap.hidden=!needed;
    projectSelect.required=needed;
  }
  async function uploadAdminImages() {
    if(!uploadForm||!uploadStatus)return;
    const files=[...(uploadForm.elements.files?.files||[])];
    const entityId=String(entitySelect?.value||"");
    const kind=String(kindSelect?.value||"");
    if(!entityId){uploadStatus.textContent="اختر الشركة أو الجهة أولًا.";return;}
    if(kind==="project_gallery"&&!projectSelect?.value){uploadStatus.textContent="اختر المشروع المرتبط بالجهة.";return;}
    if(!files.length||files.length>8){uploadStatus.textContent="اختر من صورة واحدة إلى 8 صور في كل مرة.";return;}
    if(files.some(file=>!allowedTypes.has(file.type)||file.size<1||file.size>10*1024*1024)){
      uploadStatus.textContent="كل صورة يجب أن تكون JPG أو PNG أو WEBP أو AVIF وألا يتجاوز حجمها 10 ميجابايت.";return;
    }
    const button=uploadForm.querySelector('button[type="submit"]');
    button.disabled=true;
    let uploaded=0;
    try{
      await requireAdmin();
      const session=await fresh();
      const caption=String(uploadForm.elements.caption?.value||"").trim();
      for(const file of files){
        const path="admin/"+entityId+"/"+crypto.randomUUID()+"."+extensions[file.type];
        const bytes=await file.arrayBuffer();
        await api("/storage/v1/object/"+bucket+"/"+encodePath(path),{
          method:"POST",
          headers:{"Content-Type":file.type,"x-upsert":"false","cache-control":"3600"},
          body:bytes
        });
        try{
          await api("/rest/v1/directory_media_assets",{
            method:"POST",
            headers:{"Content-Type":"application/json","Prefer":"return=minimal"},
            body:JSON.stringify({
              directory_entity_id:entityId,
              project_id:kind==="project_gallery"?projectSelect.value:null,
              owner_user_id:session.user.id,
              media_kind:kind,
              bucket_id:bucket,
              storage_path:path,
              caption,
              status:"approved",
              reviewed_by:session.user.id,
              reviewed_at:new Date().toISOString()
            })
          });
        }catch(error){
          try{await api("/storage/v1/object/"+bucket,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({prefixes:[path]})});}
          catch(cleanupError){console.error("Admin media upload cleanup failed:",cleanupError);}
          throw error;
        }
        uploaded++;
      }
      uploadForm.reset();
      syncProjectField();
      uploadStatus.textContent="تم رفع ونشر "+uploaded+" صورة على الملف المحدد.";
    }catch(error){
      uploadStatus.textContent=(uploaded?"تم رفع "+uploaded+" صورة. ":"")+(error.message||"تعذر رفع الصور.");
    }finally{button.disabled=false;}
  }
  async function load({ reset = true } = {}) {
    if (loading) return;
    loading = true;
    if (reset) {
      pendingOffset = 0;
      rows = [];
      grid.innerHTML = "";
      loadMoreButton.hidden = true;
    }
    status.textContent = reset ? "جارٍ تحميل الصور المرسلة للمراجعة..." : "جارٍ تحميل باقي الصور...";
    loadMoreButton.disabled = true;
    try {
      await requireAdmin();
      const start = pendingOffset;
      const page = await api(
        "/rest/v1/directory_media_assets?select=id,directory_entity_id,project_id,owner_user_id,media_kind,storage_path,caption,created_at,status&status=eq.pending&order=created_at.asc,id.asc&limit=" + pageSize + "&offset=" + start,
        {method:"GET"}
      );
      const pageRows = Array.isArray(page) ? page : [];
      rows = reset ? pageRows : rows.concat(pageRows);
      const entityIds = [...new Set(pageRows.map(row => row.directory_entity_id).filter(Boolean))];
      const projectIds = [...new Set(pageRows.map(row => row.project_id).filter(Boolean))];
      const [entities, projects] = await Promise.all([
        entityIds.length ? api("/rest/v1/directory_entities?select=id,name_ar&id=in.(" + entityIds.join(",") + ")", {method:"GET"}) : [],
        projectIds.length ? api("/rest/v1/directory_projects?select=id,name_ar&id=in.(" + projectIds.join(",") + ")", {method:"GET"}) : []
      ]);
      const entityMap = new Map((entities || []).map(row => [row.id,row.name_ar]));
      const projectMap = new Map((projects || []).map(row => [row.id,row.name_ar]));
      const kindLabels = {
        entity_logo:"شعار جهة",entity_cover:"غلاف الشركة",entity_gallery:"صور الشركة والأعمال",
        service_gallery:"صور الخدمات",project_gallery:"صور المشروع"
      };
      const cards = [];
      for (const row of pageRows) {
        let image = "";
        try { image = await signedUrl(row.storage_path); }
        catch (error) { console.warn("Media review image unavailable:", row.id, error); }
        cards.push('<article class="media-admin-card" data-media-id="' + esc(row.id) + '">' +
          (image ? '<img src="' + esc(image) + '" alt="صورة قيد المراجعة" loading="lazy">' : '<p>تعذر تحميل معاينة الصورة.</p>') +
          '<h3>' + esc(entityMap.get(row.directory_entity_id) || "جهة غير معروفة") + '</h3>' +
          (row.project_id ? '<p>المشروع: ' + esc(projectMap.get(row.project_id) || "مشروع غير معروف") + '</p>' : "") +
          '<p>النوع: ' + esc(kindLabels[row.media_kind] || row.media_kind) + '</p>' +
          '<p>تاريخ الإرسال: ' + esc(new Date(row.created_at).toLocaleString("ar-EG")) + '</p>' +
          '<p>وصف المرسل: ' + esc(row.caption || "بدون وصف") + '</p>' +
          '<label>ملاحظة المراجعة<textarea data-review-note maxlength="1200" placeholder="سبب الرفض أو ملاحظة داخلية عند الحاجة"></textarea></label>' +
          '<div class="media-admin-actions"><button type="button" class="btn btn-gold" data-media-action="approve">اعتماد وإظهار</button>' +
          '<button type="button" class="btn btn-outline" data-media-action="reject">رفض</button></div></article>');
      }
      if (cards.length) grid.insertAdjacentHTML("beforeend", cards.join(""));
      pendingOffset = start + pageRows.length;
      loadMoreButton.hidden = pageRows.length < pageSize;
      status.textContent = rows.length
        ? "عدد الصور المعروضة قيد المراجعة: " + rows.length + (loadMoreButton.hidden ? "" : " — توجد صور أخرى")
        : "لا توجد صور جديدة قيد المراجعة.";
    } finally {
      loading = false;
      loadMoreButton.disabled = false;
    }
  }
  async function review(id, action, note) {
    const session = await fresh();
    const nextStatus = action === "approve" ? "approved" : "rejected";
    await api("/rest/v1/directory_media_assets?id=eq." + encodeURIComponent(id) + "&status=eq.pending", {
      method:"PATCH",
      headers:{"Content-Type":"application/json","Prefer":"return=minimal"},
      body:JSON.stringify({
        status:nextStatus,
        review_note:String(note || "").trim() || null,
        reviewed_by:session.user.id,
        reviewed_at:new Date().toISOString(),
        updated_at:new Date().toISOString()
      })
    });
  }

  entitySelect?.addEventListener("change",()=>loadEligibleProjects().catch(error=>{uploadStatus.textContent=error.message||"تعذر تحميل المشروعات المرتبطة.";}));
  kindSelect?.addEventListener("change",syncProjectField);
  uploadForm?.addEventListener("submit",event=>{event.preventDefault();uploadAdminImages();});
  syncProjectField();
  document.getElementById("mediaAdminRefresh").addEventListener("click", async () => {
    try { await load(); } catch (error) { status.textContent = error.message || "تعذر تحديث القائمة."; }
  });
  loadMoreButton.addEventListener("click", async () => {
    try { await load({ reset:false }); }
    catch (error) { status.textContent = error.message || "تعذر تحميل باقي الصور."; }
  });
  grid.addEventListener("click", async event => {
    const button = event.target.closest("[data-media-action]");
    const card = event.target.closest("[data-media-id]");
    if (!button || !card) return;
    button.disabled = true;
    const note = card.querySelector("[data-review-note]")?.value || "";
    try {
      await review(card.dataset.mediaId, button.dataset.mediaAction, note);
      card.remove();
      rows = rows.filter(row => row.id !== card.dataset.mediaId);
      pendingOffset = Math.max(0, pendingOffset - 1);
      status.textContent = button.dataset.mediaAction === "approve"
        ? "تم اعتماد الصورة. ستظهر للزوار إذا كان ملف الجهة والمشروع منشورًا."
        : "تم رفض الصورة، ولن تظهر للزوار.";
      if (!grid.children.length) status.textContent = "لا توجد صور جديدة قيد المراجعة.";
    } catch (error) {
      status.textContent = error.message || "تعذر حفظ قرار المراجعة.";
      button.disabled = false;
    }
  });
  window.addEventListener("asyut-directory-admin-ready", async () => {
    try {
      if(uploadPanel)uploadPanel.hidden=false;
      await loadUploadTargets();
      await load();
      globalStatus.textContent = "تم التحقق من صلاحية الإدارة. رفع الصور وإدارتها متاحان من هذه اللوحة فقط.";
    } catch (error) {
      status.textContent = error.message || "تعذر تحميل قائمة مراجعة الصور.";
    }
  });
  window.addEventListener("asyut-directory-admin-locked", () => {
    rows = [];
    pendingOffset = 0;
    grid.innerHTML = "";
    if(uploadPanel)uploadPanel.hidden=true;
    status.textContent = "تظهر القائمة بعد التحقق من صلاحية مسؤول الدليل.";
  });
});