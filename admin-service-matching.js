(() => {
  "use strict";
  const root=document.getElementById("adminServiceMatching");
  if(!root)return;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const date=v=>v?new Date(v).toLocaleString("ar-EG-u-nu-latn",{dateStyle:"medium",timeStyle:"short"}):"—";
  const whatsappNumber=v=>{let n=String(v??"").replace(/\D/g,"");if(n.startsWith("00"))n=n.slice(2);if(n.startsWith("0"))n="20"+n.slice(1);else if(n.startsWith("1")&&n.length===10)n="20"+n;return n;};
  let rows=[],busy=false,loaded=false,active=null,providers=null;
  const statusEl=root.querySelector("[data-asm-status]");
  const list=root.querySelector("[data-asm-list]");
  const editor=root.querySelector("[data-asm-editor]");
  const status=m=>{if(statusEl)statusEl.textContent=m;};
  const rpc=(name,body={})=>{
    if(!window.AsyutAdmin?.request)throw new Error("جلسة الإدارة غير جاهزة. سجّل الدخول مرة أخرى.");
    return window.AsyutAdmin.request("/rest/v1/rpc/"+name,{method:"POST",body:JSON.stringify(body)});
  };
  const serviceLabels={
    contracting_construction:"مقاولات وبناء",
    real_estate_marketing:"تسويق عقاري",
    real_estate_brokerage:"وساطة عقارية",
    building_materials:"مواد البناء والتشطيب",
    finishing_decoration:"تشطيب وديكور",
    furniture_furnishings:"أثاث وفرش",
    engineering_design:"هندسة وتصميم",
    maintenance_property_management:"صيانة وإدارة عقارات",
    real_estate_consultancy:"استشارات عقارية",
    real_estate_development:"تطوير عقاري",
    real_estate_sales:"مبيعات عقارية",
    other_real_estate_services:"خدمات عقارية أخرى"
  };
  const providerCategory=p=>serviceLabels[p?.service_category]||p?.service_category||({
    developer:"تطوير عقاري",contractor:"مقاولات وبناء",consultant:"استشارات وهندسة",
    marketing:"تسويق عقاري",brokerage:"وساطة عقارية",sales_office:"مبيعات عقارية"
  }[p?.entity_type]||p?.entity_type||"");
  async function loadProviders(){
    if(Array.isArray(providers))return providers;
    try{
      const result=await window.AsyutAdmin.request("/rest/v1/directory_entities?select=id,name_ar,entity_type,service_category,verification_status,public_visible&order=name_ar.asc&limit=500");
      providers=Array.isArray(result)?result:[];
    }catch(e){providers=[];status("تعذر تحميل ملفات الجهات من الدليل؛ يمكنك إدخال جهة يدويًا.");}
    return providers;
  }
  function render(){
    list.innerHTML=rows.map(r=>'<article class="asm-card" data-asm-row="'+esc(r.id)+'">'
      +'<div class="asm-card-head"><div><span class="asm-kicker">'+esc(date(r.created_at))+' · '+esc(r.category)+'</span><h3>'+esc(r.service_type)+'</h3></div><span class="asm-state">'+esc(r.status)+'</span></div>'
      +'<p><b>المكان:</b> '+esc(r.city)+(r.area?' · '+esc(r.area):'')+' <b>المساحة:</b> '+esc(r.details?.area_m2||"غير محددة")+'</p>'
      +'<p><b>العميل:</b> '+esc(r.customer_name)+' · <a href="tel:'+esc(r.customer_phone)+'" dir="ltr">'+esc(r.customer_phone)+'</a> · التواصل: '+esc(r.contact_preference)+'</p>'
      +(r.contact_preference==="phone"?'<div class="asm-actions"><a class="btn btn-gold" href="tel:'+esc(r.customer_phone)+'">الاتصال بالعميل</a></div>':'<div class="asm-actions"><a class="btn btn-gold" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+esc(whatsappNumber(r.customer_phone))+'?text='+encodeURIComponent("أهلاً "+r.customer_name+"، معك فريق أسيوط عقار بخصوص طلبك: "+r.service_type+". بنتابع معاك لتجهيز عروض مناسبة.")+'">مراسلة العميل واتساب</a></div>')
      +'<p><b>المواصفات:</b> '+esc(r.details?.specifications||r.details?.notes||"—")+'</p>'
      +'<p><b>الميزانية:</b> '+esc(r.details?.budget||"لم يحدد")+' · <b>عدد العروض:</b> '+esc(r.offer_count)+'</p>'
      +'<div class="asm-actions"><button type="button" class="btn btn-gold" data-asm-open="'+esc(r.id)+'">مقارنة العروض / إضافة عرض</button>'
      +'<select data-asm-status-select="'+esc(r.id)+'" aria-label="تحديث حالة الطلب"><option value="new">جديد</option><option value="reviewing">قيد المراجعة</option><option value="collecting_offers">نجمع عروضًا</option><option value="offers_ready">العروض جاهزة</option><option value="introduced">تم التواصل مع العميل</option><option value="closed">مغلق</option><option value="rejected">مرفوض</option></select></div></article>').join("")||'<p class="admin-empty">لا توجد طلبات حتى الآن.</p>';
    rows.forEach(r=>{const s=list.querySelector('[data-asm-status-select="'+CSS.escape(r.id)+'"]');if(s)s.value=r.status;});
  }
  async function load(force=false){
    if(busy||(!force&&loaded))return;
    busy=true;status("جارٍ تحميل طلبات الخدمات...");
    try{rows=await rpc("layan_admin_list_service_matching_requests",{p_status:null,p_limit:200})||[];render();loaded=true;status("تم تحميل "+rows.length+" طلب.");}
    catch(e){status(e.message||"تعذر تحميل الطلبات. تأكد من تطبيق تحديث قاعدة البيانات بعد اعتماده.");}
    finally{busy=false;}
  }
  async function openRequest(id){
    active=rows.find(r=>r.id===id);if(!active)return;
    editor.hidden=false;editor.innerHTML='<h3>عروض الطلب: '+esc(active.service_type)+'</h3><p class="asm-muted">معلومات التواصل مع مقدم الخدمة والاتفاقات الداخلية لا تُعرض للعميل تلقائيًا.</p><section class="asm-public-box"><h4>النشر في قسم طلبات العملاء</h4><p data-asm-consent class="asm-muted">جارٍ التحقق من موافقة العميل...</p><label>ملخص عام بعد إزالة أي بيانات شخصية<textarea data-asm-public-summary maxlength="280" placeholder="مثال: عميل يبحث عن شركة لتشطيب شقة في مدينة أسيوط، ويرغب في مقارنة عروض الأسعار والخامات."></textarea></label><div class="asm-actions"><button type="button" class="btn btn-gold" data-asm-publish>نشر الملخص بعد المراجعة</button><button type="button" class="btn btn-outline" data-asm-unpublish>إخفاء الملخص</button></div><small class="asm-muted">لا تكتب اسم العميل أو هاتفه أو بريده أو ميزانيته أو عنوانه التفصيلي. النشر يتطلب موافقة العميل.</small></section><div data-asm-offers>جارٍ تحميل العروض...</div>'
      +'<form data-asm-offer-form class="asm-offer-form"><h4>إضافة عرض للمقارنة</h4>'
      +'<label class="wide">اختيار ملف موجود في الدليل (اختياري)<select name="provider_entity_id"><option value="">جهة خارج الدليل — إدخال يدوي</option></select><small class="asm-muted">اختيار ملف موجود يربط العرض بملف الشركة بدل إنشاء اسم مكرر.</small></label>'
      +'<label>اسم الشركة / مقدم الخدمة<input name="provider" required maxlength="180"></label>'
      +'<label>التخصص<input name="provider_category" required maxlength="100"></label>'
      +'<label>عنوان العرض<input name="title" required maxlength="180"></label>'
      +'<div class="asm-grid"><label>أقل تكلفة (اختياري)<input name="price_min" type="number" min="0" step="0.01"></label><label>أعلى تكلفة (اختياري)<input name="price_max" type="number" min="0" step="0.01"></label></div>'
      +'<label>ملاحظات السعر<input name="price_note" maxlength="500"></label><label>المدة المتوقعة<input name="duration" maxlength="120"></label>'
      +'<label>نطاق الأعمال والتفاصيل<textarea name="scope" required maxlength="3000"></textarea></label>'
      +'<label>شروط الإحالة / العمولة المتفق عليها (إن وجدت)<textarea name="terms" maxlength="1000" placeholder="لا تضع نسبة إلا بعد الاتفاق عليها مع الجهة."></textarea></label>'
      +'<label>بيانات تواصل مقدم الخدمة — داخل الإدارة فقط<input name="private_contact" maxlength="500"></label>'
      +'<button class="btn btn-gold" type="submit">حفظ العرض</button></form>';
    try{
      const providerRows=await loadProviders();
      const providerSelect=editor.querySelector('[name="provider_entity_id"]');
      if(providerSelect){
        providerSelect.innerHTML='<option value="">جهة خارج الدليل — إدخال يدوي</option>'+providerRows.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name_ar)+' — '+esc(providerCategory(p))+(p.public_visible&&p.verification_status==="published"?" · منشور":" · غير منشور")+'</option>').join("");
        if(!providerRows.length)providerSelect.insertAdjacentHTML("beforeend",'<option value="" disabled>لا توجد ملفات جهات متاحة حاليًا</option>');
        providerSelect.addEventListener("change",()=>{
          const selected=providerRows.find(p=>p.id===providerSelect.value);
          const name=editor.querySelector('[name="provider"]');
          const category=editor.querySelector('[name="provider_category"]');
          if(selected){
            name.value=selected.name_ar||"";
            name.readOnly=true;
            const label=providerCategory(selected);
            category.value=label;
            category.readOnly=Boolean(label);
          }else{
            name.value="";
            name.readOnly=false;
            category.value="";
            category.readOnly=false;
          }
        });
      }
      const consent=await rpc("layan_admin_service_request_public_consent",{p_request_id:id});
      editor.querySelector("[data-asm-consent]").textContent=consent===true?"العميل وافق على نشر ملخص مجهول الهوية.":"العميل لم يوافق على النشر؛ لا يمكن نشر الطلب.";
      editor.querySelector("[data-asm-publish]").disabled=consent!==true;
      const offers=await rpc("layan_admin_list_service_matching_offers",{p_request_id:id});
      const target=editor.querySelector("[data-asm-offers]");
      const offerRows=Array.isArray(offers)?offers:[];
      const offerSummary=offerRows.slice(0,8).map((o,i)=>{
        const price=o.price_min==null&&o.price_max==null?"السعر حسب التفاصيل":o.price_min==null?("حتى "+o.price_max):o.price_max==null?("يبدأ من "+o.price_min):("من "+o.price_min+" إلى "+o.price_max);
        return (i+1)+") "+o.provider_name+" — "+o.offer_title+"\nالسعر: "+price+(o.price_note?" ("+String(o.price_note).slice(0,100)+")":"")+"\nالتفاصيل: "+String(o.scope_details||"").slice(0,240)+(o.estimated_duration?"\nالمدة: "+o.estimated_duration:"");
      }).join("\n\n");
      const customerMessage="أهلاً "+active.customer_name+"، دي ملخص العروض اللي جهزناها لطلبك في أسيوط عقار ("+active.service_type+"):\n\n"+offerSummary+"\n\nراجع العروض وقول لنا أنهي عرض مناسب لك. بيانات التواصل مع مقدمي الخدمة مش هتتشارك إلا بعد موافقتك.";
      const canWhatsApp=active.contact_preference!=="phone";
      const shareLabel=offerRows.length>8?"إرسال أول 8 من "+offerRows.length+" عروض للعميل عبر واتساب":"إرسال ملخص "+offerRows.length+" عروض للعميل عبر واتساب";
      const shareAction=offerRows.length&&canWhatsApp?'<div class="asm-actions"><a class="btn btn-gold" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+esc(whatsappNumber(active.customer_phone))+'?text='+encodeURIComponent(customerMessage)+'">'+shareLabel+'</a></div><small class="asm-muted">الرسالة لا تتضمن أرقام مقدمي الخدمة أو شروط الإحالة الداخلية.</small>':offerRows.length?'<p class="asm-muted">العميل يفضل المكالمة الهاتفية؛ تواصل معه هاتفيًا لعرض الخيارات.</p>':'';
      target.innerHTML=shareAction+offerRows.map(o=>'<article class="asm-offer"><b>'+esc(o.provider_name)+' — '+esc(o.offer_title)+'</b>'+(o.provider_entity_id?'<p class="asm-muted">مرتبط بملف موجود في الدليل</p>':'')+'<p>'+esc(o.price_min??"—")+' إلى '+esc(o.price_max??"—")+' · '+esc(o.price_note||"")+'</p><p>'+esc(o.scope_details)+'</p><p>المدة: '+esc(o.estimated_duration||"—")+' · الحالة: '+esc(o.status)+'</p><p>شروط الإحالة: '+esc(o.referral_terms||"لم تحدد")+'</p><small>تواصل داخلي: '+esc(o.provider_contact_private||"—")+'</small></article>').join("")||'<p class="admin-empty">لا توجد عروض مضافة حتى الآن.</p>';
    }catch(e){editor.querySelector("[data-asm-offers]").textContent=e.message||"تعذر تحميل العروض.";}
    editor.scrollIntoView({behavior:"smooth",block:"start"});
  }
  root.addEventListener("click",async e=>{
    const publish=e.target.closest("[data-asm-publish]");
    const unpublish=e.target.closest("[data-asm-unpublish]");
    if((publish||unpublish)&&active&&!busy){
      busy=true;const btn=publish||unpublish;btn.disabled=true;
      try{
        const summary=editor.querySelector("[data-asm-public-summary]").value.trim();
        await rpc("layan_admin_set_service_request_public",{p_request_id:active.id,p_public_summary:summary,p_publish:Boolean(publish)});
        status(publish?"تم نشر الملخص المجهول في لوحة الطلبات.":"تم إخفاء الملخص من لوحة الطلبات.");
      }catch(err){status(err.message||"تعذر تحديث النشر.");}
      finally{busy=false;btn.disabled=false;}
      return;
    }
    const b=e.target.closest("[data-asm-open]");if(!b||busy)return;
    await openRequest(b.dataset.asmOpen);
  });
  root.addEventListener("change",async e=>{
    const s=e.target.closest("[data-asm-status-select]");if(!s||busy)return;
    busy=true;s.disabled=true;
    try{await rpc("layan_admin_update_service_matching_status",{p_request_id:s.dataset.asmStatusSelect,p_status:s.value,p_admin_notes:null});status("تم تحديث حالة الطلب.");loaded=false;busy=false;await load(true);}
    catch(err){status(err.message||"تعذر تحديث الحالة.");}
    finally{busy=false;s.disabled=false;}
  });
  root.addEventListener("submit",async e=>{
    const form=e.target.closest("[data-asm-offer-form]");if(!form||busy)return;
    e.preventDefault();busy=true;const b=form.querySelector('button[type="submit"]');b.disabled=true;
    const v=Object.fromEntries(new FormData(form).entries());
    try{
      await rpc("layan_admin_add_service_matching_offer",{
        p_request_id:active.id,p_provider_name:v.provider,p_provider_category:v.provider_category,
        p_offer_title:v.title,p_price_min:v.price_min===""?null:Number(v.price_min),
        p_price_max:v.price_max===""?null:Number(v.price_max),p_price_note:v.price_note||null,
        p_estimated_duration:v.duration||null,p_scope_details:v.scope,
        p_referral_terms:v.terms||null,p_provider_contact_private:v.private_contact||null,
        p_provider_entity_id:v.provider_entity_id||null
      });
      status("تم حفظ العرض داخل الإدارة فقط.");loaded=false;busy=false;await load(true);await openRequest(active.id);
    }catch(err){status(err.message||"تعذر حفظ العرض.");}
    finally{busy=false;b.disabled=false;}
  });
  root.querySelector("[data-asm-refresh]")?.addEventListener("click",()=>{loaded=false;load(true);});
  window.addEventListener("asyut:admin-view",e=>{if(e.detail?.name==="service-matching")load();});
})();
