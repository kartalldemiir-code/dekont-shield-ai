async function telegram(env, method, data) {
  const r = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/" + method, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)});
  const j = await r.json();
  if (!r.ok || !j.ok) throw new Error("Telegram request failed");
  return j.result;
}
async function secret(env) {
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(env.TELEGRAM_BOT_TOKEN),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode("dekont-starter-v1"))),x=>x.toString(16).padStart(2,"0")).join("");
}
export default {async fetch(req,env) {
  const url = new URL(req.url);
  if(url.pathname==="/") return new Response("Dekont Shield AI - starter");
  if(url.pathname==="/setup" && req.method==="GET") return new Response('<!doctype html><meta name="viewport" content="width=device-width"><h2>Telegram baglantisi</h2><form method="post"><input type="password" name="token" autocomplete="off" placeholder="BotFather token" required><button>Bagla</button></form>',{headers:{"Content-Type":"text/html","Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'"}});
  if(!env.TELEGRAM_BOT_TOKEN) return new Response("Bot token missing",{status:503});
  if(url.pathname==="/setup" && req.method==="POST") {
    if(!url.hostname.endsWith(".workers.dev")) return new Response("Use workers.dev URL",{status:400});
    const form=await req.formData();
    if(form.get("token")!==env.TELEGRAM_BOT_TOKEN) return new Response("Forbidden",{status:403});
    try { await telegram(env,"setWebhook",{url:url.origin+"/telegram",secret_token:await secret(env),allowed_updates:["message"]}); return new Response("Telegram baglandi. Botta /start yazin."); } catch {return new Response("Telegram connection failed",{status:502});}
  }
  if(url.pathname!=="/telegram" || req.method!=="POST") return new Response("Not found",{status:404});
  if(req.headers.get("X-Telegram-Bot-Api-Secret-Token")!==await secret(env))return new Response("Forbidden",{status:403});
  const m=(await req.json()).message;
  if(m?.chat&&!m.from?.is_bot&&/^\/(start|chatid)(?:@\w+)?(?:\s|$)/.test(m.text||"")) {
    const text=m.text.startsWith("/chatid")?"Grup ID: "+m.chat.id:"Dekont Shield AI aktif. Belge analizi henuz etkin degil.";
    try { await telegram(env,"sendMessage",{chat_id:m.chat.id,text,reply_parameters:{message_id:m.message_id}}); } catch {return new Response("Retry",{status:503});}
  }
  return new Response("ok");
}};