document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const config=window.LAYAN_CONFIG||{};
  const grid=document.getElementById("buyerBoardGrid");
  const status=document.getElementById("buyerBoardStatus");
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const api=String(config.SUPABASE_URL||"").replace(/\/$/,"");
  const key=config.SUPABASE_PUBLISHABLE_KEY||"";
  async function rpc(name,body){
    const r=await fetch(api+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body)});
    const t=await r.text();let d;try{d=t?JSON.parse(t):null}catch{d=null}
    if(!r.ok)throw new Error(d?.message||d?.details||"تعذر تحميل الطلبات المنشورة.");
    return d;
  }
  async function submitOffer(requestId,form){
    const fd=new FormData(form);
    const payload={contact_name:String(fd.get("contact_name")||"").trim(),contact_phone:String(fd.get("contact_phone")||"").trim(),title:String(fd.get("title")||"").trim(),price:String(fd.get("price")||"").trim(),details:String(fd.get("details")||"").trim(),referral_terms_accepted:fd.get("referral_terms_accepted")==="on"};
    if(payload.contact_name.length<2||!/^[0-9+() -]{7,20}$/.test(payload.contact_phone)||payload.title.length<3||!payload.referral_terms_accepted){throw new Error("راجع الاسم ورقم الهاتف ووصف العقار، ووافق على شروط الإحالة.");}
    const id=crypto.randomUUID();
    const r=await fetch(api+"/functions/v1/guest-intake",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({action:"submit-buyer-offer",id,request_id:requestId,payload,honeypot:String(fd.get("website")||"")}),redirect:"error"});
    const t=await r.text();let d;try{d=t?JSON.parse(t):null}catch{d=null}
    if(!r.ok)throw new Error(d?.error||"تعذر إرسال العرض. حاول مرة أخرى.");
    return d;
  }
  function render(rows){
    if(!Array.isArray(rows)||!rows.length){grid.innerHTML='<div class="buyer-board-empty">لا توجد طلبات منشورة حاليًا. أرسل طلبك من صفحة «اطلب عقارك» وسيظهر ملخص احتياجك تلقائيًا دون بياناتك الشخصية.</div>';return;}
    grid.innerHTML=rows.map(row=>'<article class="buyer-board-card"><span class="eyebrow">طلب باحث · '+esc(new Date(row.created_at).toLocaleDateString("ar-EG"))+'</span><h2>'+esc(row.property_type||"عقار")+'</h2><div class="buyer-board-meta"><span>الغرض: '+esc(row.request_purpose||"شراء")+'</span><span>المكان: '+esc([row.city,row.area].filter(Boolean).join(" · ")||"أسيوط")+'</span></div><details><summary>عندي عقار مناسب للطلب</summary><form data-offer-form data-request-id="'+esc(row.id)+'"><label>اسمك للتواصل<input name="contact_name" maxlength="120" required></label><label>رقم الموبايل<input name="contact_phone" type="tel" inputmode="tel" maxlength="20" required></label><label>وصف مختصر للعقار<input name="title" maxlength="180" required placeholder="مثال: شقة 3 غرف في الهضبة"></label><label>السعر أو طريقة الاتفاق<input name="price" maxlength="80" placeholder="اختياري"></label><label>تفاصيل إضافية<textarea name="details" rows="3" maxlength="1000"></textarea></label><label><input type="checkbox" name="referral_terms_accepted" required> أوافق على أن تتولى أسيوط عقار ترتيب التواصل، وأن يتم الاتفاق كتابة على أي عمولة إحالة قبل تحويل العميل.</label><input name="website" hidden tabindex="-1" autocomplete="off"><button class="btn btn-gold" type="submit">إرسال العرض لإدارة أسيوط عقار</button></form></details></article>').join("");
  }
  grid.addEventListener("submit",async e=>{
    const form=e.target.closest("[data-offer-form]");if(!form)return;e.preventDefault();
    const button=form.querySelector("button");button.disabled=true;status.textContent="جارٍ إرسال عرضك بسرية إلى إدارة أسيوط عقار...";
    try{await submitOffer(form.dataset.requestId,form);form.reset();status.textContent="استلمنا عرضك. ستراجعه إدارة أسيوط عقار وتتواصل معك إذا كان مناسبًا.";form.closest("details").open=false;}
    catch(err){status.textContent=err.message||"تعذر إرسال العرض.";}
    finally{button.disabled=false;}
  });
  (async()=>{try{const rows=await rpc("layan_guest_list_public_buyer_requests",{p_limit:80});render(rows);status.textContent=rows.length?("تم تحميل "+rows.length+" طلب منشور."):"لا توجد طلبات منشورة حاليًا.";}catch(e){grid.innerHTML='<div class="buyer-board-empty">تعذر تحميل الطلبات الآن. حاول تحديث الصفحة لاحقًا.</div>';status.textContent=e.message;}})();
});