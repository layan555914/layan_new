document.addEventListener("DOMContentLoaded",async()=>{
 "use strict";
 const cfg=window.LAYAN_CONFIG||{};
 const base=String(cfg.SUPABASE_URL||"").replace(/\/$/,"");
 const key=cfg.SUPABASE_PUBLISHABLE_KEY||"";
 const root=document.getElementById("companyProfileRoot");
 const params=new URLSearchParams(location.search);
 const profileId=params.get("id");
 const entityId=params.get("entity_id")||(/^\/golden-ratio\/?$/.test(location.pathname)?"13a62a92-0873-4edc-854a-5ce7ebd1de96":null);
 const ENTITY_LOGO_ASSETS=Object.freeze({
 "810cc5ae-2e02-4418-8ee8-c681668723b6":"./assets/brand/diar-asyut-logo-temp.svg",
  "8f9371fc-09a8-4f11-afad-d72a4c2d5edf":"./assets/brand/al-benaa-arabi-star.webp",
  "13a62a92-0873-4edc-854a-5ce7ebd1de96":"./assets/brand/golden-ratio-logo.svg?v=1"
 });
 // Official public brand assets are keyed by an exact company website hostname.
 // Prime publishes 15898 as its shared hotline; it is not a direct Assiut branch number.
 const OFFICIAL_BRAND_PROFILES=Object.freeze({
  "primedev-eg.com":Object.freeze({
   logoUrl:"https://www.primedev-eg.com/assets/img/logo-prime.png",
   hotline:"+20 15898",
   hotlineHref:"tel:+2015898",
   hotlineLabel:"الخط الساخن الرسمي للشركة"
  })
 });
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const safeUrl=v=>{try{const u=new URL(String(v||""));return["https:","http:"].includes(u.protocol)?u.href:"";}catch(_){return"";}};
 const digits=v=>String(v||"").replace(/[^0-9]/g,"");
 function officialBrandProfile(website){
  try{
   const hostname=new URL(website).hostname.toLowerCase().replace(/^www\./,"");
   return OFFICIAL_BRAND_PROFILES[hostname]||null;
  }catch(_){return null;}
 }
 function replaceLogoWithFallback(image,companyName){
  if(!image||!image.isConnected||image.dataset.fallbackApplied==="true")return;
  image.dataset.fallbackApplied="true";
  const fallback=document.createElement("span");
  fallback.className="company-logo-fallback";
  const initial=document.createElement("strong");
  initial.textContent=String(companyName||"جهة").trim().slice(0,1)||"؟";
  const note=document.createElement("small");
  note.textContent="تعذر تحميل الشعار الرسمي";
  fallback.append(initial,note);
  image.replaceWith(fallback);
 }
 // Capture image failures at the profile root. This listener is installed
 // before profile data is fetched, so a fast CDN failure cannot beat it.
 root?.addEventListener("error",event=>{
  const image=event.target;
  if(image?.tagName!=="IMG"||!image.closest?.(".company-profile-logo"))return;
  const companyName=image.dataset.companyName||String(image.alt||"").replace(/^شعار\\s*/,"");
  replaceLogoWithFallback(image,companyName);
 },true);
 function attachLogoFallback(container,companyName){
  const image=container.querySelector(".company-profile-logo img");
  if(!image)return;
  image.dataset.companyName=String(companyName||"جهة");
  const replace=()=>replaceLogoWithFallback(image,companyName);
  image.addEventListener("error",replace,{once:true});
  if(image.complete&&image.naturalWidth===0)replace();
  else if(typeof image.decode==="function")image.decode().catch(replace);
 }
 async function api(path){
  if(!base||!key)throw Error("إعدادات الاتصال غير متاحة.");
  const response=await fetch(base+"/rest/v1/"+path,{headers:{apikey:key,Authorization:"Bearer "+key}});
  const raw=await response.text();let data=null;
  try{data=raw?JSON.parse(raw):null;}catch(_){}
  if(!response.ok){const error=new Error(data?.message||"تعذر تحميل بيانات الملف.");error.code=data?.code||"";throw error;}
  return data;
 }
 function setMeta(name,content){
  if(!content)return;
  const el=document.querySelector('meta[name="'+name+'"]');
  if(el)el.setAttribute("content",String(content).slice(0,300));
 }
 function setProperty(property,content){
  if(!content)return;
  const el=document.querySelector('meta[property="'+property+'"]');
  if(el)el.setAttribute("content",String(content).slice(0,300));
 }
 function setSchema(schema){
  let script=document.getElementById("companyStructuredData");
  if(!script){script=document.createElement("script");script.id="companyStructuredData";script.type="application/ld+json";document.head.appendChild(script);}
  script.textContent=JSON.stringify(schema);
 }
 function renderError(message){
  root.innerHTML='<p class="company-directory-state">'+esc(message)+'</p>';
 }
 function categoryLabel(type,serviceCategory){
  const labels={
   contracting_construction:"مقاولات وإنشاءات",real_estate_marketing:"تسويق عقاري",
   real_estate_brokerage:"وساطة ومكتب عقاري",building_materials:"مواد بناء وتشطيب",
   finishing_decoration:"تشطيب وديكور",furniture_furnishings:"أثاث وفرش وتجهيز وحدات",
   engineering_design:"مكاتب هندسية وتصميم معماري",maintenance_property_management:"صيانة وإدارة عقارات",
   real_estate_consultancy:"استشارات عقارية",real_estate_development:"تطوير ومشروعات عقارية",
   real_estate_sales:"مبيعات عقارية",other_real_estate_services:"خدمات عقارية مساندة"
  };
  if(serviceCategory&&labels[serviceCategory])return labels[serviceCategory];
  return ({developer:"مطور عقاري",marketing:"تسويق عقاري",brokerage:"وساطة ومكتب عقاري",
   contractor:"مقاولات وإنشاءات",public_authority:"جهة عامة",sales_office:"مكتب مبيعات",
   consultant:"استشارات عقارية",other:"جهة عقارية"})[type]||"جهة عقارية";
 }
 function sourceLinks(sources){
  if(!sources.length)return '<p class="company-source-empty">لا تتوفر مراجع عامة مرتبطة بهذا السجل حاليًا.</p>';
  return '<ul class="company-source-list">'+sources.map(source=>{
   const url=safeUrl(source.source_url);
   if(!url)return "";
   const date=source.accessed_at?new Date(source.accessed_at).toLocaleDateString("ar-EG"):"";
   return '<li><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(source.title||source.publisher||"مصدر")+' ↗</a><small>'+esc(source.publisher||"مصدر منشور")+(date?" · تاريخ الاطلاع: "+esc(date):"")+'</small></li>';
  }).join("")+'</ul>';
 }
 async function publicProjectsMarkup(directoryEntityId){
  try{
   const relations=await api("directory_project_entities?select=project_id,relation_type&entity_id=eq."+encodeURIComponent(directoryEntityId));
   const rows=Array.isArray(relations)?relations:[];
   const projectIds=[...new Set(rows.map(row=>row.project_id).filter(Boolean))];
   if(!projectIds.length){
    return '<section class="company-profile-section company-linked-projects"><h2>مشروعات مرتبطة بالشركة</h2><p>لا توجد مشروعات مرتبطة بالشركة حاليًا.</p></section>';
   }
   const projectFilter="("+projectIds.join(",")+")";
   const projects=await api("directory_projects?select=id,name_ar,project_type,project_status&public_visible=eq.true&verification_status=eq.published&id=in."+encodeURIComponent(projectFilter)+"&order=name_ar.asc");
   const roleLabels={
    developer:"المطور العقاري",land_owner:"مالك الأرض",marketing_agent:"وكيل تسويق",
    sales_agent:"وكيل مبيعات",contractor:"مقاول",consultant:"استشاري",
    operator:"جهة تشغيل",public_authority:"جهة عامة",other:"جهة مرتبطة"
   };
   const visible=(Array.isArray(projects)?projects:[]);
   const byProject=new Map(rows.map(row=>[String(row.project_id),row.relation_type]));
   return '<section class="company-profile-section company-linked-projects"><h2>مشروعات مرتبطة بالشركة</h2>'+
    (visible.length
     ?'<div class="company-linked-project-list">'+visible.map(project=>{const relationLabel=roleLabels[byProject.get(String(project.id))]||"";return '<article class="company-linked-project"><div><strong>'+esc(project.name_ar||"مشروع عقاري")+"</strong>"+(relationLabel?'<small>'+esc(relationLabel)+'</small>':"")+'</div><a href="./project.html?id='+encodeURIComponent(project.id)+'">فتح ملف المشروع ←</a></article>';}).join("")+'</div>'
     :'<p>لا توجد مشروعات مرتبطة بهذا الملف حتى الآن.</p>')+
    '</section>';
  }catch(error){
   console.warn("Published company projects unavailable:",error);
   return "";
  }
 }
 async function publicServiceOffersMarkup(directoryEntityId,providerPhone){
  try{
   let links=[];
   try{
    links=await api("marketplace_listing_provider_links?select=listing_id&directory_entity_id=eq."+encodeURIComponent(directoryEntityId));
   }catch(error){
    const message=String(error?.message||"");
    const missingProviderLinksTable=error?.code==="PGRST205"||error?.code==="42P01"||(/marketplace_listing_provider_links/.test(message)&&/schema cache|does not exist|not find/i.test(message));
    if(!missingProviderLinksTable)throw error;
    console.warn("Provider offer link table is not available; using exact public phone matching.");
   }
   const ids=(Array.isArray(links)?links:[]).map(row=>row.listing_id).filter(Boolean);
   const listingFields="id,title,description,category,city,area,price,price_period,created_at,contact_phone";
   let offers=[];
   if(ids.length){
    offers=await api("marketplace_listings?select="+listingFields+"&status=eq.approved&id=in.("+ids.join(",")+")&order=created_at.desc&limit=30");
   }else{
    const normalizeProviderPhone=value=>{
     let normalized=digits(value);
     if(normalized.startsWith("0020"))normalized="0"+normalized.slice(4);
     else if(normalized.startsWith("20"))normalized="0"+normalized.slice(2);
     return normalized;
    };
    const expectedPhone=normalizeProviderPhone(providerPhone);
    const phoneSuffix=expectedPhone.startsWith("0")?expectedPhone.slice(1):expectedPhone;
    if(phoneSuffix.length>=8){
     const phonePattern=phoneSuffix.split("").join("*");
     const candidates=await api("marketplace_listings?select="+listingFields+"&status=eq.approved&contact_phone=ilike.*"+encodeURIComponent(phonePattern)+"*&order=created_at.desc&limit=30");
     offers=(Array.isArray(candidates)?candidates:[]).filter(item=>normalizeProviderPhone(item.contact_phone)===expectedPhone);
    }
   }
   offers=Array.isArray(offers)?offers:[];
   const cards=offers.map(item=>{
    const price=item.price!==null&&item.price!==undefined?Number(item.price).toLocaleString("ar-EG")+" ج.م"+(item.price_period?" "+esc(item.price_period):""):"السعر عند التواصل";
    const place=[item.city,item.area].filter(Boolean).join("، ")||"أسيوط";
    return '<article class="company-service-offer-card"><div><small>'+esc(item.category||"خدمة")+'</small><h3>'+esc(item.title||"عرض خدمة")+'</h3><p>'+esc(String(item.description||"").slice(0,180))+'</p><span>'+esc(place)+'</span><strong>'+esc(price)+'</strong></div><a href="./marketplace.html#marketplace-listing-'+encodeURIComponent(item.id)+'">تفاصيل العرض ←</a></article>';
   }).join("");
   return '<section class="company-profile-section company-service-offers"><h2>عروض وإعلانات مقدم الخدمة</h2>'+(offers.length?'<div class="company-service-offers-grid">'+cards+'</div>':'<p>لا توجد عروض مرتبطة بهذا الملف حاليًا.</p>')+'</section>';
  }catch(error){
   console.warn("Published service provider offers unavailable:",error);
   return '<section class="company-profile-section company-service-offers"><h2>عروض وإعلانات مقدم الخدمة</h2><p>تعذر تحميل العروض حاليًا. يمكنك تصفح <a href="./marketplace.html">سوق الخدمات</a>.</p></section>';
  }
 }
 async function loadDirectoryEntity(){
  if(!/^[0-9a-f-]{36}$/i.test(entityId||"")){renderError("رابط ملف الجهة غير صحيح.");return;}
  const extended="directory_entities?select=id,name_ar,name_en,entity_type,service_category,description,website_url,public_phone,public_email,public_address,public_whatsapp,public_logo_url,public_services,public_gallery_urls,public_business_hours,public_coverage_areas,primary_area_id,latitude,longitude,location_public,location_precision,location_source_id,location_verified_at,verification_status,representative_verified_at,public_visible&id=eq."+encodeURIComponent(entityId)+"&public_visible=eq.true&verification_status=eq.published";
  const core="directory_entities?select=id,name_ar,name_en,entity_type,service_category,description,website_url,public_phone,public_email,public_address,public_whatsapp,primary_area_id,latitude,longitude,location_public,location_precision,location_source_id,location_verified_at,verification_status,representative_verified_at,public_visible&id=eq."+encodeURIComponent(entityId)+"&public_visible=eq.true&verification_status=eq.published";
  const basic="directory_entities?select=id,name_ar,name_en,entity_type,description,website_url,public_phone,public_email,public_address,primary_area_id,latitude,longitude,location_public,location_precision,location_source_id,location_verified_at,verification_status,representative_verified_at,public_visible&id=eq."+encodeURIComponent(entityId)+"&public_visible=eq.true&verification_status=eq.published";
  let rows;
  try{rows=await api(extended)}catch(_){try{rows=await api(core)}catch(__){rows=await api(basic)}}
  const entity=Array.isArray(rows)?rows[0]:null;
  if(!entity){renderError("هذا السجل غير متاح للعامة أو لم يعد منشورًا في الدليل.");return;}
  const serviceCategoryCode=String(entity.service_category||"");
  const isRealEstateCompany=["real_estate_development","real_estate_sales","real_estate_marketing","real_estate_brokerage"].includes(serviceCategoryCode)
   || ["developer","sales_office","marketing","brokerage"].includes(String(entity.entity_type||""));
  const isServiceProvider=!isRealEstateCompany&&(
   Boolean(serviceCategoryCode)||["contractor","consultant"].includes(String(entity.entity_type||""))
  );
  const profileSubject=isServiceProvider?"مقدم الخدمة":isRealEstateCompany?"الشركة":"الجهة";
  const profileRepresentative=isServiceProvider?"ممثل مقدم الخدمة":isRealEstateCompany?"ممثل الشركة":"ممثل الجهة";
  const profileRepresentativePrompt=isServiceProvider?"هل تمثل مقدم الخدمة؟":isRealEstateCompany?"هل تمثل الشركة؟":"هل تمثل هذه الجهة؟";
  const managedSubject=isRealEstateCompany?"الشركة":"الجهة";
  const name=entity.name_ar||entity.name_en||"جهة عقارية";
  const type=categoryLabel(entity.entity_type,entity.service_category);
  const website=safeUrl(entity.website_url);
  // A promotional social post is separate from the entity's official website.
  let promoUrl="";
  try{
   const promoRows=await api("supplier_ads?select=id,title,promo_url,ends_at&business_name=eq."+encodeURIComponent(name)+"&status=eq.active&order=created_at.desc&limit=10");
   const now=Date.now();
   const promo=(Array.isArray(promoRows)?promoRows:[]).find(row=>{
    const url=safeUrl(row.promo_url);
    if(!url||(row.ends_at&&(!Number.isFinite(Date.parse(row.ends_at))||Date.parse(row.ends_at)<=now)))return false;
    try{return /(^|\.)facebook\.com$/i.test(new URL(url).hostname);}catch(_){return false;}
   });
   promoUrl=safeUrl(promo?.promo_url);
  }catch(error){console.warn("Public promotional link unavailable:",error);}
  const officialBrand=officialBrandProfile(website);
  const logo=safeUrl(entity.public_logo_url)||ENTITY_LOGO_ASSETS[entity.id]||safeUrl(officialBrand?.logoUrl)||"";
  const publishedPhone=String(entity.public_phone||"").trim();
  const phone=digits(publishedPhone||officialBrand?.hotline);
  const phoneHref=publishedPhone?("tel:"+phone):(officialBrand?.hotlineHref||"");
  const phoneActionLabel=publishedPhone?"اتصال بالجهة":(officialBrand?.hotlineLabel?"اتصل بالخط الساخن الرسمي":"اتصال بالجهة");
  const phoneDetailLabel=publishedPhone?"رقم الاتصال":(officialBrand?.hotlineLabel||"رقم الاتصال");
  const whatsapp=digits(entity.public_whatsapp);
  const services=Array.isArray(entity.public_services)?entity.public_services:[];
  const gallery=Array.isArray(entity.public_gallery_urls)?entity.public_gallery_urls.filter(safeUrl):[];
  const coverage=Array.isArray(entity.public_coverage_areas)?entity.public_coverage_areas:[];
  const address=String(entity.public_address||"").trim();
  const latitude=Number(entity.latitude),longitude=Number(entity.longitude);
  const hasVerifiedMapPoint=entity.location_public===true&&Boolean(entity.location_source_id)&&Boolean(entity.location_verified_at)&&entity.latitude!==null&&entity.latitude!==undefined&&entity.longitude!==null&&entity.longitude!==undefined&&Number.isFinite(latitude)&&Number.isFinite(longitude)&&latitude>=-90&&latitude<=90&&longitude>=-180&&longitude<=180;
  const mapQuery=hasVerifiedMapPoint?String(latitude+","+longitude):"";
  const mapUrl=mapQuery?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(mapQuery):"";
  const mapEmbedUrl=mapQuery?"https://maps.google.com/maps?q="+encodeURIComponent(mapQuery)+"&output=embed":"";
  const mapNote="استكشف موقع النشاط على الخريطة.";
  const mapSubject=isServiceProvider?"مقدم الخدمة":isRealEstateCompany?"الشركة":"الجهة";
  const mapMarkup=mapQuery
   ? '<section class="company-map-panel" aria-labelledby="companyProviderMapTitle"><div><span class="eyebrow">الموقع الجغرافي</span><h2 id="companyProviderMapTitle">موقع '+mapSubject+' على الخريطة</h2><p>'+esc(mapNote)+'</p></div><div class="company-map-frame"><iframe title="خريطة موقع '+mapSubject+'" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="'+esc(mapEmbedUrl)+'"></iframe></div><a href="'+esc(mapUrl)+'" target="_blank" rel="noopener noreferrer">فتح الموقع على خرائط Google ↗</a></section>'
   : "";
  let sources=[];
  try{
   const links=await api("directory_entity_sources?select=source_id&entity_id=eq."+encodeURIComponent(entity.id));
   const ids=[...new Set((Array.isArray(links)?links:[]).map(x=>x.source_id).filter(Boolean))];
   if(ids.length){
    const filter="("+ids.join(",")+")";
    const rows=await api("directory_sources?select=id,title,publisher,source_url,confidence_level,accessed_at&is_public=eq.true&id=in."+encodeURIComponent(filter)+"&order=accessed_at.desc");
    sources=Array.isArray(rows)?rows:[];
   }
  }catch(error){console.warn("Public source references unavailable:",error);}
  const projectSectionMarkup=await publicProjectsMarkup(entity.id);
  const serviceOffersMarkup=isServiceProvider?await publicServiceOffersMarkup(entity.id,entity.public_phone):"";
  document.title=name+" | ملف "+profileSubject+" – أسيوط عقار";
  const canonical=new URL("./company.html",location.href);
  canonical.searchParams.set("entity_id",entity.id);
  const canonicalEl=document.querySelector('link[rel="canonical"]');
  if(canonicalEl)canonicalEl.href=canonical.href;
  const description=entity.description||"تعرّف على الشركة وخدماتها وطرق التواصل معها.";
  setMeta("description",description);
  setProperty("og:title",name+" | أسيوط عقار");
  setProperty("og:description",description);
  const contact=[];
  if(phone)contact.push('<a class="company-contact-primary" href="'+esc(phoneHref)+'">'+phoneActionLabel+'</a>');
  if(whatsapp){const wa=whatsapp.startsWith("0")?"2"+whatsapp.slice(1):whatsapp;contact.push('<a class="company-contact-secondary" href="https://wa.me/'+esc(wa)+'" target="_blank" rel="noopener noreferrer">واتساب</a>');}
  if(entity.public_email)contact.push('<a class="company-contact-secondary" href="mailto:'+esc(entity.public_email)+'">البريد الإلكتروني</a>');
  if(website){const isFacebook=/^(?:www\.)?facebook\.com$/i.test(new URL(website).hostname);const websiteLabel=isFacebook?"صفحة الجهة على فيسبوك ↗":"الموقع الإلكتروني ↗";contact.push('<a class="company-contact-secondary" href="'+esc(website)+'" target="_blank" rel="noopener noreferrer">'+websiteLabel+'</a>');}
  if(promoUrl)contact.push('<a class="company-contact-secondary company-promo-link" href="'+esc(promoUrl)+'" target="_blank" rel="noopener noreferrer">شاهد إعلان النشاط على فيسبوك ↗</a>');
  if(mapUrl)contact.push('<a class="company-contact-secondary" href="'+esc(mapUrl)+'" target="_blank" rel="noopener noreferrer">بحث العنوان على الخريطة ↗</a>');
  const serviceHighlightsMarkup=services.length
   ?'<div class="company-profile-highlights" aria-label="أبرز الخدمات">'+services.slice(0,4).map(item=>'<span>'+esc(item)+'</span>').join('')+'</div>'
   :"";
  const contactDetails=[];
  if(address)contactDetails.push('<div class="company-detail-item"><strong>'+(isServiceProvider?"عنوان مقدم الخدمة":"العنوان / الفرع الرئيسي")+'</strong><span>'+esc(address)+'</span></div>');
  if(phone)contactDetails.push('<div class="company-detail-item"><strong>'+esc(phoneDetailLabel)+'</strong><a href="'+esc(phoneHref)+'">'+esc(publishedPhone||officialBrand?.hotline||phone)+'</a></div>');
  if(whatsapp){const waNumber=whatsapp.startsWith("0")?"2"+whatsapp.slice(1):whatsapp;contactDetails.push('<div class="company-detail-item"><strong>واتساب</strong><a href="https://wa.me/'+esc(waNumber)+'" target="_blank" rel="noopener noreferrer">مراسلة الشركة أو مقدم الخدمة</a></div>');}
  if(entity.public_email)contactDetails.push('<div class="company-detail-item"><strong>البريد الإلكتروني</strong><a href="mailto:'+esc(entity.public_email)+'">'+esc(entity.public_email)+'</a></div>');
  if(entity.public_business_hours)contactDetails.push('<div class="company-detail-item"><strong>مواعيد العمل</strong><span>'+esc(entity.public_business_hours)+'</span></div>');
  const contactDetailsTitle=isServiceProvider?"بيانات التواصل ومقر مقدم الخدمة":isRealEstateCompany?"بيانات التواصل ومقر الشركة":"بيانات التواصل ومقر الجهة";
  const contactDetailsMarkup=contactDetails.length
   ?'<section class="company-profile-section company-contact-details"><h2>'+contactDetailsTitle+'</h2><div class="company-detail-grid">'+contactDetails.join("")+'</div></section>'
   :'<section class="company-profile-section company-contact-details"><h2>'+contactDetailsTitle+'</h2><p class="company-detail-empty">لم تُنشر بيانات التواصل أو العنوان حتى الآن.</p></section>';
  const coverageMarkup=coverage.length
   ?'<section class="company-profile-section company-coverage-section"><h2>نطاق تقديم الخدمات</h2><div class="company-coverage-list">'+coverage.map(area=>'<span>'+esc(area)+'</span>').join('')+'</div></section>'
   :"";
  const adminContactUrl="https://wa.me/201007044265?text="+encodeURIComponent("مرحبًا إدارة أسيوط عقار، أرغب في التواصل بخصوص ملف "+name+" ("+location.href+")");
  const claimPanelMarkup='<section class="company-claim-panel company-claim-panel--prominent"><a class="btn btn-gold" href="'+esc(adminContactUrl)+'" target="_blank" rel="noopener noreferrer">تواصل مع إدارة أسيوط عقار</a></section>';
  root.innerHTML=
   '<section class="company-profile-hero company-directory-entity-hero"><div class="company-profile-logo company-directory-entity-monogram">'+(logo?'<img src="'+esc(logo)+'" alt="شعار '+esc(name)+'" loading="eager">':'<span class="company-logo-fallback"><strong>'+esc(name.trim().slice(0,1))+'</strong><small>شعار الشركة</small></span>')+'</div><div><span class="eyebrow">ملف تعريفي منشور في دليل أسيوط عقار</span>'+'<h1>'+esc(name)+'</h1><p>'+esc(description)+'</p><div class="company-card-meta"><span>'+esc(type)+'</span><span>محافظة أسيوط</span></div>'+serviceHighlightsMarkup+'<div class="company-contact-actions">'+contact.join("")+'</div></div></section>'+
   claimPanelMarkup+
   projectSectionMarkup+
   serviceOffersMarkup+
   (services.length?'<section class="company-profile-section"><h2>الخدمات والتخصصات</h2><ul class="company-service-list">'+services.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></section>':'')+
   contactDetailsMarkup+
   coverageMarkup+
   mapMarkup+
   (gallery.length?'<section class="company-profile-section"><h2>معرض أعمال الشركة ومقدم الخدمة</h2><div class="company-gallery">'+gallery.map((u,i)=>'<img src="'+esc(u)+'" alt="صورة من أعمال '+esc(name)+' رقم '+(i+1)+'" loading="lazy">').join('')+'</div></section>':'')+



  attachLogoFallback(root,name);
  if(window.AsyutDirectoryMedia){
   window.AsyutDirectoryMedia.renderGallery({entityId:entity.id,root}).catch(error=>console.warn("Public company media gallery unavailable:",error));
  }
  setSchema({
   "@context":"https://schema.org",
   "@type":"Organization",
   "name":name,
   "description":description,
   "url":canonical.href,
   ...(phone?{telephone:publishedPhone||officialBrand?.hotline}:{}),
   ...(entity.public_email?{email:entity.public_email}:{}),
   ...(website?{sameAs:[website]}:{}),
   ...(address?{address:{"@type":"PostalAddress","streetAddress":address,"addressRegion":"أسيوط","addressCountry":"EG"}}:{})
  });
 }

 async function loadApprovedCompany(){
  if(!/^[0-9a-f-]{36}$/i.test(profileId||"")){renderError("رابط ملف الشركة غير صحيح.");return;}
  const query="company_profiles_public?select=id,company_name,category,description,services,city,logo_url,address,phone,whatsapp,website,gallery_urls,projects,representative_verified_at&id=eq."+encodeURIComponent(profileId);
  const rows=await api(query);
  const c=Array.isArray(rows)?rows[0]:null;
  if(!c){renderError("ملف الشركة غير متاح أو لم يحصل على اعتماد الإدارة بعد.");return;}
  const logo=safeUrl(c.logo_url);
  const phone=digits(c.phone);
  const wa=digits(c.whatsapp||c.phone);
  document.title=String(c.company_name||"ملف الشركة")+" | أسيوط عقار";
  const profileUrl=new URL("./company.html",location.href);
  profileUrl.searchParams.set("id",c.id);
  const canonical=document.querySelector('link[rel="canonical"]');
  if(canonical)canonical.href=profileUrl.href;
  const description=String(c.description||"ملف شركة معتمد على منصة أسيوط عقار.");
  setMeta("description",description);
  setProperty("og:title",String(c.company_name||"ملف الشركة")+" | أسيوط عقار");
  setProperty("og:description",description);
  const gallery=(c.gallery_urls||[]).filter(safeUrl);
  const projects=Array.isArray(c.projects)?c.projects:[];
  const services=Array.isArray(c.services)?c.services:[];
  const actions=[];
  if(phone)actions.push('<a class="company-contact-primary" href="tel:'+esc(phone)+'">اتصال بالشركة</a>');
  if(wa)actions.push('<a class="company-contact-secondary" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+esc(wa)+'">واتساب</a>');
  if(safeUrl(c.website))actions.push('<a class="company-contact-secondary" target="_blank" rel="noopener noreferrer" href="'+esc(safeUrl(c.website))+'">الموقع الإلكتروني ↗</a>');
  const approvedContactDetails=[];
  if(c.address)approvedContactDetails.push('<div class="company-detail-item"><strong>العنوان / الفرع الرئيسي</strong><span>'+esc(c.address)+'</span></div>');
  if(phone)approvedContactDetails.push('<div class="company-detail-item"><strong>رقم الاتصال</strong><a href="tel:'+esc(phone)+'">'+esc(c.phone)+'</a></div>');
  if(wa)approvedContactDetails.push('<div class="company-detail-item"><strong>واتساب</strong><a href="https://wa.me/'+esc(wa)+'" target="_blank" rel="noopener noreferrer">مراسلة الشركة</a></div>');
  if(safeUrl(c.website))approvedContactDetails.push('<div class="company-detail-item"><strong>الموقع الإلكتروني</strong><a href="'+esc(safeUrl(c.website))+'" target="_blank" rel="noopener noreferrer">زيارة الموقع ↗</a></div>');
  const adminContactUrl="https://wa.me/201007044265?text="+encodeURIComponent("مرحبًا إدارة أسيوط عقار، أرغب في التواصل بخصوص ملف "+c.company_name+" ("+profileUrl.href+")");
  root.innerHTML=
   '<section class="company-profile-hero"><div class="company-profile-logo">'+(logo?'<img src="'+esc(logo)+'" alt="شعار '+esc(c.company_name)+'" loading="eager">':'<span class="company-logo-fallback"><strong>'+esc(String(c.company_name||"ش").slice(0,1))+'</strong><small>شعار الشركة</small></span>')+'</div><div><span class="eyebrow">ملف تعريفي منشور في دليل أسيوط عقار</span>'+'<h1>'+esc(c.company_name)+'</h1><p>'+esc(description)+'</p><div class="company-card-meta"><span>'+esc(c.category)+'</span><span>'+esc(c.city||"أسيوط")+'</span></div><div class="company-contact-actions">'+actions.join("")+'</div></div></section>'+
   '<section class="company-claim-panel company-claim-panel--prominent"><a class="btn btn-gold" href="'+esc(adminContactUrl)+'" target="_blank" rel="noopener noreferrer">تواصل مع إدارة أسيوط عقار</a></section>'+
   (services.length?'<section class="company-profile-section"><h2>الخدمات والتخصصات</h2><ul class="company-service-list">'+services.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></section>':"")+
   (approvedContactDetails.length?'<section class="company-profile-section company-contact-details"><h2>بيانات التواصل ومقر الشركة</h2><div class="company-detail-grid">'+approvedContactDetails.join("")+'</div></section>':"")+
   (projects.length?'<section class="company-profile-section"><h2>المشروعات والأعمال السابقة</h2><div class="company-project-list">'+projects.map(p=>'<article class="company-project"><h3>'+esc(p.title||"عمل سابق")+'</h3><p>'+esc(p.description||"")+'</p></article>').join('')+'</div></section>':"")+
   (gallery.length?'<section class="company-profile-section"><h2>معرض الأعمال</h2><div class="company-gallery">'+gallery.map((u,i)=>'<img src="'+esc(u)+'" alt="صورة من أعمال '+esc(c.company_name)+' رقم '+(i+1)+'" loading="lazy">').join('')+'</div></section>':"");
  attachLogoFallback(root,c.company_name);
   // Company profile editing is admin-only; public profile remains read-only.
  setSchema({
   "@context":"https://schema.org","@type":"Organization","name":c.company_name,"description":description,
   "url":profileUrl.href,...(phone?{telephone:c.phone}:{}),
   ...(logo?{image:logo}:{}),...(c.address?{address:{"@type":"PostalAddress","streetAddress":c.address,"addressLocality":c.city||"أسيوط","addressCountry":"EG"}}:{})
  });
 }
 try{
  if(profileId&&entityId){renderError("رابط الملف غير صحيح؛ اختر ملف الشركة أو سجل الدليل فقط.");return;}
  if(entityId)await loadDirectoryEntity();
  else if(profileId)await loadApprovedCompany();
  else renderError("لم يتم تحديد ملف الشركة المطلوب.");
 }catch(error){
  console.warn("Company profile load failed:",error);
  renderError("حدث خطأ أثناء تحميل الملف. حاول مرة أخرى لاحقًا.");
 }
});