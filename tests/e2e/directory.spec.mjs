import { test, expect } from "@playwright/test";

const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";

const fixtures = {
  directory_entities: [
    { id:"entity-1",name_ar:"شركة اختبار التطوير",entity_type:"developer",description:"مطور عقاري تجريبي",website_url:"https://developer.example",primary_area_id:"area-1",latitude:27.2050,longitude:31.1540,location_precision:"street",location_source_id:"source-1",location_verified_at:"2026-11-04",location_public:true,verification_status:"published",public_visible:true },
    { id:"entity-2",name_ar:"هيئة اختبار عامة",entity_type:"public_authority",description:"جهة عامة تجريبية",website_url:"https://authority.example",primary_area_id:"area-1",verification_status:"published",public_visible:true },
    { id:"entity-3",name_ar:"مكتب استشارات تجريبي",entity_type:"consultant",service_category:"engineering_design",description:"استشارات هندسية",website_url:"",primary_area_id:"area-1",verification_status:"published",public_visible:true },
    { id:"entity-4",name_ar:"مكتب تسويق تجريبي",entity_type:"marketing",service_category:"real_estate_marketing",description:"تسويق ووساطة عقارية",website_url:"",primary_area_id:"area-1",verification_status:"published",public_visible:true },
    { id:"entity-5",name_ar:"مقاولات تجريبية",entity_type:"contractor",service_category:"contracting_construction",description:"مقاولات وتشطيبات",website_url:"",primary_area_id:"area-1",verification_status:"published",public_visible:true }
  ],
  directory_projects: [
    { id:"project-1",name_ar:"مشروع اختبار النخيل",project_type:"residential",description:"مشروع سكني تجريبي",location_text:"أسيوط الجديدة",project_status:"unknown",area_id:"area-1",verification_status:"published",public_visible:true }
  ],
  directory_areas: [
    { id:"area-1",slug:"new-asyut",name_ar:"أسيوط الجديدة",name_en:"New Assiut",area_type:"new_city",parent_id:null,verification_status:"published",public_visible:true,is_active:true,latitude:null,longitude:null,location_public:false },
    { id:"area-2",slug:"verified-zone",name_ar:"منطقة اختبار موثقة",name_en:"Verified Test Zone",area_type:"district",parent_id:"area-1",latitude:27.2100,longitude:31.1600,location_precision:"area_centroid",location_source_id:"source-1",location_verified_at:"2026-11-04",location_public:true,verification_status:"published",public_visible:true,is_active:true }
  ],
  directory_sources: [
    { id:"source-1",title:"المصدر الرسمي التجريبي",publisher:"جهة اختبار",source_type:"مصدر رسمي",source_url:"https://example.org/source",accessed_at:"2026-11-02",confidence_level:"official",is_public:true }
  ],
  directory_opportunities: [
    { id:"opportunity-1",name_ar:"طرح مخازن تجارية بأسيوط الجديدة",city:"أسيوط الجديدة",activity:"مخازن تجارية",size_description:"مساحة تجريبية",terms_as_published:"تفاصيل الطرح التجريبي",announcement_date:"2026-11-01",opportunity_type:"طرح حكومي",source_claimed_status:"معلن",verification_status:"published",public_visible:true }
  ],
  directory_entity_sources:[{entity_id:"entity-1",source_id:"source-1",claim_key:"company"}],
  directory_project_sources:[{project_id:"project-1",source_id:"source-1",claim_key:"project"}],
  directory_opportunity_sources:[{opportunity_id:"opportunity-1",source_id:"source-1",claim_key:"opportunity"}]
};

async function mockDirectoryApi(page) {
  await page.route(SUPABASE + "/rest/v1/**", async route => {
    const url=new URL(route.request().url());
    const table=url.pathname.split("/").pop();
    await route.fulfill({
      status:200,
      contentType:"application/json",
      body:JSON.stringify(fixtures[table]||[])
    });
  });
}

