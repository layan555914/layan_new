document.addEventListener("DOMContentLoaded",()=>{"use strict";
const cfg=window.LAYAN_CONFIG||{},base=String(cfg.SUPABASE_URL||"").replace(/\/$/,""),key=cfg.SUPABASE_PUBLISHABLE_KEY||"";
const $=id=>document.getElementById(id),grid=$("companyDirectoryGrid"),count=$("companyDirectoryCount"),marketingGrid=$("marketingCompaniesGrid"),developmentGrid=$("developmentCompaniesGrid"),marketingCount=$("marketingCompaniesCount"),developmentCount=$("developmentCompaniesCount"),dialog=$("companyRegisterDialog"),form=$("companyRegisterForm"),status=$("companyRegisterStatus");
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl=v=>{try{const u=new URL(String(v||""));return ["https:","http:"].includes(u.protocol)?u.href:""}catch(_){return ""}};
function entityBrandMarkup(name,logo){
 const label=String(name||"جهة").trim();
 const initial=label.slice(0,1)||"؟";
 return '<span class="aq-entity-brand" role="img" aria-label="شعار '+esc(label)+'">'+
  (logo?'<img src="'+esc(logo)+'" alt="" loading="lazy" decoding="async" onerror="this.hidden=true;this.nextElementSibling.hidden=false">':"")+
  '<span class="aq-entity-brand__fallback"'+(logo?" hidden":"")+'><strong>'+esc(initial)+'</strong><small>الشعار غير متاح</small></span></span>';
}
function session(){return window.LAYAN_SUPABASE?.getSession?.()||null}
async function verifiedSession(){const auth=window.LAYAN_SUPABASE;if(!auth?.requireAuthenticated)throw Error("تعذر تحميل نظام تسجيل الدخول. حدّث الصفحة وحاول مرة أخرى.");return await auth.requireAuthenticated()}
async function api(path,options={}){if(!base||!key)throw Error("إعدادات الاتصال بقاعدة البيانات غير مكتملة.");const s=session();const r=await fetch(base+"/rest/v1/"+path,{...options,headers:{apikey:key,Authorization:"Bearer "+(s?.access_token||key),"Content-Type":"application/json",...(options.headers||{})}});const raw=await r.text();let d=null;try{d=raw?JSON.parse(raw):null}catch(_){}if(!r.ok)throw Error(d?.message||d?.details||"تعذر تنفيذ الطلب.");return d}
let companies=[],directoryEntities=[],existingProfileId=null,existingStatus=null,supportsDraft=false,submissionSaved=false,profileLookupComplete=false,existingProfileSnapshot=null,existingVerifiedAt=null;
const ENTITY_LOGO_ASSETS=Object.freeze({
 "8f9371fc-09a8-4f11-afad-d72a4c2d5edf":"./assets/brand/al-benaa-arabi-star.webp",
 "810cc5ae-2e02-4418-8ee8-c681668723b6":"./assets/brand/diar-asyut-logo-temp.svg"
});
const OFFICIAL_ENTITY_LOGOS=Object.freeze({
 "primedev-eg.com":"https://www.primedev-eg.com/assets/img/logo-prime.png"
});
function officialEntityLogo(website){
 try{const host=new URL(String(website||"")).hostname.toLowerCase().replace(/^www\./,"");return OFFICIAL_ENTITY_LOGOS[host]||""}catch(_){return ""}
}
const PINNED_COMPANIES=Object.freeze([
 {id:"9240ba9c-6d53-4090-a057-cb965b2e5d9e",type:"developers"},
 {id:"13a62a92-0873-4edc-854a-5ce7ebd1de96",type:"consultants"},
 {id:"0a708dcf-66ff-4626-8f81-85ce2fedf8a2",type:"developers"}
]);
const PINNED_COMPANY_IDS=new Set(PINNED_COMPANIES.map(item=>item.id));
function entityType(entity){
 const kind=String(entity.entity_type||"");
 const category=String(entity.service_category||"");
 const identity=normalizeName([entity.name_ar,entity.name_en,entity.website_url,entity.description].join(" "));
 // A sales office belonging to a named developer remains in the developer group.
 if(kind==="developer"||category==="real_estate_development"||/تطوير(?:ال)?عقاري|مطور(?:ال)?عقاري|development|developer/.test(identity))return "developers";
 if(["real_estate_marketing","real_estate_brokerage","real_estate_sales"].includes(category))return "marketing";
 const legacyTypes={marketing:"marketing",brokerage:"marketing",sales_office:"marketing"};
 return legacyTypes[kind]||"";
}
function ownerCompanyType(company){
 const category=normalizeName(company.category||"");
 const name=normalizeName(company.company_name||"");
 const description=normalizeName(company.description||"");
 const services=normalizeName((Array.isArray(company.services)?company.services:[]).join(" "));
 const serviceOnly=/مقاولات|تشطيبات|سيراميك|بورسلين|بويات|دهانات|ديكور|اثاث|موبيليا|اضاءه|نجف|ستائر|مفروشات|مطابخ|الوميتال|مكاتبهندسي|مكتب هندسي|تصميممعماري|تصميم معماري|استشارات قانونيه|ادواتصحيه|سباكه|كهرباء|نقل|صيانه|تنظيف|موادبناء|مواد بناء|مستلزماتتشطيب|صيانة|maintenance|contracting|finishing|furniture|lighting/.test(category);
 if(serviceOnly)return "";
 if(/تطوير|مطور|مشروعات|مشروععقاري|تعمير|development|developer/.test(category+" "+name))return "developers";
 if(/تسويق|وساط|سمس|مكتبعقاري|مبيعاتعقاري|marketing|brokerage/.test(category+" "+name))return "marketing";
 if(/تطوير|مطور|مشروعات|تعمير|development|developer/.test(description))return "developers";
 if(/تسويق|وساط|سمس|مبيعاتعقاري|marketing|brokerage/.test(description))return "marketing";
 // Legacy generic company profiles were filed under «شركات عقارية».
 if(/شركاتعقاري|شركهعقاري/.test(category))return "marketing";
 return "";
}
function companyTypeLabel(type){
 return ({
  developers:"شركة تطوير عقاري",
  marketing:"شركة تسويق ووساطة عقارية",
  consultants:"شركة استشارات هندسية"
 })[type]||"شركة عقارية";
}
function normalizeName(value){
 return String(value||"").normalize("NFKC").toLocaleLowerCase("ar")
  .replace(/[\u064B-\u065F\u0670\u0640]/g,"")
  .replace(/[أإآ]/g,"ا").replace(/ة/g,"ه")
  .replace(/[^\p{L}\p{N}]/gu,"");
}
function card(c,type){
 const logo=safeUrl(c.logo_url);
 const href="./company.html?id="+encodeURIComponent(c.id);
 const services=Array.isArray(c.services)?c.services.slice(0,3):[];
 const label=companyTypeLabel(type);
 return '<article class="company-directory-card company-directory-card--owner"><a href="'+href+'"><div class="company-directory-card-body"><div class="aq-entity-card-head">'+entityBrandMarkup(c.company_name,logo)+'<div class="aq-entity-card-head__content"><span class="company-source-label company-source-label--owner">ملف الشركة</span><div class="company-card-meta"><span>'+esc(label)+'</span><span>'+esc(c.city||"أسيوط")+'</span></div><h3>'+esc(c.company_name)+'</h3></div></div><p>'+esc(c.description||"")+'</p><div class="company-card-meta">'+services.map(esc).join(" · ")+'</div><span class="company-card-open">عرض ملف الشركة ←</span></div></a></article>';
}
function directoryCard(c,type){
 const href="./company.html?entity_id="+encodeURIComponent(c.id);
 const name=String(c.name_ar||c.name_en||"شركة عقارية");
 const logo=safeUrl(c.public_logo_url)||ENTITY_LOGO_ASSETS[c.id]||officialEntityLogo(c.website_url)||"";
 const label=companyTypeLabel(type);
 const description=String(c.description||"تعرّف على الشركة وخدماتها وطرق التواصل معها.");
 const contact=c.public_phone?'<span>'+esc(c.public_phone)+'</span>':"";
 const address=c.public_address?'<span>'+esc(c.public_address)+'</span>':"";
 const services=Array.isArray(c.public_services)?c.public_services.slice(0,3):[];
 const coverage=Array.isArray(c.public_coverage_areas)?c.public_coverage_areas.find(Boolean):"";
 const geography=coverage||c.public_address||"نطاق العمل غير محدد";
 const projectLink=c.id==="9240ba9c-6d53-4090-a057-cb965b2e5d9e"?'<a class="company-card-project-link" href="./project.html?id=60b00e79-b5dd-4ee1-b23c-4865c5def270">عرض مشروع كنان تاور ←</a>':"";
 return '<article class="company-directory-card company-directory-card--directory"><a href="'+href+'"><div class="company-directory-card-body"><div class="aq-entity-card-head">'+entityBrandMarkup(name,logo)+'<div class="aq-entity-card-head__content"><span class="company-source-label company-source-label--directory">ملف الشركة</span><div class="company-card-meta"><span>'+esc(label)+'</span><span>'+esc(geography)+'</span></div><h3>'+esc(name)+'</h3></div></div><p>'+esc(description)+'</p><div class="company-card-meta">'+services.map(esc).join(" · ")+(services.length?' · ':'')+contact+address+'</div><span class="company-card-open">عرض ملف الشركة ←</span></div></a>'+projectLink+'</article>';
}
function renderPinnedCompanies(selected,q){
 const section=$("priorityCompaniesSection"),grid=$("priorityCompaniesGrid");
 if(!section||!grid)return 0;
 const rows=PINNED_COMPANIES.map(item=>{
  const company=directoryEntities.find(entity=>String(entity.id)===item.id);
  return company?{company,type:item.type}:null;
 }).filter(Boolean).filter(({company,type})=>{
  if(selected&&type!==selected)return false;
  if(!q)return true;
  return normalizeName([
   company.name_ar,company.name_en,company.description,company.public_address,
   company.public_phone,company.public_email,company.website_url,
   ...(company.public_services||[])
  ].join(" ")).includes(q);
 });
 grid.innerHTML=rows.map(({company,type})=>directoryCard(company,type)).join("");
 section.hidden=rows.length===0;
 return rows.length;
}
function renderGroup(type,ownerRows,entityRows,gridElement,countElement,q){
 const owners=ownerRows.filter(c=>!q||normalizeName([c.company_name,c.description,c.city,c.category,...(c.services||[])].join(" ")).includes(q));
 const entities=entityRows.filter(c=>!q||normalizeName([c.name_ar,c.name_en,c.description,c.public_address,c.public_phone,c.public_email,c.website_url,...(c.public_services||[])].join(" ")).includes(q));
 const items=[
  ...owners.map(c=>({id:c.id,sourceType:"company_profile",name:c.company_name,html:card(c,type)})),
  ...entities.map(c=>({id:c.id,sourceType:"directory_entity",name:c.name_ar||c.name_en,html:directoryCard(c,type)}))
 ].sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"ar"));
 const ordered=window.AsyutContentPlacements?.sortMixedCached
  ?window.AsyutContentPlacements.sortMixedCached("company_directory",items,item=>item.sourceType,item=>item.id)
  :items;
 gridElement.innerHTML=ordered.length?ordered.map(x=>x.html).join(""):'<p class="company-directory-state">لا توجد شركات تطابق البحث حاليًا.</p>';
 countElement.textContent=items.length+" ملف";
 return items.length;
}
function render(){
 const q=normalizeName(($("companyDirectorySearch")?.value||"").trim());
 const selected=$("companyCategoryFilter")?.value||"";
 const ownerRows={marketing:[],developers:[]};
 companies.forEach(c=>{const type=ownerCompanyType(c);if(type)ownerRows[type].push(c)});
 const profileKeys=new Set(companies.filter(c=>ownerCompanyType(c)).map(c=>normalizeName(c.company_name)));
 const entityRows={marketing:[],developers:[]};
 const priorityTotal=renderPinnedCompanies(selected,q);
 directoryEntities.forEach(c=>{
  if(PINNED_COMPANY_IDS.has(String(c.id)))return;
  const type=entityType(c);
  if(!type||c.entity_type==="public_authority")return;
  if(profileKeys.has(normalizeName(c.name_ar))||profileKeys.has(normalizeName(c.name_en)))return;
  entityRows[type].push(c);
 });
 const marketingSection=$("marketingCompaniesSection"),developmentSection=$("developmentCompaniesSection");
 if(marketingSection)marketingSection.hidden=Boolean(selected&&selected!=="marketing");
 if(developmentSection)developmentSection.hidden=Boolean(selected&&selected!=="developers");
 const marketingTotal=renderGroup("marketing",ownerRows.marketing,entityRows.marketing,marketingGrid,marketingCount,q);
 const developmentTotal=renderGroup("developers",ownerRows.developers,entityRows.developers,developmentGrid,developmentCount,q);
 count.textContent=(priorityTotal+marketingTotal+developmentTotal)+" ملفًا متاحًا";
}
async function load(){
 const results=await Promise.allSettled([
  api("company_profiles_public?select=id,company_name,category,description,services,city,logo_url&order=company_name.asc"),
  api("directory_entities?select=id,name_ar,name_en,entity_type,service_category,description,website_url,public_phone,public_email,public_address,public_whatsapp,public_logo_url,public_services,public_gallery_urls,public_business_hours,public_coverage_areas,primary_area_id&public_visible=eq.true&verification_status=eq.published&order=name_ar.asc").catch(()=>api("directory_entities?select=id,name_ar,name_en,entity_type,description,website_url,public_phone,public_email,public_address,primary_area_id&public_visible=eq.true&verification_status=eq.published&order=name_ar.asc"))
 ]);
 companies=results[0].status==="fulfilled"?(results[0].value||[]):[];
 directoryEntities=results[1].status==="fulfilled"?(results[1].value||[]):[];
 if(results[0].status==="rejected")console.warn("Approved company profiles unavailable:",results[0].reason);
 if(results[1].status==="rejected")console.warn("Published directory entities unavailable:",results[1].reason);
 if(results.every(x=>x.status==="rejected")){
  grid.innerHTML='<p class="company-directory-state">تعذر تحميل دليل الشركات الآن. حاول تحديث الصفحة لاحقًا.</p>';
  count.textContent="تعذر التحميل";
  return;
 }
 try {
  await window.AsyutContentPlacements?.load("company_directory");
 } catch(placementError) {
  console.warn("Company directory admin order unavailable; retaining alphabetical order:",placementError);
 }
 render();
}
async function loadFeaturedCompanyAds(){
 const section=$("companySponsoredAds"),adsGrid=$("companySponsoredAdsGrid");
 if(!section||!adsGrid)return;
 try{
  const rows=await api("public_active_supplier_ads?select=id,business_name,category,title,description,image_url,target_url,contact_phone,created_at,placement_keys,placement_order&order=created_at.desc&limit=100");
  const targeted=(Array.isArray(rows)?rows:[]).filter(ad=>
   Array.isArray(ad.placement_keys)&&ad.placement_keys.includes("company_directory")
  );
  const ordered=window.AsyutSponsoredAd?.sortForPlacement
   ?window.AsyutSponsoredAd.sortForPlacement(targeted,"company_directory")
   :targeted.slice().sort((a,b)=>{
    const ao=Number.isFinite(Number(a.placement_order?.company_directory))?Number(a.placement_order.company_directory):Number.POSITIVE_INFINITY;
    const bo=Number.isFinite(Number(b.placement_order?.company_directory))?Number(b.placement_order.company_directory):Number.POSITIVE_INFINITY;
    return ao-bo||new Date(b.created_at||0)-new Date(a.created_at||0);
   });
  const cards=ordered.map(ad=>window.AsyutSponsoredAd?.render(ad,{className:"company-directory-sponsored-card"})||"").filter(Boolean);
  adsGrid.innerHTML=cards.join("");
  section.hidden=cards.length===0;
 }catch(error){
  section.hidden=true;
  console.warn("Company directory sponsored ads unavailable:",error);
 }
}
$("companyDirectorySearch")?.addEventListener("input",render);$("companyCategoryFilter")?.addEventListener("change",render);
load();loadFeaturedCompanyAds();
});