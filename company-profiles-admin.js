document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const root = document.getElementById("companyProfilesAdminList");
  const status = document.getElementById("companyProfilesAdminStatus");
  const refresh = document.getElementById("companyProfilesAdminRefresh");
  if (!root || !status) return;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  const lines = value => Array.isArray(value) ? value.join("\n") : "";
  const projectsText = value => (Array.isArray(value) ? value : [])
    .map(item => [item?.title || "", item?.description || ""].filter(Boolean).join(" — "))
    .join("\n");

  const imageBucket = "asyut-company-profile-media";
  const imageTypes = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif"};
  async function uploadCompanyImage(file, profileId, admin) {
    if (!file || !imageTypes[file.type] || file.size < 1 || file.size > 10 * 1024 * 1024) {
      throw new Error("اختر صورة JPG أو PNG أو WEBP أو AVIF لا يتجاوز حجمها 10 ميجابايت.");
    }
    const path = "admin/" + profileId + "/" + crypto.randomUUID() + "." + imageTypes[file.type];
    await admin.request("/storage/v1/object/" + imageBucket + "/" + path, {
      method:"POST",
      headers:{"Content-Type":file.type,"x-upsert":"false","cache-control":"3600"},
      body:await file.arrayBuffer()
    });
    const base = String(window.LAYAN_CONFIG?.SUPABASE_URL || "").replace(/\\/+$/, "");
    if (!base) throw new Error("إعداد رابط التخزين غير متاح.");
    return {
      path,
      url:base + "/storage/v1/object/public/" + imageBucket + "/" + path
    };
  }

  async function load() {
    const admin = window.AsyutAdmin;
    if (!admin?.request) return;
    status.textContent = "جارٍ تحميل ملفات الشركات المنشورة...";
    root.innerHTML = "";
    try {
      const rows = await admin.request(
        "/rest/v1/company_profiles_public?select=id,company_name,category,description,services,city,logo_url,address,phone,whatsapp,website,gallery_urls,projects&order=company_name.asc"
      );
      if (!Array.isArray(rows) || !rows.length) {
        status.textContent = "لا توجد ملفات شركات منشورة في هذا المصدر حاليًا. أضف الجهات الجديدة من إدارة الدليل العقاري.";
        return;
      }
      root.innerHTML = rows.map(company =>
        '<article class="admin-ad company-admin-profile" data-company-profile-id="' + esc(company.id) + '">' +
          '<h3>' + esc(company.company_name || "شركة") + '</h3>' +
          '<form data-company-profile-form>' +
            '<div class="as-grid">' +
              '<label>اسم الشركة<input name="company_name" required maxlength="180" value="' + esc(company.company_name) + '"></label>' +
              '<label>التصنيف<input name="category" required maxlength="120" value="' + esc(company.category) + '"></label>' +
              '<label>المدينة<input name="city" maxlength="100" value="' + esc(company.city || "أسيوط") + '"></label>' +
              '<label>رقم الهاتف<input name="phone" type="tel" maxlength="30" value="' + esc(company.phone) + '"></label>' +
              '<label>واتساب<input name="whatsapp" type="tel" maxlength="30" value="' + esc(company.whatsapp) + '"></label>' +
              '<label>الموقع الإلكتروني<input name="website" type="url" maxlength="500" value="' + esc(company.website) + '"></label>' +
              '<label>رابط الشعار<input name="logo_url" type="url" maxlength="1000" value="' + esc(company.logo_url) + '"></label>' +
              '<label>رفع شعار جديد<input name="logo_file" type="file" accept="image/jpeg,image/png,image/webp,image/avif"></label>' +
              '<label>رفع صور أعمال إضافية<input name="gallery_files" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple></label>' +
              '<label>العنوان<input name="address" maxlength="240" value="' + esc(company.address) + '"></label>' +
              '<label class="wide">نبذة الشركة<textarea name="description" rows="3" maxlength="2000" required>' + esc(company.description) + '</textarea></label>' +
              '<label class="wide">الخدمات والتخصصات (كل خدمة في سطر)<textarea name="services" rows="3">' + esc(lines(company.services)) + '</textarea></label>' +
              '<label class="wide">صور الأعمال (رابط واحد في كل سطر)<textarea name="gallery_urls" rows="3">' + esc(lines(company.gallery_urls)) + '</textarea></label>' +
              '<label class="wide">المشروعات والأعمال (اسم المشروع — الوصف، كل مشروع في سطر)<textarea name="projects" rows="4">' + esc(projectsText(company.projects)) + '</textarea></label>' +
            '</div>' +
            '<p data-company-save-status class="admin-empty" role="status" aria-live="polite"></p>' +
            '<button class="btn btn-gold" type="submit">حفظ تعديلات الإدارة</button>' +
          '</form>' +
        '</article>'
      ).join("");
      status.textContent = "عدد الملفات المنشورة المتاحة للإدارة: " + rows.length;
    } catch (error) {
      status.textContent = error.message || "تعذر تحميل ملفات الشركات.";
    }
  }

  root.addEventListener("submit", async event => {
    const form = event.target.closest("[data-company-profile-form]");
    const card = event.target.closest("[data-company-profile-id]");
    if (!form || !card) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const value = name => String(data.get(name) || "").trim();
    const urlFields = ["website","logo_url"];
    for (const name of urlFields) {
      const raw = value(name);
      if (raw && !/^https?:\/\//i.test(raw)) {
        form.elements.namedItem(name).setCustomValidity("أدخل رابطًا يبدأ بـ https:// أو http://.");
        form.reportValidity();
        form.elements.namedItem(name).setCustomValidity("");
        return;
      }
    }
    const gallery = value("gallery_urls").split(/\n+/).map(item => item.trim()).filter(Boolean);
    if (gallery.some(url => !/^https?:\/\//i.test(url))) {
      const field = form.elements.namedItem("gallery_urls");
      field.setCustomValidity("تأكد أن كل رابط صورة يبدأ بـ https:// أو http://.");
      form.reportValidity();
      field.setCustomValidity("");
      return;
    }
    const projects = value("projects").split(/\n+/).map(line => line.trim()).filter(Boolean).map(line => {
      const parts = line.split("—");
      return { title:(parts.shift() || "عمل سابق").trim(), description:parts.join("—").trim() };
    });
    const uploadedPaths = [];
    const admin = window.AsyutAdmin;
    try {
      const profileId = card.dataset.companyProfileId;
      const logoFile = form.elements.namedItem("logo_file")?.files?.[0];
      if (logoFile) {
        feedback.textContent = "جارٍ رفع الشعار...";
        const uploaded = await uploadCompanyImage(logoFile, profileId, admin);
        uploadedPaths.push(uploaded.path);
        form.elements.namedItem("logo_url").value = uploaded.url;
      }
      const galleryFiles = [...(form.elements.namedItem("gallery_files")?.files || [])];
      if (galleryFiles.length > 8) throw new Error("يمكن رفع 8 صور أعمال كحد أقصى في المرة الواحدة.");
      const gallery = value("gallery_urls").split(/\\n+/).map(item => item.trim()).filter(Boolean);
      for (const file of galleryFiles) {
        feedback.textContent = "جارٍ رفع صور الأعمال...";
        const uploaded = await uploadCompanyImage(file, profileId, admin);
        uploadedPaths.push(uploaded.path);
        gallery.push(uploaded.url);
      }
      const payload = {
      company_name:value("company_name"),
      category:value("category"),
      description:value("description"),
      services:value("services").split(/\n+/).map(item => item.trim()).filter(Boolean),
      city:value("city") || "أسيوط",
      address:value("address") || null,
      phone:value("phone"),
      whatsapp:value("whatsapp") || null,
      website:value("website") || null,
      logo_url:value("logo_url") || null,
      gallery_urls:gallery,
      projects
      };
      const button = form.querySelector('button[type="submit"]');
      feedback.textContent = "جارٍ حفظ التعديلات...";
      await admin.request(
        "/rest/v1/rpc/layan_admin_update_company_profile",
        { method:"POST", body:JSON.stringify({p_id:profileId,p_payload:payload}) }
      );
      feedback.textContent = "تم حفظ الملف بواسطة الإدارة.";
      status.textContent = "تم تحديث ملف " + payload.company_name + ".";
    } catch (error) {
      if (uploadedPaths.length) {
        try {
          await admin.request("/storage/v1/object/" + imageBucket, {
            method:"DELETE",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({prefixes:uploadedPaths})
          });
        } catch (cleanupError) {
          console.error("Company profile image cleanup failed:", cleanupError);
        }
      }
      feedback.textContent = error.message || "تعذر حفظ التعديلات.";
    } finally {
      button.disabled = false;
    }
  });

  refresh?.addEventListener("click", load);
  window.addEventListener("asyut:admin-ready", load);
});