test("directory shows reference entities only and excludes companies and service providers", async ({page})=>{
  await mockDirectoryApi(page);
  await page.goto("/directory.html");
  await expect(page.locator(".directory-tabs button[data-view='entities']")).toHaveText("الجهات");
  await expect(page.locator("#directoryResults .directory-card")).toHaveCount(2);
  const options=await page.locator("#directoryTypeFilter option").allTextContents();
  expect(options.join(" ")).toContain("مطور عقاري");
  expect(options.join(" ")).toContain("جهة حكومية / عامة");
  for(const excluded of ["تسويق عقاري","وساطة ومكتب عقاري","مقاولات","استشارات عقارية","مكتب مبيعات"]) {
    expect(options.join(" ")).not.toContain(excluded);
  }
  await expect(page.locator("#directoryResults")).not.toContainText("مكتب استشارات تجريبي");
  await expect(page.locator("#directoryResults")).not.toContainText("مكتب تسويق تجريبي");
  await expect(page.locator("#directoryResults")).not.toContainText("مقاولات تجريبية");
  await page.locator("#directoryTypeFilter").selectOption("public_authority");
  await expect(page.locator("#directoryResults .directory-card")).toHaveCount(1);
  await expect(page.locator("#directoryResults")).toContainText("هيئة اختبار عامة");
});

test("published company and authority cards open their matching profile pages", async ({page})=>{
  await mockDirectoryApi(page);
  await page.goto("/directory.html");

  const companyCard=page.locator("#directoryResults .directory-card").filter({hasText:"شركة اختبار التطوير"});
  await expect(companyCard.locator("a.directory-card-profile-link"))
    .toHaveAttribute("href","./company.html?entity_id=entity-1");
  await expect(companyCard.locator("a.directory-card-profile-link"))
    .toHaveText("عرض ملف الشركة ↗");

  await page.locator("#directoryTypeFilter").selectOption("public_authority");
  const authorityCard=page.locator("#directoryResults .directory-card").filter({hasText:"هيئة اختبار عامة"});
  await expect(authorityCard.locator("a.directory-card-profile-link"))
    .toHaveAttribute("href","./company.html?entity_id=entity-2");
  await expect(authorityCard.locator("a.directory-card-profile-link"))
    .toHaveText("عرض ملف الجهة ↗");
});

test("public directory has four visitor-facing tabs and no sources section", async ({page})=>{
  await mockDirectoryApi(page);
  await page.goto("/directory.html");

  await expect(page.locator(".directory-tabs button")).toHaveCount(4);
  await expect(page.locator("[data-view='sources']")).toHaveCount(0);
  await expect(page.locator("#statSources")).toHaveCount(0);

  await page.locator("[data-view='projects']").click();
  await expect(page.locator("#directoryResults .directory-card")).toHaveCount(1);
  await page.locator("#directoryAreaFilter").selectOption("area-1");
  await expect(page.locator("#directoryResults")).toContainText("مشروع اختبار النخيل");

  await page.locator("[data-view='areas']").click();
  await page.locator("#directorySearch").fill("أسيوط الجديدة");
  await expect(page.locator("#directoryResults .directory-card")).toHaveCount(1);

  await page.locator("#directorySearch").fill("");
  await page.locator("[data-view='opportunities']").click();
  await page.locator("#directorySearch").fill("مخازن تجارية");
  await expect(page.locator("#directoryResults .directory-card")).toHaveCount(1);
  await expect(page.locator("#directoryResults")).toContainText("أسيوط الجديدة");
  await page.locator("#directorySearch").fill("");
  await page.locator("#directoryAreaFilter").selectOption("area-1");
  await expect(page.locator("#directoryResults .directory-card")).toHaveCount(1);
});


test("directory map searches the selected published area without inventing a location pin", async ({page})=>{
  await mockDirectoryApi(page);
  await page.goto("/directory.html");
  await page.locator("#directoryMapArea").selectOption("area-1");
  const query=encodeURIComponent("أسيوط الجديدة, Assiut, Egypt");
  await expect(page.locator("#directoryMapFrame")).toHaveAttribute(
    "src",
    "https://maps.google.com/maps?q="+query+"&output=embed"
  );
  await expect(page.locator("#directoryMapOpen")).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query="+query
  );
  await expect(page.locator("#directoryMapNote")).toContainText("يعرض Google Maps نتائج بحث");
  await expect(page.locator("#directoryMapNote")).toContainText("داخل نطاق أسيوط");
  await page.locator("#directoryMapArea").selectOption("");
  await expect(page.locator("#directoryMapOpen")).toContainText("نطاق أسيوط");
});

