(() => {
  "use strict";
  const root=document.getElementById("adminGuestIntake");
  if(!root)return;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const date=v=>v?new Date(v).toLocaleString("ar-EG-u-nu-latn",{dateStyle:"medium",timeStyle:"short"}):"—";
  const config=window.LAYAN_CONFIG||{};
  let busy=false;
  async function call(action,extra={}){
    const session=window.LAYAN_SUPABASE?.getSession?.();
    if(!session?.access_token)throw new Error("سجّل الدخول بحساب الإدارة.");
    const r=await fetch(String(config.SUPABASE_URL||"").replace(/\/$/,"")+"/functions/v1/guest-intake",{method:"POST",headers:{apikey:config.SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({action,...extra}),redirect:"error"});
    const raw=await r.text();let d;try{d=raw?JSON.parse(raw):{}}catch{d={}}
    if(!r.ok)throw new Error(d.error||"تعذر تنفيذ الإجراء.");
    return d;
  }
  function status(t){let el=root.querySelector("[data-buyer-board-admin-status]");if(!el){el=document.createElement("p");el.dataset.buyerBoardAdminStatus="";root.appendChild(el)}el.textContent=t;}
  function render(data){
    let host=root.querySelector("[data-buyer-board-admin]");if(!host){host=document.createElement("section");host.dataset.buyerBoardAdmin="";root.appendChild(host)}
    const offers=data.buyerOffers||[],candidates=data.buyerPublicationCandidates||[];
    host.innerHTML='<h2>مراجعة نشر ملخصات طلبات العملاء</h2><p>بيانات الطلب الكاملة ووسائل التواصل تظهر في قائمة طلبات الباحثين أعلاه للإدارة فقط. هنا تظهر الطلبات النشطة لمراجعة النشر. الطلب الذي لم يوافق صاحبه يظهر للإدارة فقط، ولا يمكن نشر ملخصه إلا بعد موافقته الصريحة وقرار الإدارة.</p>'+
      (candidates.map(row=>{const p=row.payload||{};const purpose=(String(p.notes||'').match(/الغرض من العقار: (شراء|إيجار|تمليك بالتقسيط|تنازل|استبدال)/)||[])[1]||'شراء';const consent=row.public_listing_consent===true;const published=row.publication_status==='published';const state=!consent?'موافقة النشر غير مسجلة':published?'الملخص منشور':row.publication_status==='closed'?'الملخص مخفي':'بانتظار مراجعة النشر';const action=!consent?'<p class="agi-consent-notice">الطلب ظاهر للإدارة للمراجعة، لكن لا يمكن نشر ملخصه للعامة قبل موافقة العميل.</p>':published?'<button type="button" class="btn btn-outline-dark" data-board-action="close" data-id="'+esc(row.id)+'">إخفاء الملخص المنشور</button>':'<button type="button" class="btn btn-gold" data-board-action="publish" data-id="'+esc(row.id)+'">اعتماد ونشر الملخص</button>';return '<article class="agi-card"><span class="agi-kicker">'+esc(state)+' · '+esc(date(row.created_at))+'</span><h3>'+esc(p.property_type||'أي نوع')+' — '+esc(p.city||'كل مراكز أسيوط')+' · '+esc(p.area||'منطقة غير محددة')+'</h3><p>الغرض: '+esc(purpose)+' · لا تظهر بيانات التواصل أو الميزانية في الملخص العام.</p>'+action+'</article>'}).join('')||'<p>لا توجد طلبات نشطة في قائمة مراجعة النشر.</p>')+'<h3>العروض الواردة من أصحاب العقارات</h3>'+
      (offers.map(row=>{const p=row.payload||{};return '<article class="agi-card"><span class="agi-kicker">'+esc(date(row.created_at))+'</span><h3>'+esc(p.title||"عرض عقاري")+'</h3><p>مقدم العرض: '+esc(row.contact_name)+' · <a href="tel:'+esc(row.contact_phone)+'">'+esc(row.contact_phone)+'</a></p><p>'+esc(p.price||"السعر غير محدد")+'</p><p>'+esc(p.details||"")+'</p><button type="button" class="btn btn-gold" data-offer-action="contacted" data-id="'+esc(row.id)+'">تم التواصل</button> <button type="button" class="btn btn-outline-dark" data-offer-action="rejected" data-id="'+esc(row.id)+'">رفض العرض</button></article>'}).join("")||'<p>لا توجد عروض واردة جديدة.</p>'
    );
  }
  async function load(){
    if(busy)return;busy=true;status("جارٍ تحميل طلبات البحث والعروض...");
    try{const d=await call("admin-list");render(d);status("تم تحميل بيانات طلبات العملاء والعروض الواردة للإدارة.");}
    catch(e){status(e.message||"تعذر تحميل البيانات.");}
    finally{busy=false;}
  }
  root.addEventListener("click",async e=>{
    const b=e.target.closest("[data-board-action],[data-offer-action]");if(!b||busy)return;
    const action=b.dataset.boardAction?"admin-publish-buyer":"admin-review-buyer-offer";
    const decision=b.dataset.boardAction||b.dataset.offerAction;
    if(!confirm(decision==="close"?"إخفاء ملخص الطلب من الصفحة العامة؟":decision==="publish"?"اعتماد ونشر ملخص الطلب بعد التحقق من وجود موافقة صاحبه؟":decision==="contacted"?"تأكيد التواصل مع مقدم العرض؟":"رفض العرض؟"))return;
    busy=true;b.disabled=true;status("جارٍ تنفيذ الإجراء...");
    try{await call(action,{id:b.dataset.id,decision});status(decision==="publish"?"تم اعتماد نشر الملخص.":decision==="close"?"تم إخفاء الملخص من الصفحة العامة.":"تم حفظ التغيير.");busy=false;await load();}
    catch(e){status(e.message||"تعذر تنفيذ الإجراء.");b.disabled=false;}
    finally{busy=false;}
  });
  window.addEventListener("asyut:admin-view",e=>{if(e.detail?.name==="guest-intake")load();});
})();