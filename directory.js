(()=>{"use strict";
const $=s=>document.querySelector(s);
const state={data:null,view:"entities",query:"",area:"",type:""};
const labels={
 developer:"مطور عقاري",marketing:"تسويق عقاري",brokerage:"وساطة ومكتب عقاري",
 contractor:"مقاولات",public_authority:"جهة عامة",sales_office:"مكتب مبيعات",
 consultant:"استشارات هندسية",other:"جهة أخرى",residential:"سكني",commercial:"تجاري",
 administrative:"إداري",medical:"طبي",educational:"تعليمي",mixed_use:"متعدد الاستخدامات",
 land:"أراضٍ",service:"خدمي",governorate:"محافظة",center:"مركز",city:"مدينة",
 new_city:"مدينة جديدة",district:"حي",neighborhood:"منطقة/حي",zone:"نطاق",
 industrial_zone:"منطقة صناعية",announced:"معلن عنه",planned:"مخطط / معتمد تخطيطيًا",
 under_construction:"تحت التنفيذ وفق المصدر",partially_delivered:"تسليم مرحلي",
 completed:"مكتمل",operating:"يعمل",stalled:"متوقف",unknown:"الحالة غير محددة"
};
const setStatus=m=>{const el=$("#directoryStatus");if(el)el.textContent=m;};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl=v=>{try{const u=new URL(v);return["https:","http:"].includes(u.protocol)?u.href:"";}catch(_){return"";}};
const PRIORITY_DIRECTORY_ENTITY_IDS=Object.freeze([
 "9240ba9c-6d53-4090-a057-cb965b2e5d9e",
 "13a62a92-0873-4edc-854a-5ce7ebd1de96",
 "0a708dcf-66ff-4626-8f81-85ce2fedf8a2"
]);
function isDirectoryReferenceEntity(entity){
 const kind=String(entity?.entity_type||"");
 const category=String(entity?.service_category||"");
 return PRIORITY_DIRECTORY_ENTITY_IDS.includes(String(entity?.id||""))||
  kind==="public_authority"||kind==="developer"||category==="real_estate_development";
}
function prioritizeDirectoryEntities(rows){
 const list=Array.isArray(rows)?rows:[];
 const byId=new Map(list.map(row=>[String(row.id),row]));
 const first=PRIORITY_DIRECTORY_ENTITY_IDS.map(id=>byId.get(id)).filter(Boolean);
 const pinned=new Set(first.map(row=>String(row.id)));
 return [...first,...list.filter(row=>!pinned.has(String(row.id)))];
}
const ENTITY_LOGO_ASSETS=Object.freeze({
 "8f9371fc-09a8-4f11-afad-d72a4c2d5edf":"./assets/brand/al-benaa-arabi-star.webp"
});
const OFFICIAL_ENTITY_LOGOS=Object.freeze({
 "primedev-eg.com":"https://www.primedev-eg.com/assets/img/logo-prime.png"
});
function officialEntityLogo(website){
 try{const host=new URL(String(website||"")).hostname.toLowerCase().replace(/^www\./,"");return OFFICIAL_ENTITY_LOGOS[host]||""}catch(_){return ""}
}
function entityBrandMarkup(name,rawLogo,entity){
 const logo=safeUrl(rawLogo)||ENTITY_LOGO_ASSETS[entity?.id]||officialEntityLogo(entity?.website_url),label=String(name||"جهة").trim(),initial=label.slice(0,1)||"؟";
 return '<span class="aq-entity-brand" role="img" aria-label="شعار '+esc(label)+'">'+
  (logo?'<img src="'+esc(logo)+'" alt="" loading="lazy" decoding="async" onerror="this.hidden=true;this.nextElementSibling.hidden=false">':"")+
  '<span class="aq-entity-brand__fallback"'+(logo?" hidden":"")+'><strong>'+esc(initial)+'</strong><small>الشعار غير متاح</small></span></span>';
}
async function staticData(){
 const r=await fetch("./directory-public.json",{cache:"no-cache"});
 if(!r.ok)throw Error("static");
 return r.json();
}
async function table(name,query){
 const c=window.LAYAN_CONFIG||{};
 if(!c.SUPABASE_URL||!c.SUPABASE_PUBLISHABLE_KEY)return null;
 try{
  const r=await fetch(c.SUPABASE_URL.replace(/\/$/,"")+"/rest/v1/"+name+"?"+query,{
   headers:{apikey:c.SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+c.SUPABASE_PUBLISHABLE_KEY}
  });
  if(!r.ok)return null;
  const v=await r.json();
  return Array.isArray(v)?v:null;
 }catch(_){return null;}
}
async function refresh(){
 const button=$("#directoryRefresh");
 if(button)button.disabled=true;
 setStatus("جارٍ تحميل السجلات العامة...");
 try{
  const d=await staticData();
  const [e,p,a,s,o,es,ps,os]=await Promise.all([
   table("directory_entities","select=id,name_ar,entity_type,service_category,description,website_url,public_logo_url,primary_area_id,latitude,longitude,location_precision,location_source_id,location_verified_at,location_public,verification_status,public_visible&public_visible=eq.true&verification_status=eq.published&or=(entity_type.eq.developer,entity_type.eq.public_authority,service_category.eq.real_estate_development,id.eq.13a62a92-0873-4edc-854a-5ce7ebd1de96)&order=name_ar.asc"),
   table("directory_projects","select=id,name_ar,project_type,description,location_text,project_status,area_id,latitude,longitude,location_precision,location_source_id,location_verified_at,location_public,verification_status,public_visible&public_visible=eq.true&verification_status=eq.published&order=name_ar.asc"),
   table("directory_areas","select=id,slug,name_ar,name_en,area_type,parent_id,latitude,longitude,location_precision,location_source_id,location_verified_at,location_public,verification_status,public_visible,is_active&public_visible=eq.true&verification_status=eq.published&is_active=eq.true&order=name_ar.asc"),
   table("directory_sources","select=id,title,publisher,source_type,source_url,accessed_at,confidence_level,is_public&is_public=eq.true&order=accessed_at.desc"),
   table("directory_opportunities","select=id,name_ar,city,activity,size_description,terms_as_published,announcement_date,opportunity_type,source_claimed_status,verification_status,public_visible&public_visible=eq.true&verification_status=eq.published&order=announcement_date.desc"),
   table("directory_entity_sources","select=entity_id,source_id,claim_key"),
   table("directory_project_sources","select=project_id,source_id,claim_key"),
   table("directory_opportunity_sources","select=opportunity_id,source_id,claim_key")
  ]);
  d.entities=(e??d.entities??[]).filter(isDirectoryReferenceEntity);
  d.projects=p??d.projects??[];
  d.areas=a??d.areas??[];
  d.sources=s??d.sources??[];
  d.opportunities=o??d.opportunities??[];
  d.entitySources=es??d.entitySources??[];
  d.projectSources=ps??d.projectSources??[];
  d.opportunitySources=os??d.opportunitySources??[];
  try {
   const control=window.AsyutContentPlacements;
   if(control?.sortRows){
    const [orderedEntities,orderedProjects,orderedAreas,orderedOpportunities]=await Promise.all([
     control.sortRows("directory_entities","directory_entity",d.entities),
     control.sortRows("directory_projects","directory_project",d.projects),
     control.sortRows("directory_areas","directory_area",d.areas),
     control.sortRows("directory_opportunities","directory_opportunity",d.opportunities)
    ]);
    d.entities=orderedEntities;
    d.projects=orderedProjects;
    d.areas=orderedAreas;
    d.opportunities=orderedOpportunities;
   }
  } catch(placementError) {
   console.warn("Directory admin ordering unavailable; keeping the reference order:",placementError);
  }
  d.entities=prioritizeDirectoryEntities(d.entities);
  state.data=d;
  stats();
  areaOptions();
  mapAreaOptions();
  render();
 }catch(_){
  setStatus("تعذر تحميل الدليل. أعد المحاولة لاحقًا.");
 }finally{
  if(button)button.disabled=false;
 }
}
function stats(){
 const c=state.data.researchCounts||{};
 $("#statEntities").textContent=c.entities??0;
 $("#statProjects").textContent=c.projects??0;
 $("#statAreas").textContent=c.areas??state.data.areas.length;
}

function validPublicMapPoint(record){
 if(!record||record.location_public!==true||record.latitude==null||record.longitude==null||!record.location_source_id)return false;
 const source=state.data.sources.find(item=>String(item.id)===String(record.location_source_id));
 return Boolean(source&&source.is_public===true&&["high","official"].includes(source.confidence_level));
}
function precisionLabel(value){
 return ({
  building:"مبنى / مدخل محدد",
  street:"شارع",
  district_centroid:"مركز حي تقريبي",
  area_centroid:"مركز منطقة تقريبي"
 })[value]||"دقة غير محددة";
}
function verifiedLocationHtml(record){
 if(!validPublicMapPoint(record))return "";
 const source=state.data.sources.find(item=>String(item.id)===String(record.location_source_id));
 const query=String(record.latitude)+","+String(record.longitude);
 const href="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(query);
 return '<div class="directory-verified-location"><a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">عرض الموقع على الخريطة ↗</a></div>';
}
function updateDirectoryMap(){
 const select=$("#directoryMapArea");
 const frame=$("#directoryMapFrame");
 const link=$("#directoryMapOpen");
 const note=$("#directoryMapNote");
 if(!select||!frame||!link||!note)return;
 const chosen=state.data?.areas.find(a=>String(a.id||a.slug||a.name_ar)===select.value);
 const trustedPoint=validPublicMapPoint(chosen);
 const query=trustedPoint
  ?(String(chosen.latitude)+","+String(chosen.longitude))
  :(chosen?(chosen.name_ar+", Assiut, Egypt"):"Assiut, Egypt");
 frame.src="https://maps.google.com/maps?q="+encodeURIComponent(query)+"&output=embed";
 frame.title=trustedPoint
  ?("خريطة منطقة "+chosen.name_ar)
  :(chosen?("بحث خريطة استرشادي لمنطقة "+chosen.name_ar):"خريطة بحث عامة لمدينة أسيوط");
 link.href="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(query);
 link.textContent=trustedPoint
  ?("فتح مركز "+chosen.name_ar+" على الخريطة ↗")
  :(chosen?("فتح بحث "+chosen.name_ar+" في خرائط Google ↗"):"فتح بحث نطاق أسيوط في خرائط Google ↗");
 if(trustedPoint){
  const source=state.data.sources.find(item=>String(item.id)===String(chosen.location_source_id));
  note.textContent="موقع المنطقة المختارة على الخريطة."
 }else{
  note.textContent=chosen
   ?("يعرض Google Maps نتائج بحث باسم «"+chosen.name_ar+"» داخل نطاق أسيوط. عرض نتائج الخريطة للمنطقة المختارة.")
   :"اختر منطقة لاستكشاف نطاقها على الخريطة.";
 }
}
function mapAreaOptions(){
 const select=$("#directoryMapArea");
 if(!select)return;
 const selected=select.value;
 select.innerHTML="";
 const first=document.createElement("option");
 first.value="";first.textContent="كل نطاق أسيوط";select.append(first);
 state.data.areas.forEach(area=>{
  const option=document.createElement("option");
  option.value=String(area.id||area.slug||area.name_ar);
  option.textContent=area.name_ar;
  select.append(option);
 });
 if([...select.options].some(option=>option.value===selected))select.value=selected;
 updateDirectoryMap();
}

function areaOptions(){
 const select=$("#directoryAreaFilter"),selected=select.value;
 select.innerHTML="";
 const first=document.createElement("option");
 first.value="";first.textContent="كل مناطق أسيوط";select.append(first);
 state.data.areas.forEach(a=>{
  const option=document.createElement("option");
  option.value=String(a.id||a.slug||a.name_ar);
  option.textContent=a.name_ar;
  select.append(option);
 });
 if([...select.options].some(o=>o.value===selected))select.value=selected;
}
function searchableText(x){
 return [
  x.name_ar,x.name_en,x.title,x.description,x.publisher,x.source_type,x.source_url,
  x.location_text,x.area_name,x.city,x.activity,x.terms_as_published,x.size_description,
  x.source_claimed_status,x.website_url
 ].filter(Boolean).join(" ").toLocaleLowerCase("ar");
}
function matches(x,kind){
 const q=state.query.trim().toLocaleLowerCase("ar");
 const hay=searchableText(x);
 if(q&&!hay.includes(q))return false;
 if(state.area){
  const area=state.data.areas.find(a=>String(a.id||a.slug||a.name_ar)===state.area);
  const name=area?.name_ar||"";
  if(kind==="areas"){
   if(String(x.id||x.slug||x.name_ar)!==state.area&&!hay.includes(name))return false;
  }else if(kind!=="sources"){
   const linkedArea=String(x.area_id||x.primary_area_id||"");
   if(linkedArea!==state.area&&x.area_name!==name&&(!name||!hay.includes(name)))return false;
  }
 }
 if(state.type&&kind==="entities"&&x.entity_type!==state.type)return false;
 return true;
}
function linkedSources(id,kind){
 const links=kind==="entities"?(state.data.entitySources||[]):kind==="projects"?(state.data.projectSources||[]):(state.data.opportunitySources||[]);
 const key=kind==="entities"?"entity_id":kind==="projects"?"project_id":"opportunity_id";
 const ids=links.filter(x=>String(x[key])===String(id)).map(x=>String(x.source_id));
 return state.data.sources.filter(s=>ids.includes(String(s.id))).map(s=>{
  const u=safeUrl(s.source_url);
  return u?'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">'+esc(s.title||s.publisher||"مصدر")+'</a>':"";
 }).filter(Boolean).join(" · ");
}
function card(title,desc,tag,detail,url,refs,record,recordType){
 const u=safeUrl(url);
 const recordObj=record&&typeof record==="object"?record:null;
 const recordId=recordObj?recordObj.id:record;
 const recordKey=recordId==null?"":String(recordId);
 const shareTarget=new URL(location.href);
 if(recordType)shareTarget.searchParams.set("view",recordType);
 shareTarget.hash=recordKey?"directory-record-"+encodeURIComponent(recordKey):"";
 const shareUrl=recordKey?shareTarget.href:"";
 const companyProfileLink=recordObj?.name_ar==="البناء العربي استار"
  ?'<a href="./company-albenaa-arabi-star.html">عرض الملف التعريفي وأرقام الفروع ↗</a>':"";
 const projectProfileLink=recordType==="projects"&&recordKey
  ?'<a class="project-profile-link" href="./project.html?id='+encodeURIComponent(recordKey)+'">عرض ملف المشروع ↗</a>':"";
 const entityProfileLink=recordType==="entities"&&recordKey
  ?'<a class="directory-card-profile-link" href="./company.html?entity_id='+encodeURIComponent(recordKey)+'">' +(recordObj?.entity_type==="public_authority"?"عرض ملف الجهة ↗":"عرض ملف الشركة ↗") +'</a>':"";
 const tagMarkup=tag?'<span class="directory-tag">'+esc(tag)+'</span>':"";
  const mediaPreview=(["entities","projects"].includes(recordType)&&/^[0-9a-f-]{36}$/i.test(recordKey))?'<div class="directory-card-media-preview" data-directory-media-preview="'+esc(recordType+":"+recordKey)+'" aria-label="صور منشورة ومعتمدة"></div>':"";
 const entityBrand=recordType==="entities"&&recordObj?entityBrandMarkup(title,recordObj.public_logo_url,recordObj):"";
 const heading=entityBrand
  ?'<div class="aq-entity-card-head directory-card-head">'+entityBrand+'<div class="aq-entity-card-head__content"><div class="directory-card-meta">'+tagMarkup+'</div><h3>'+esc(title)+'</h3></div></div>'
  :'<div class="directory-card-meta">'+tagMarkup+'</div><h3>'+esc(title)+'</h3>';
 return '<article class="directory-card"'+(recordKey?' id="directory-record-'+esc(encodeURIComponent(recordKey))+'" data-share-url="'+esc(shareUrl)+'"':"")+'>'+heading+mediaPreview+(desc?'<p>'+esc(desc)+'</p>':"")+(detail?'<small>'+esc(detail)+'</small>':"")+entityProfileLink+companyProfileLink+projectProfileLink+(u?'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">زيارة الموقع الرسمي ↗</a>':"")+(recordObj?verifiedLocationHtml(recordObj):"")+'</article>';
}
function setFilterAvailability(){
 $("#directoryTypeFilter").disabled=state.view!=="entities";
 $("#directoryAreaFilter").disabled=false;
}
function render(){
 if(!state.data)return;
 const areaNames=new Map(state.data.areas.map(a=>[String(a.id||a.slug||a.name_ar),a.name_ar]));
 let rows=[],out="";
 if(state.view==="entities"){
  rows=state.data.entities.filter(x=>matches(x,"entities"));
  out=rows.map(x=>card(x.name_ar,x.description,labels[x.entity_type]||x.entity_type,areaNames.get(String(x.primary_area_id))||x.area_name||"معلومات عامة منشورة",x.website_url,linkedSources(x.id,"entities"),x,"entities")).join("");
 }else if(state.view==="projects"){
  rows=state.data.projects.filter(x=>matches(x,"projects"));
  out=rows.map(x=>card(x.name_ar,x.description,labels[x.project_type]||x.project_type,[x.location_text,labels[x.project_status]].filter(Boolean).join(" · "),null,linkedSources(x.id,"projects"),x,"projects")).join("");
 }else if(state.view==="areas"){
  rows=state.data.areas.filter(x=>matches(x,"areas"));
  out=rows.map(x=>card(x.name_ar,x.name_en,labels[x.area_type]||"نطاق جغرافي","قاعدة المناطق الجغرافية للمحافظة",null,null,x,"areas")).join("");
 }else if(state.view==="opportunities"){
  rows=(state.data.opportunities||[]).filter(x=>matches(x,"opportunities"));
  out=rows.map(x=>card(x.name_ar,x.activity,x.opportunity_type||"طرح حكومي",[x.city,x.size_description,x.terms_as_published,x.announcement_date,x.source_claimed_status].filter(Boolean).join(" · "),null,linkedSources(x.id,"opportunities"),x.id,"opportunities")).join("");
 }else{
  rows=[];
  out="";
 }
 $("#directoryResults").innerHTML=out;
 if(window.AsyutDirectoryMedia?.renderDirectoryPreviews){
  const mediaRecords=(state.view==="entities"||state.view==="projects")?rows.map(row=>({id:row.id,kind:state.view})):[];
  window.AsyutDirectoryMedia.renderDirectoryPreviews({root:$("#directoryResults"),records:mediaRecords});
 }
 const sharedRecord=location.hash.slice(1);
 if(sharedRecord.startsWith("directory-record-")){
  requestAnimationFrame(()=>document.getElementById(sharedRecord)?.scrollIntoView({behavior:"smooth",block:"center"}));
 }
 $("#directoryEmpty").hidden=rows.length>0;
 setFilterAvailability();
 if(rows.length===0){
  const messages={
   entities:"لا توجد جهات متاحة في هذا التصنيف حاليًا.",
   projects:"لا توجد مشروعات متاحة في هذا التصنيف حاليًا.",
   areas:"لا توجد مناطق مطابقة للبحث الحالي.",
   opportunities:"لا توجد طروحات حكومية متاحة حاليًا."
  };
  setStatus(messages[state.view]||"لا توجد نتائج.");
 }else{
  setStatus("عدد النتائج: "+rows.length+"");
 }
}
const requestedView=new URLSearchParams(location.search).get("view");
const validViews=["entities","projects","areas","opportunities"];
if(validViews.includes(requestedView)){
 state.view=requestedView;
 document.querySelectorAll(".directory-tabs button").forEach(tab=>{
  const active=tab.dataset.view===requestedView;
  tab.classList.toggle("is-active",active);
  tab.setAttribute("aria-selected",String(active));
 });
}
document.querySelectorAll(".directory-tabs button").forEach(b=>b.addEventListener("click",()=>{
 document.querySelectorAll(".directory-tabs button").forEach(t=>{
  const on=t===b;t.classList.toggle("is-active",on);t.setAttribute("aria-selected",String(on));
 });
 state.view=b.dataset.view;
 render();
}));
$("#directorySearch").addEventListener("input",e=>{state.query=e.target.value;render();});
$("#directoryAreaFilter").addEventListener("change",e=>{state.area=e.target.value;render();});
$("#directoryMapArea").addEventListener("change",updateDirectoryMap);
$("#directoryTypeFilter").addEventListener("change",e=>{state.type=e.target.value;render();});
$("#directoryRefresh").addEventListener("click",refresh);
refresh();
})();