test("only public points backed by an official source create map links", async ({page})=>{
  await mockDirectoryApi(page);
  await page.goto("/directory.html");
  await page.locator("#directoryMapArea").selectOption("area-2");
  const query=encodeURIComponent("27.21,31.16");
  await expect(page.locator("#directoryMapFrame")).toHaveAttribute(
    "src","https://maps.google.com/maps?q="+query+"&output=embed"
  );
  await expect(page.locator("#directoryMapNote")).toContainText("موقع المنطقة المختارة على الخريطة");
  await expect(page.locator("#directoryMapNote")).not.toContainText("المصدر الرسمي التجريبي");

  await page.locator("[data-view='entities']").click();
  const verifiedCard=page.locator("#directoryResults .directory-card").filter({hasText:"شركة اختبار التطوير"});
  await expect(verifiedCard.locator(".directory-verified-location a")).toHaveAttribute(
    "href","https://www.google.com/maps/search/?api=1&query="+encodeURIComponent("27.205,31.154")
  );
  await expect(verifiedCard.locator(".directory-verified-location")).toContainText("عرض الموقع على الخريطة");

  const unverifiedCard=page.locator("#directoryResults .directory-card").filter({hasText:"هيئة اختبار عامة"});
  await expect(unverifiedCard.locator(".directory-verified-location")).toHaveCount(0);
});

test("directory layout has no horizontal overflow on mobile", async ({page})=>{
  await mockDirectoryApi(page);
  await page.goto("/directory.html");
  const dimensions=await page.evaluate(()=>({
    clientWidth:document.documentElement.clientWidth,
    scrollWidth:document.documentElement.scrollWidth
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth+1);
});


const adminFixtures = () => ({
  directory_entities: [{
    id:"11111111-1111-4111-8111-111111111101",name_ar:"شركة أسيوط التجريبية",name_en:"Assiut Test Company",
    entity_type:"developer",description:"مطور تجريبي",website_url:"https://developer.example",
    public_phone:null,public_email:null,public_address:null,primary_area_id:"33333333-3333-4333-8333-333333333301",
    verification_status:"needs_review",public_visible:false,last_verified_at:null,next_review_at:null
  }],
  directory_projects: [{
    id:"22222222-2222-4222-8222-222222222201",name_ar:"مشروع اختبار أسيوط",name_en:"Assiut Test Project",
    project_type:"residential",description:"مشروع تجريبي",location_text:"أسيوط الجديدة",
    project_status:"unknown",area_id:"33333333-3333-4333-8333-333333333301",verification_status:"draft",public_visible:false
  }],
  directory_areas: [{
    id:"33333333-3333-4333-8333-333333333301",name_ar:"أسيوط الجديدة",name_en:"New Assiut",slug:"new-assiut",
    area_type:"new_city",parent_id:null,description:"منطقة اختبار",is_active:true,
    verification_status:"published",public_visible:true,notes:null
  }],
  directory_opportunities: [],
  directory_sources: [],
  directory_entity_private: [],
  directory_project_private: [],
  directory_entity_sources: [],
  directory_project_sources: [],
  directory_opportunity_sources: [],
  directory_project_entities: [],
  directory_media_assets: [],
  marketplace_listings: [],
  marketplace_listing_provider_links: [],
  directory_change_log: []
});

async function mockDirectoryAdmin(page, { isAdmin = true } = {}) {
  const db = adminFixtures();
  const session = {
    access_token:"admin-test-token",
    refresh_token:"admin-test-refresh",
    token_type:"bearer",
    expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id:"77777777-7777-4777-8777-777777777701",email:"admin@example.test"}
  };
  await page.route("**/config.js*", route => route.fulfill({
    status:200,contentType:"application/javascript",
    body:'window.LAYAN_CONFIG = { SUPABASE_URL: "' + SUPABASE + '", SUPABASE_PUBLISHABLE_KEY: "test-publishable-key" };'
  }));
  await page.route("**/gubabase.js*", route => route.fulfill({
    status:200,contentType:"application/javascript",
    body:'const testAdminSession = ' + JSON.stringify(session) + '; window.LAYAN_SUPABASE = {' +
      'getSession: () => testAdminSession,' +
      'requireAuthenticated: async () => testAdminSession,' +
      'signOut: async () => {}' +
    '};'
  }));

  await page.route(SUPABASE + "/rest/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split("/").pop();
    const method = request.method();
    if (table === "layan_is_admin") {
      await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(isAdmin)});
      return;
    }
    if (method === "GET") {
      await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(db[table] || [])});
      return;
    }
    const body = request.postDataJSON() || {};
    if (method === "POST" && table === "marketplace_listing_provider_links") {
      if (db.marketplace_listing_provider_links.some(link => String(link.listing_id) === String(body.listing_id))) {
        await route.fulfill({status:409,contentType:"application/json",body:JSON.stringify({message:"listing already linked"})});
        return;
      }
      db.marketplace_listing_provider_links.push(body);
      await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify([body])});
      return;
    }
    if (method === "POST" && table === "directory_entities") {
      const row = {id:"55555555-5555-4555-8555-555555555501",verification_status:"draft",public_visible:false,...body};
      db.directory_entities.push(row);
      await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify([row])});
      return;
    }
    if (method === "POST" && table === "directory_projects") {
      const row = {id:"66666666-6666-4666-8666-666666666601",verification_status:"draft",public_visible:false,...body};
      db.directory_projects.push(row);
      await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify([row])});
      return;
    }
    if (method === "POST" && table === "directory_project_entities") {
      db.directory_project_entities.push(body);
      await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify([body])});
      return;
    }
    if (method === "POST" && table === "directory_media_assets") {
      const row = {id:"media-admin-created",...body};
      db.directory_media_assets.push(row);
      await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify([row])});
      return;
    }
    if (method === "POST" && table === "directory_sources") {
      const row = {id:"44444444-4444-4444-8444-444444444401",accessed_at:"2026-11-03T08:00:00Z",...body};
      db.directory_sources.push(row);
      await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify([row])});
      return;
    }
    if (method === "POST" && table === "directory_entity_sources") {
      db.directory_entity_sources.push(body);
      await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify([body])});
      return;
    }
    if (method === "POST" && table === "directory_change_log") {
      const row = {id:"change-" + (db.directory_change_log.length + 1),created_at:new Date().toISOString(),...body};
      db.directory_change_log.unshift(row);
      await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify([row])});
      return;
    }
    if (method === "DELETE" && table === "marketplace_listing_provider_links") {
      const listingId = url.searchParams.get("listing_id")?.replace(/^eq\./, "");
      const entityId = url.searchParams.get("directory_entity_id")?.replace(/^eq\./, "");
      db.marketplace_listing_provider_links = db.marketplace_listing_provider_links.filter(link =>
        String(link.listing_id) !== listingId || String(link.directory_entity_id) !== entityId
      );
      await route.fulfill({status:204,body:""});
      return;
    }
    if (method === "PATCH") {
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      const row = (db[table] || []).find(item => item.id === id);
      if (!row) {
        await route.fulfill({status:200,contentType:"application/json",body:"[]"});
        return;
      }
      Object.assign(row, body);
      await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify([row])});
      return;
    }
    await route.fulfill({status:200,contentType:"application/json",body:"[]"});
  });
  return db;
}


