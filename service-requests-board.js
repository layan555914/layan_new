document.addEventListener("DOMContentLoaded",async()=>{
  const list=document.getElementById("serviceRequestBoard"),status=document.getElementById("boardStatus");
  const config=window.LAYAN_CONFIG||{},base=String(config.SUPABASE_URL||"").replace(/\/$/,""),key=String(config.SUPABASE_PUBLISHABLE_KEY||"");
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  if(!base||!key){status.textContent="قسم الطلبات المنشورة غير متاح حاليًا. جرّب مرة أخرى لاحقًا.";return;}
  try{
    const response=await fetch(base+"/rest/v1/rpc/layan_public_service_request_board",{method:"POST",headers:{"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_limit:30})});
    if(!response.ok)throw new Error("تعذر تحميل الطلبات المنشورة.");
    const rows=await response.json();
    if(!Array.isArray(rows)||!rows.length){status.textContent="لسه مفيش طلبات منشورة. أول ما يوافق العميل وتراجع الإدارة الملخص، هيظهر هنا.";return;}
    list.innerHTML=rows.map(r=>'<article class="board-card"><div class="board-meta"><span>'+esc(r.city)+'</span><span>·</span><span>'+esc(new Date(r.published_at).toLocaleDateString("ar-EG"))+'</span></div><h2>'+esc(r.service_type)+'</h2><p>'+esc(r.public_summary)+'</p><span class="board-state">'+esc(r.request_status)+'</span></article>').join("");
    status.hidden=true;
  }catch(e){status.textContent=e.message||"تعذر تحميل الطلبات المنشورة حاليًا.";}
});