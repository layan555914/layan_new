import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set(["https://asyutq.com","https://www.asyutq.com"]);
const json = (body: unknown, status = 200, origin: string | null = null) => new Response(JSON.stringify(body), {
  status, headers: {
    "Content-Type":"application/json; charset=utf-8",
    "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods":"POST, OPTIONS", "Vary":"Origin",
    ...(origin && allowedOrigins.has(origin) ? {"Access-Control-Allow-Origin":origin} : {})
  }
});
const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0,max);
const phonePattern = /^[0-9+() -]{7,20}$/;

function secretKey() {
  try { const keys=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || keys.default || ""; }
  catch { return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""; }
}
async function fingerprint(req: Request, secret: string) {
  // Supabase-hosted Edge Functions are served through Cloudflare. Do not trust
  // caller-controlled X-Forwarded-For values for an abuse-control identity.
  const ip=clean(req.headers.get("cf-connecting-ip"),64);
  if(!ip) return "";
  const source="ip:"+ip;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(source));
  return [...new Uint8Array(sig)].map(x=>x.toString(16).padStart(2,"0")).join("");
}

Deno.serve(async (req: Request) => {
  const origin=req.headers.get("origin");
  if(req.method==="OPTIONS") {
    if(origin && !allowedOrigins.has(origin)) return new Response("Origin not allowed",{status:403});
    return new Response("ok",{headers:{"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin",...(origin?{"Access-Control-Allow-Origin":origin}:{})}});
  }
  if(req.method!=="POST") return json({error:"Method not allowed"},405,origin);
  if(origin && !allowedOrigins.has(origin)) return json({error:"Origin not allowed"},403,origin);
  const lengthHeader=req.headers.get("content-length");
  const declaredLength=lengthHeader===null ? null : Number(lengthHeader);
  if(declaredLength!==null && (!Number.isFinite(declaredLength) || declaredLength<0 || declaredLength>20000))
    return json({error:"حجم الطلب أكبر من المسموح."},413,origin);

  const supabaseUrl=Deno.env.get("SUPABASE_URL") || "";
  const publishableKey=String(req.headers.get("apikey") || "");
  const serviceRole=secretKey();
  if(!supabaseUrl || !publishableKey || !serviceRole) return json({error:"تعذر التحقق من إعدادات الاتصال."},503,origin);
  try {
    // Enforce the limit on bytes actually received; Content-Length is optional
    // and cannot be the sole guard against oversized/chunked request bodies.
    const reader=req.body?.getReader();
    if(!reader) return json({error:"محتوى الطلب غير صالح."},400,origin);
    const chunks: Uint8Array[]=[];
    let total=0;
    while(true) {
      const {done,value}=await reader.read();
      if(done) break;
      total+=value.byteLength;
      if(total>20000) {
        await reader.cancel().catch(()=>undefined);
        return json({error:"حجم الطلب أكبر من المسموح."},413,origin);
      }
      chunks.push(value);
    }
    const bytes=new Uint8Array(total);
    let offset=0;
    for(const chunk of chunks) { bytes.set(chunk,offset); offset+=chunk.byteLength; }
    const body=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
    if(clean(body?.website,200)!=="") return json({error:"تعذر التحقق من الطلب."},400,origin);
    const p=body?.request || {};
    const category=clean(p.category,30);
    const serviceType=clean(p.service_type,120);
    const city=clean(p.city,100);
    const name=clean(p.customer_name,120);
    const phone=clean(p.customer_phone,20);
    const preference=clean(p.contact_preference,20);
    const details=typeof p.details==="object" && p.details && !Array.isArray(p.details) ? p.details : {};
    if(!["finishing","service","developer","company"].includes(category) ||
       serviceType.length<2 || city.length<2 || name.length<2 || !phonePattern.test(phone) ||
       !["phone","whatsapp","either"].includes(preference) || p.contact_consent!==true ||
       JSON.stringify(details).length>12000) {
      return json({error:"راجع نوع الطلب والمكان وبيانات التواصل والموافقة على التواصل."},400,origin);
    }
    const admin=createClient(supabaseUrl,serviceRole,{auth:{persistSession:false,autoRefreshToken:false}});
    const fp=await fingerprint(req,serviceRole);
    if(!fp) return json({error:"تعذر التحقق من مصدر الطلب بشكل آمن. حاول مرة أخرى لاحقًا."},503,origin);
    const {data:allowed,error:rateError}=await admin.rpc("layan_guest_take_rate_slot",{
      p_kind:"service",p_fingerprint_hash:fp,p_limit:5,p_window_minutes:60
    });
    if(rateError || allowed!==true) return json({error:"وصلت للحد المسموح من الطلبات. حاول مرة أخرى لاحقًا."},429,origin);
    const id=crypto.randomUUID();
    const payload={
      category, service_type:serviceType, city, area:clean(p.area,100),
      details, customer_name:name, customer_phone:phone,
      contact_preference:preference, contact_consent:true,
      public_board_consent:p.public_board_consent===true
    };
    const {data,error}=await admin.rpc("layan_service_matching_submit",{
      p_id:id,p_payload:payload,p_fingerprint_hash:fp
    });
    if(error) {
      console.error("service matching intake rejected",error.code);
      return json({error:"تعذر حفظ الطلب الآن. راجع البيانات وحاول مرة أخرى."},400,origin);
    }
    return json({accepted:true,reference:String(data || id).slice(0,8).toUpperCase()},201,origin);
  } catch(error) {
    console.error("service matching intake failed",String(error).slice(0,300));
    return json({error:"حدث خطأ مؤقت أثناء إرسال الطلب."},500,origin);
  }
});