test("company directory general map and outbound Google Maps link remain visible on mobile", async ({page})=>{
  await page.route(SUPABASE + "/rest/v1/company_profiles_public**", route =>
    route.fulfill({status:200,contentType:"application/json",body:"[]"})
  );
  await page.setViewportSize({width:375,height:812});
  await page.goto("/companies.html");
  await expect(page.locator(".company-map-panel h2")).toHaveText("خريطة نطاق أسيوط");
  await expect(page.locator(".company-map-frame iframe")).toHaveAttribute("title","خريطة أسيوط");
  await expect(page.locator(".company-map-panel a")).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=Assiut%2C%20Egypt"
  );
  const dimensions=await page.evaluate(()=>({
    clientWidth:document.documentElement.clientWidth,
    scrollWidth:document.documentElement.scrollWidth
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth+1);
});

test("directory admin blocks an authenticated account without the admin role", async ({page}) => {
  await mockDirectoryAdmin(page,{isAdmin:false});
  await page.goto("/directory-admin.html");
  await expect(page.locator("#dirAdminLoginPanel")).toBeVisible();
  await expect(page.locator("#dirAdminPanel")).toBeHidden();
  for (const selector of ["#dirAdminEntityCreateForm", "#dirAdminProjectCreateForm", "#dirAdminUploadForm", "#dirAdminProviderLinksPanel"]) {
    await expect(page.locator(selector)).toBeHidden();
  }
  await expect(page.locator("#dirAdminStatus")).toContainText("يلزم تسجيل الدخول بحساب مسؤول قاعدة البيانات.");
});

test("directory admin reviews, sources, publication and audit history", async ({page}) => {
  const db = await mockDirectoryAdmin(page,{isAdmin:true});
  await page.goto("/directory-admin.html");
  await expect(page.locator("#dirAdminPanel")).toBeVisible();
  await expect(page.locator("#dirAdminStatus")).toContainText("تم التحقق من صلاحية مسؤول قاعدة البيانات.");
  await expect(page.locator("#dirAdminRecords [data-kind=entities]")).toHaveCount(1);
  await expect(page.locator("#dirAdminRecords")).toContainText("شركة أسيوط التجريبية");

  await page.locator("#dirAdminAreaFilter").selectOption("33333333-3333-4333-8333-333333333301");
  await expect(page.locator("#dirAdminRecords [data-kind=entities]")).toHaveCount(1);
  await page.locator("#dirAdminSearch").fill("اسم غير موجود");
  await expect(page.locator("#dirAdminRecords .dir-admin-empty")).toBeVisible();
  await page.locator("#dirAdminSearch").fill("");

  await page.locator("[data-view=sources]").click();
  await expect(page.locator("#dirAdminSourceForm")).toBeVisible();
  await page.locator("#dirAdminSourceForm [name=title]").fill("الموقع الرسمي التجريبي");
  await page.locator("#dirAdminSourceForm [name=publisher]").fill("جهة اختبار");
  await page.locator("#dirAdminSourceForm [name=source_type]").fill("موقع رسمي");
  await page.locator("#dirAdminSourceForm [name=source_url]").fill("https://example.org/official");
  await page.locator("#dirAdminSourceForm [name=confidence_level]").selectOption("official");
  await page.locator("#dirAdminSourceForm [name=is_public]").check();
  await page.locator("#dirAdminSourceForm button[type=submit]").click();
  await expect(page.locator("#dirAdminRecords [data-kind=sources]")).toHaveCount(1);
  expect(db.directory_change_log).toHaveLength(1);

  await page.locator("[data-view=entities]").click();
  const entity = page.locator("#dirAdminRecords [data-kind=entities]");
  await entity.locator("[data-link-source]").selectOption("44444444-4444-4444-8444-444444444401");
  await entity.locator("[data-link-record]").click();
  await expect(page.locator("#dirAdminStatus")).toContainText("تم ربط المصدر بالسجل وتسجيل العملية.");
  await expect(entity.locator(".dir-admin-sources")).toContainText("الموقع الرسمي التجريبي");
  expect(db.directory_entity_sources).toHaveLength(1);

  // Map coordinates are not public by default; publish only with an official linked source.
  await entity.locator("[data-field=latitude]").fill("27.205");
  await entity.locator("[data-field=longitude]").fill("31.154");
  await entity.locator("[data-field=location_precision]").selectOption("street");
  await entity.locator("[data-field=location_source_id]").selectOption("44444444-4444-4444-8444-444444444401");
  await entity.locator("[data-field=location_verified_at]").fill("2026-11-04");
  await entity.locator("[data-field=location_public]").check();

  page.on("dialog",dialog => dialog.accept());
  await entity.locator("[data-confirm]").check();
  await entity.locator("[data-publish]").click();
  await expect(page.locator("#dirAdminRecords [data-kind=entities]")).toContainText("منشور");
  expect(db.directory_entities[0].location_public).toBe(true);
  expect(Number(db.directory_entities[0].latitude)).toBeCloseTo(27.205,6);
  expect(db.directory_entities[0].location_source_id).toBe("44444444-4444-4444-8444-444444444401");
  expect(db.directory_change_log).toHaveLength(3);

  await page.locator("[data-view=history]").click();
  await expect(page.locator(".dir-admin-log")).toHaveCount(3);
  await expect(page.locator("#dirAdminRecords")).toContainText("اعتماد ونشر سجل");
});

test("only an authenticated admin can create company files, projects and upload approved media", async ({ page }) => {
  const db = await mockDirectoryAdmin(page, { isAdmin: true });
  await page.route(SUPABASE + "/storage/v1/object/asyut-directory-media/**", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "uploaded" }) })
  );
  await page.route(SUPABASE + "/storage/v1/object/sign/asyut-directory-media/**", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ signedURL: "https://signed.example.test/media.png" }) })
  );

  await page.goto("/directory-admin.html");
  await expect(page.locator("#dirAdminPanel")).toBeVisible();
  await expect(page.locator("#dirAdminEntityCreateForm")).toBeVisible();
  await expect(page.locator("#dirAdminProjectCreateForm")).toBeVisible();
  await expect(page.locator("#dirAdminUploadForm")).toBeVisible();

  const entityForm = page.locator("#dirAdminEntityCreateForm");
  await entityForm.locator("[name=name_ar]").fill("مؤسسة اختبار جديدة");
  await entityForm.locator("[name=entity_type]").selectOption("other");
  await entityForm.locator("[name=service_category]").selectOption("building_materials");
  await entityForm.locator("[name=public_phone]").fill("01012345678");
  await entityForm.locator("button[type=submit]").click();
  await expect(page.locator("#dirAdminCreateStatus")).toContainText("تم إنشاء الملف كمسودة غير منشورة");
  expect(db.directory_entities.find(row => row.id === "55555555-5555-4555-8555-555555555501")).toMatchObject({
    name_ar: "مؤسسة اختبار جديدة", verification_status: "draft", public_visible: false
  });

  const projectForm = page.locator("#dirAdminProjectCreateForm");
  await projectForm.locator("[name=name_ar]").fill("مشروع اختبار جديد");
  await projectForm.locator("[name=entity_id]").selectOption("55555555-5555-4555-8555-555555555501");
  await projectForm.locator("[name=relation_type]").selectOption("developer");
  await projectForm.locator("[name=area_id]").selectOption("33333333-3333-4333-8333-333333333301");
  await projectForm.locator("button[type=submit]").click();
  await expect(page.locator("#dirAdminCreateStatus")).toContainText("تم إنشاء المشروع وربطه بالشركة كمسودة غير منشورة");
  expect(db.directory_projects.find(row => row.id === "66666666-6666-4666-8666-666666666601")).toMatchObject({
    name_ar: "مشروع اختبار جديد", verification_status: "draft", public_visible: false
  });
  expect(db.directory_project_entities).toContainEqual({
    project_id: "66666666-6666-4666-8666-666666666601", entity_id: "55555555-5555-4555-8555-555555555501", relation_type: "developer"
  });

  const upload = page.locator("#dirAdminUploadForm");
  await expect(upload.locator("#dirAdminUploadEntity option[value='55555555-5555-4555-8555-555555555501']")).toHaveCount(1);
  await upload.locator("#dirAdminUploadEntity").selectOption("55555555-5555-4555-8555-555555555501");
  await upload.locator("#dirAdminUploadKind").selectOption("project_gallery");
  await expect(upload.locator("#dirAdminUploadProject option[value='66666666-6666-4666-8666-666666666601']")).toHaveCount(1);
  await upload.locator("#dirAdminUploadProject").selectOption("66666666-6666-4666-8666-666666666601");
  await upload.locator("#dirAdminUploadFiles").setInputFiles({
    name: "company-work.png", mimeType: "image/png",
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  });
  await upload.locator("button[type=submit]").click();
  await expect(page.locator("#dirAdminUploadStatus")).toContainText("تم رفع واعتماد 1 صورة");
  expect(db.directory_media_assets).toHaveLength(1);
  expect(db.directory_media_assets[0]).toMatchObject({
    directory_entity_id: "55555555-5555-4555-8555-555555555501",
    project_id: "66666666-6666-4666-8666-666666666601",
    media_kind: "project_gallery",
    bucket_id: "asyut-directory-media",
    status: "approved",
    reviewed_by: "77777777-7777-4777-8777-777777777701"
  });
});

