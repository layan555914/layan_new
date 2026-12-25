(function () {
  "use strict";
  const cfg = window.LAYAN_CONFIG || {};
  const base = String(cfg.SUPABASE_URL || "").replace(/\/$/, "");
  const key = cfg.SUPABASE_PUBLISHABLE_KEY || "";
  const bucket = "asyut-directory-media";
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  const auth = () => window.LAYAN_SUPABASE;
  function fileExtension(type) {
    return ({ "image/jpeg":"jpg", "image/png":"png", "image/webp":"webp", "image/avif":"avif" })[type] || "";
  }
  async function session() {
    const client = auth();
    if (!client?.requireAuthenticated) throw new Error("سجّل الدخول بحسابك على أسيوط عقار أولًا.");
    const value = await client.requireAuthenticated();
    if (!value?.access_token || !value?.user?.id) throw new Error("تعذر التحقق من جلسة الحساب.");
    return value;
  }
  async function request(path, options, token) {
    const response = await fetch(base + path, {
      ...options,
      headers: {
        apikey: key,
        Authorization: "Bearer " + (token || key),
        ...(options?.headers || {})
      }
    });
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) { data = raw; }
    if (!response.ok) {
      const detail = data?.message || data?.details || data?.error || data?.hint;
      throw new Error(detail || ("تعذر تنفيذ طلب الصور (HTTP " + response.status + ")."));
    }
    return data;
  }
  function storagePath(path) {
    return String(path).split("/").map(encodeURIComponent).join("/");
  }
  async function cleanupPendingUpload(path, token, reason) {
    let objectRemoved = false;
    try {
      const response = await fetch(base + "/storage/v1/object/" + bucket + "/" + storagePath(path), {
        method:"DELETE",
        headers:{ apikey:key, Authorization:"Bearer " + token }
      });
      if (response.ok || response.status === 404) {
        objectRemoved = true;
      } else {
        const detail = await response.json().catch(() => ({}));
        throw new Error(detail.message || "Storage cleanup failed (HTTP " + response.status + ").");
      }
    } catch (error) {
      console.error("Could not remove failed directory media object:", error);
    }
    if (!objectRemoved) {
      console.error("Keeping pending media metadata so the object remains traceable for administrator cleanup:", reason);
      return;
    }
    try {
      await request("/rest/v1/directory_media_assets?storage_path=eq." + encodeURIComponent(path), {
        method:"DELETE",
        headers:{ "Prefer":"return=minimal" }
      }, token);
    } catch (error) {
      console.error("Could not remove pending media metadata after " + reason + ":", error);
    }
  }
  async function signedUrl(path, token) {
    const result = await request("/storage/v1/object/sign/" + bucket + "/" + storagePath(path), {
      method: "POST",
      headers: { "Content-Type":"application/json" },
      body: JSON.stringify({ expiresIn: 3600 })
    }, token);
    const signed = result?.signedURL || result?.signedUrl;
    if (!signed) throw new Error("تعذر تجهيز رابط عرض الصورة.");
    return /^https?:\/\//i.test(signed) ? signed : base + (signed.startsWith("/storage/v1/") ? signed : "/storage/v1" + (signed.startsWith("/") ? signed : "/" + signed));
  }
  async function renderGallery(options) {
    const root = options?.root;
    const entityId = String(options?.entityId || "");
    const projectId = String(options?.projectId || "");
    if (!root || !base || !key) return;
    if (projectId && !/^[0-9a-f-]{36}$/i.test(projectId)) return;
    if (!projectId && !/^[0-9a-f-]{36}$/i.test(entityId)) return;
    const query = new URLSearchParams({
      select:"id,media_kind,storage_path,caption,sort_order,created_at",
      status:"eq.approved",
      order:"sort_order.asc,created_at.asc",
      limit:"60"
    });
    if (projectId) {
      query.set("project_id", "eq." + projectId);
      query.set("media_kind", "eq.project_gallery");
    } else {
      query.set("directory_entity_id", "eq." + entityId);
      query.set("project_id", "is.null");
      query.set("media_kind", "in.(entity_gallery,service_gallery)");
    }
    let rows = [];
    try {
      rows = await request("/rest/v1/directory_media_assets?" + query.toString(), { method:"GET" });
    } catch (error) {
      console.warn("Approved directory media is not available:", error);
      return;
    }
    if (!Array.isArray(rows) || !rows.length) return;
    const images = [];
    for (const row of rows) {
      try {
        const url = await signedUrl(row.storage_path);
        images.push({ url, caption:row.caption || "" });
      } catch (error) {
        console.warn("A directory media image could not be signed:", error);
      }
    }
    if (!images.length || root.querySelector("[data-directory-media-gallery]")) return;
    const heading = projectId ? "صور المشروع المعتمدة" : "معرض أعمال الشركة ومقدم الخدمة";
    if (!projectId) {
      const existingGallery = root.querySelector(".company-gallery");
      if (existingGallery) {
        const section = existingGallery.closest("section");
        if (section) section.dataset.directoryMediaGallery = "true";
        const existingUrls = new Set([...existingGallery.querySelectorAll("img")].map(image =>
          image.getAttribute("src") || image.src
        ));
        for (const item of images) {
          if (existingUrls.has(item.url)) continue;
          const image = document.createElement("img");
          image.src = item.url;
          image.alt = item.caption || "صورة من الأعمال المعتمدة";
          image.loading = "lazy";
          existingGallery.appendChild(image);
        }
        return;
      }
    }
    const section = document.createElement("section");
    section.className = projectId ? "project-section directory-media-gallery" : "company-profile-section directory-media-gallery";
    section.dataset.directoryMediaGallery = "true";
    if (projectId) {
      section.innerHTML = "<h2>" + heading + "</h2><div class=\"directory-media-grid\">" +
        images.map((item, index) => "<figure><img src=\"" + esc(item.url) + "\" alt=\"" +
          esc(item.caption || heading + " " + (index + 1)) + "\" loading=\"lazy\"><figcaption>" +
          esc(item.caption) + "</figcaption></figure>").join("") + "</div>";
    } else {
      section.innerHTML = "<h2>" + heading + "</h2><div class=\"company-gallery directory-media-grid\">" +
        images.map((item, index) => "<img src=\"" + esc(item.url) + "\" alt=\"" +
          esc(item.caption || heading + " " + (index + 1)) + "\" loading=\"lazy\">").join("") + "</div>";
    }
    root.appendChild(section);
  }
  async function loadEligibleProjects(entityId, token) {
    const links = await request("/rest/v1/directory_project_entities?select=project_id,relation_type&entity_id=eq." +
      encodeURIComponent(entityId) + "&relation_type=in.(developer,land_owner)", { method:"GET" }, token);
    const ids = [...new Set((Array.isArray(links) ? links : []).map(row => row.project_id).filter(Boolean))];
    if (!ids.length) return [];
    const projects = await request("/rest/v1/directory_projects?select=id,name_ar,public_visible,verification_status&id=in.(" +
      ids.map(encodeURIComponent).join(",") + ")&public_visible=eq.true&verification_status=eq.published&order=name_ar.asc",
      { method:"GET" }, token);
    return Array.isArray(projects) ? projects : [];
  }
  async function mountManager(options) {
    const root = options?.root;
    const entityId = String(options?.entityId || "");
    if (!root || !/^[0-9a-f-]{36}$/i.test(entityId) || root.querySelector("[data-directory-media-manager]")) return;
    const panel = document.createElement("section");
    panel.className = "company-profile-section directory-media-manager";
    panel.dataset.directoryMediaManager = "true";
    panel.innerHTML =
      "<h3>رفع صور الشركة والمشروعات</h3>" +
      "<p>ارفع صورًا واضحة بصيغة JPG أو PNG أو WEBP أو AVIF، بحد أقصى 10 ميجابايت للصورة. الصور لا تظهر للزوار إلا بعد مراجعة الإدارة واعتمادها.</p>" +
      "<form class=\"directory-media-upload-form\">" +
      "<label>نوع الصور<select name=\"media_kind\" required>" +
      "<option value=\"entity_gallery\">صور الشركة والأعمال</option>" +
      (options.isServiceProvider ? "<option value=\"service_gallery\">صور الخدمات</option>" : "") +
      "</select></label>" +
      "<label data-project-select hidden>المشروع<select name=\"project_id\"></select></label>" +
      "<label>وصف مختصر للصورة (اختياري)<input name=\"caption\" maxlength=\"240\" placeholder=\"مثال: مشروع سكني – واجهة المبنى\"></label>" +
      "<label>اختيار الصور<input name=\"files\" type=\"file\" accept=\"image/jpeg,image/png,image/webp,image/avif\" multiple required></label>" +
      "<button class=\"btn btn-gold\" type=\"submit\">إرسال الصور للمراجعة</button>" +
      "</form><p class=\"directory-media-status\" role=\"status\" aria-live=\"polite\"></p>";
    root.appendChild(panel);
    const form = panel.querySelector("form");
    const status = panel.querySelector(".directory-media-status");
    const kind = form.elements.media_kind;
    const projectWrap = form.querySelector("[data-project-select]");
    const projectSelect = form.elements.project_id;
    let eligibleProjects = [];
    try {
      const current = await session();
      eligibleProjects = await loadEligibleProjects(entityId, current.access_token);
    } catch (error) {
      status.textContent = error.message || "تعذر تحميل صلاحيات رفع الصور.";
      form.querySelector("button").disabled = true;
      return;
    }
    if (eligibleProjects.length) {
      projectSelect.innerHTML = '<option value="">اختر المشروع</option>' + eligibleProjects.map(project =>
        '<option value="' + esc(project.id) + '">' + esc(project.name_ar || "مشروع") + "</option>").join("");
      const option = document.createElement("option");
      option.value = "project_gallery";
      option.textContent = "صور مشروع منشور";
      kind.appendChild(option);
    }
    kind.addEventListener("change", () => {
      projectWrap.hidden = kind.value !== "project_gallery";
      projectSelect.required = kind.value === "project_gallery";
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector("button");
      const files = [...(form.elements.files.files || [])];
      if (!files.length) { status.textContent = "اختر صورة واحدة على الأقل."; return; }
      if (files.length > 8) { status.textContent = "يمكن إرسال 8 صور كحد أقصى في كل مرة."; return; }
      if (kind.value === "project_gallery" && !projectSelect.value) { status.textContent = "اختر المشروع أولًا."; return; }
      button.disabled = true;
      let uploaded = 0;
      try {
        const current = await session();
        for (const file of files) {
          if (!allowed.has(file.type) || file.size < 1 || file.size > 10 * 1024 * 1024) {
            throw new Error("كل صورة يجب أن تكون بصيغة JPG أو PNG أو WEBP أو AVIF وألا تتجاوز 10 ميجابايت.");
          }
          const ext = fileExtension(file.type);
          const path = entityId + "/" + current.user.id + "/" + crypto.randomUUID() + "." + ext;
          const bytes = await file.arrayBuffer();
          const payload = {
            directory_entity_id:entityId,
            project_id:kind.value === "project_gallery" ? projectSelect.value : null,
            owner_user_id:current.user.id,
            media_kind:kind.value,
            bucket_id:bucket,
            storage_path:path,
            caption:String(form.elements.caption.value || "").trim()
          };

          // Create the pending metadata first. Storage deletion policies require this
          // row, so uploading first could leave an undeletable orphan if metadata fails.
          await request("/rest/v1/directory_media_assets", {
            method:"POST",
            headers:{ "Content-Type":"application/json", "Prefer":"return=minimal" },
            body:JSON.stringify(payload)
          }, current.access_token);

          let storageResponse;
          try {
            storageResponse = await fetch(base + "/storage/v1/object/" + bucket + "/" + storagePath(path), {
              method:"POST",
              headers:{
                apikey:key,
                Authorization:"Bearer " + current.access_token,
                "Content-Type":file.type,
                "x-upsert":"false",
                "cache-control":"3600"
              },
              body:bytes
            });
          } catch (storageError) {
            await cleanupPendingUpload(path, current.access_token, "storage network failure");
            throw storageError;
          }
          if (!storageResponse.ok) {
            const detail = await storageResponse.json().catch(() => ({}));
            // Remove the storage object first while the pending row still authorizes owner cleanup.
            await cleanupPendingUpload(path, current.access_token, "storage upload failure");
            throw new Error(detail.message || "تعذر رفع الصورة إلى التخزين الآمن.");
          }
          uploaded++;
        }
        form.reset();
        projectWrap.hidden = true;
        projectSelect.required = false;
        status.textContent = "تم إرسال " + uploaded + " صورة للمراجعة. ستظهر بعد اعتماد الإدارة.";
      } catch (error) {
        status.textContent = (uploaded ? "تم إرسال " + uploaded + " صورة. " : "") +
          (error.message || "تعذر إرسال الصور.");
      } finally {
        button.disabled = false;
      }
    });
  }
  
  const directoryPreviewCache = new Map();
  const directoryPreviewPending = new Set();

  async function fetchDirectoryPreviewRows(kind, ids) {
    if (!ids.length) return [];
    const query = new URLSearchParams({
      select: "directory_entity_id,project_id,storage_path,caption,sort_order,created_at",
      status: "eq.approved",
      order: "sort_order.asc,created_at.asc",
      limit: "500"
    });
    if (kind === "entities") {
      query.set("directory_entity_id", "in.(" + ids.join(",") + ")");
      query.set("project_id", "is.null");
      query.set("media_kind", "in.(entity_gallery,service_gallery)");
    } else {
      query.set("project_id", "in.(" + ids.join(",") + ")");
      query.set("media_kind", "eq.project_gallery");
    }
    return request("/rest/v1/directory_media_assets?" + query.toString(), { method: "GET" });
  }

  async function mapDirectoryPreviewTasks(tasks, limit, mapper) {
    const results = new Array(tasks.length);
    let cursor = 0;
    const workers = Math.min(limit, tasks.length);
    await Promise.all(Array.from({ length: workers }, async () => {
      while (cursor < tasks.length) {
        const index = cursor++;
        try { results[index] = await mapper(tasks[index]); }
        catch (_) { results[index] = null; }
      }
    }));
    return results;
  }

  function applyDirectoryPreviews(root) {
    if (!root) return;
    root.querySelectorAll("[data-directory-media-preview]").forEach(container => {
      const cacheKey = container.getAttribute("data-directory-media-preview");
      if (container.dataset.previewReady === "true" || !directoryPreviewCache.has(cacheKey)) return;
      container.dataset.previewReady = "true";
      const images = directoryPreviewCache.get(cacheKey) || [];
      if (!images.length) return;
      container.dataset.count = String(images.length);
      images.forEach(item => {
        const image = document.createElement("img");
        image.src = item.url;
        image.alt = item.caption || (cacheKey.startsWith("projects:") ? "صورة معتمدة للمشروع" : "صورة معتمدة للشركة");
        image.loading = "lazy";
        image.decoding = "async";
        image.referrerPolicy = "no-referrer";
        container.appendChild(image);
      });
    });
  }

  async function renderDirectoryPreviews(options) {
    const root = options?.root;
    const records = Array.isArray(options?.records) ? options.records : [];
    if (!root || !base || !key || !records.length) {
      applyDirectoryPreviews(root);
      return;
    }
    const valid = records.map(record => ({
      id: String(record?.id || ""),
      kind: String(record?.kind || "")
    })).filter(record =>
      ["entities", "projects"].includes(record.kind) &&
      /^[0-9a-f-]{36}$/i.test(record.id)
    );
    const missing = valid.filter(record => {
      const cacheKey = record.kind + ":" + record.id;
      return !directoryPreviewCache.has(cacheKey) && !directoryPreviewPending.has(cacheKey);
    });
    if (!missing.length) {
      applyDirectoryPreviews(root);
      return;
    }
    missing.forEach(record => directoryPreviewPending.add(record.kind + ":" + record.id));
    const entityIds = [...new Set(missing.filter(item => item.kind === "entities").map(item => item.id))];
    const projectIds = [...new Set(missing.filter(item => item.kind === "projects").map(item => item.id))];
    try {
      const [entityRows, projectRows] = await Promise.all([
        fetchDirectoryPreviewRows("entities", entityIds),
        fetchDirectoryPreviewRows("projects", projectIds)
      ]);
      if (!Array.isArray(entityRows) || !Array.isArray(projectRows)) throw new Error("Invalid approved media response");
      const rowsByKey = new Map(missing.map(record => [record.kind + ":" + record.id, []]));
      [...entityRows, ...projectRows].forEach(row => {
        const cacheKey = row.directory_entity_id
          ? "entities:" + String(row.directory_entity_id)
          : "projects:" + String(row.project_id || "");
        if (rowsByKey.has(cacheKey) && row.storage_path) rowsByKey.get(cacheKey).push(row);
      });
      const tasks = [];
      rowsByKey.forEach((rows, cacheKey) => rows.slice(0, 2).forEach(row => tasks.push({ cacheKey, row })));
      const imagesByKey = new Map(missing.map(record => [record.kind + ":" + record.id, []]));
      const signed = await mapDirectoryPreviewTasks(tasks, 8, async task => ({
        cacheKey: task.cacheKey,
        image: {
          url: await signedUrl(task.row.storage_path),
          caption: task.row.caption || ""
        }
      }));
      signed.filter(Boolean).forEach(result => imagesByKey.get(result.cacheKey).push(result.image));
      imagesByKey.forEach((images, cacheKey) => directoryPreviewCache.set(cacheKey, images));
    } catch (error) {
      console.warn("Approved directory card previews are not available:", error);
    } finally {
      missing.forEach(record => directoryPreviewPending.delete(record.kind + ":" + record.id));
      applyDirectoryPreviews(root);
    }
  }
  window.AsyutDirectoryMedia = { renderGallery, mountManager, renderDirectoryPreviews };
})();