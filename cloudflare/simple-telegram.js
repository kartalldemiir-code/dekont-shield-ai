// Minimal private Telegram/OpenAI bridge. No Queue or other bindings.
const ok = () => new Response('ok');
const isConfigured = e => Boolean(e.TELEGRAM_BOT_TOKEN && e.OPENAI_API_KEY && /^[A-Za-z0-9_-]{32,128}$/.test(e.WEBHOOK_SECRET || ''));
const allowed = (e,id) => (e.ALLOWED_CHAT_IDS || '').split(',').map(s=>s.trim()).includes(String(id));
async function tg(e,method,data) {
  const r = await fetch('https://api.telegram.org/bot'+e.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(4000)});
  const j = await r.json();
  if (!r.ok || !j.ok) throw Error('Telegram request failed');
  return j.result;
}
async function answer(e,m) {
  const send = text => tg(e,'sendMessage',{chat_id:m.chat.id,text:text.slice(0,3900),...(m.message_thread_id?{message_thread_id:m.message_thread_id}:{})});
  if (/^\/chatid(?:@\w+)?(?:\s|$)/.test(m.text||'')) { await send('Chat ID: '+m.chat.id); return; }
  if (!allowed(e,m.chat.id)) return;
  if (!m.text) { if(m.document||m.photo) await send('Bu basit sürüm yalnızca metin destekliyor.'); return; }
  if (/^\/start(?:@\w+)?(?:\s|$)/.test(m.text)) { await send('Yapay zekâ asistanı hazır. Mesajınızı yazın.'); return; }
  try {
    const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+e.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:e.OPENAI_MODEL||'gpt-5.4-mini',instructions:'Türkçe, açık ve kısa yanıt veren bir yapay zekâ asistanısın.',input:m.text.slice(0,8000),store:false,max_output_tokens:700,reasoning:{effort:'low'}}),signal:AbortSignal.timeout(19000)});
    if(!r.ok) throw Error('OpenAI request failed');
    const j=await r.json();
    const text=(j.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join('\n');
    if(!text) throw Error('Empty response');
    await send(text);
  } catch { await send('Yapay zekâ yanıtı alınamadı. API anahtarını, bakiyeyi ve model erişimini kontrol edin.'); }
}
export default {
  async fetch(req,e,ctx) {
    const u=new URL(req.url);
    if(u.pathname==='/health') return new Response(isConfigured(e)?'configured':'missing secrets');
    if(u.pathname==='/setup' && req.method==='GET') return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><h2>Telegram bağlantısı</h2><form method="post"><input type="password" name="secret" placeholder="WEBHOOK_SECRET" required><button>Bağla</button></form>',{headers:{'Content-Type':'text/html;charset=UTF-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"}});
    if(u.pathname==='/setup' && req.method==='POST') {
      if(!isConfigured(e)) return new Response('Missing secrets',{status:503});
      const f=await req.formData();
      if(f.get('secret')!==e.WEBHOOK_SECRET) return new Response('Forbidden',{status:403});
      if(!u.hostname.endsWith('.workers.dev')) return new Response('Use workers.dev',{status:400});
      try { await tg(e,'setWebhook',{url:u.origin+'/telegram',secret_token:e.WEBHOOK_SECRET,allowed_updates:['message']}); return new Response('Telegram webhook registered. Send /chatid, then set ALLOWED_CHAT_IDS.'); } catch {return new Response('Telegram connection failed',{status:502});}
    }
    if(u.pathname!=='/telegram'||req.method!=='POST') return new Response('Not found',{status:404});
    if(!isConfigured(e)||req.headers.get('X-Telegram-Bot-Api-Secret-Token')!==e.WEBHOOK_SECRET) return new Response('Forbidden',{status:403});
    let j; try{j=await req.json()}catch{return new Response('Bad request',{status:400})}
    if(j.message?.chat&&!j.message.from?.is_bot) ctx.waitUntil(answer(e,j.message).catch(()=>console.error('Message handling failed')));
    return ok();
  }
};