test("directory admin alone can link and unlink approved service ads to published provider profiles", async ({page}) => {
  const db = await mockDirectoryAdmin(page, {isAdmin:true});
  const providerId = "99999999-9999-4999-8999-999999999901";
  const listingId = "88888888-8888-4888-8888-888888888801";
  db.directory_entities.push({
    id:providerId,name_ar:"مقدم خدمة اختبار",entity_type:"contractor",
    service_category:"building_materials",verification_status:"published",public_visible:true
  });
  db.marketplace_listings.push({
    id:listingId,title:"إعلان تشطيبات معتمد للاختبار",category:"مواد البناء والتشطيب",
    city:"مدينة أسيوط",status:"approved",created_at:"2026-12-02T05:00:00Z"
  });

  await page.goto("/directory-admin.html");
  const form = page.locator("#dirAdminProviderLinkForm");
  await expect(form).toBeVisible();
  await expect(form.locator("#dirAdminProviderListing option[value='" + listingId + "']")).toHaveCount(1);
  await expect(form.locator("#dirAdminProviderEntity option[value='" + providerId + "']")).toHaveCount(1);
  await form.locator("#dirAdminProviderListing").selectOption(listingId);
  await form.locator("#dirAdminProviderEntity").selectOption(providerId);
  await form.locator("button[type=submit]").click();

  await expect(page.locator("#dirAdminProviderLinkStatus")).toContainText("تم ربط الإعلان بملف مقدم الخدمة");
  await expect(page.locator("#dirAdminProviderLinksList")).toContainText("إعلان تشطيبات معتمد للاختبار");
  await expect(page.locator("#dirAdminProviderLinksList")).toContainText("مقدم خدمة اختبار");
  expect(db.marketplace_listing_provider_links).toHaveLength(1);
  expect(db.marketplace_listing_provider_links[0]).toMatchObject({
    listing_id:listingId,directory_entity_id:providerId,linked_by:"77777777-7777-4777-8777-777777777701"
  });

  page.once("dialog", dialog => dialog.accept());
  await page.locator("#dirAdminProviderLinksList [data-remove-provider-link]").click();
  await expect(page.locator("#dirAdminProviderLinkStatus")).toContainText("تم إلغاء الربط");
  await expect(page.locator("#dirAdminProviderLinksList")).toContainText("لا توجد روابط");
  expect(db.marketplace_listing_provider_links).toHaveLength(0);
  expect(db.directory_change_log.filter(row => row.table_name === "marketplace_listing_provider_links")).toHaveLength(2);
});

test("directory admin page has no horizontal overflow on a phone viewport", async ({page}) => {
  await mockDirectoryAdmin(page,{isAdmin:true});
  await page.setViewportSize({width:375,height:812});
  await page.goto("/directory-admin.html");
  const dimensions = await page.evaluate(() => ({
    clientWidth:document.documentElement.clientWidth,
    scrollWidth:document.documentElement.scrollWidth
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);
});

test("public directory buttons stay compact and aligned on mobile", async ({page}) => {
  await mockDirectoryApi(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto("/directory.html");

  const header = page.locator("header.topbar");
  await expect(header).toHaveCSS("flex-direction","column");
  await expect(header.locator(".top-actions")).toHaveCSS("display","grid");

  const actionColumns = await header.locator(".top-actions").evaluate(el =>
    getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
  );
  expect(actionColumns).toBe(2);

  const nav = header.locator("nav");
  await expect(nav).toHaveCSS("display","grid");
  const navColumns = await nav.evaluate(el =>
    getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
  );
  expect(navColumns).toBe(3);

  const navHeights = await nav.locator("a:visible").evaluateAll(links =>
    links.map(link => Math.round(link.getBoundingClientRect().height))
  );
  expect(navHeights.length).toBeGreaterThan(0);
  expect(navHeights.every(height => height >= 36)).toBeTruthy();

  const tabs = page.locator(".directory-tabs");
  await expect(tabs).toHaveCSS("display","grid");
  const tabColumns = await tabs.evaluate(el =>
    getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
  );
  expect(tabColumns).toBe(2);
  await expect(page.locator(".directory-tabs button")).toHaveCount(4);

  const dimensions = await page.evaluate(() => ({
    clientWidth:document.documentElement.clientWidth,
    scrollWidth:document.documentElement.scrollWidth
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);
});

test("public directory uses the populated offline snapshot when Supabase is unavailable", async ({page})=>{
  await page.route(SUPABASE + "/rest/v1/**", route => route.abort());
  await page.goto("/directory.html");
  await expect(page.locator("#directoryResults .directory-card")).toHaveCount(19);
  await page.locator("[data-view='projects']").click();
  await expect(page.locator("#directoryResults .directory-card")).toHaveCount(18);
  await page.locator("[data-view='areas']").click();
  await expect(page.locator("#directoryResults .directory-card")).toHaveCount(13);
});
