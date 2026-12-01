const securityHeaders = {
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
};
const loginCookie='__Host-wedding-session';
const maxAge=14*24*60*60;
const encoder=new TextEncoder();
const hex=(bytes)=>Array.from(bytes,(b)=>b.toString(16).padStart(2,'0')).join('');
const random=(length)=>hex(crypto.getRandomValues(new Uint8Array(length)));
const digest=async(value)=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))));
async function hashPassword(password,salt) {
  const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const result=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:100000},key,256);
  return hex(new Uint8Array(result));
}
function sameHash(a,b) {
  let result=a.length^b.length;
  for(let i=0;i<a.length;i++) result|=a.charCodeAt(i)^b.charCodeAt(i);
  return result===0;
}
const cookie=(value,seconds)=>loginCookie+'='+value+'; Path=/; Max-Age='+seconds+'; Secure; HttpOnly; SameSite=Lax';
const redirect=(location,setCookie)=>new Response(null,{status:303,headers:{...securityHeaders,Location:location,...(setCookie?{'Set-Cookie':setCookie}:{})}});
const sessionToken=(request)=>request.headers.get('cookie')?.split(';').map((part)=>part.trim()).find((part)=>part.startsWith(loginCookie+'='))?.slice(loginCookie.length+1);
function accountFromIdentity(request,env) {
  if(!request.headers.get('oai-authenticated-user-id')) return null;
  const email=request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  if(email && email===env.WEDDING_OWNER_EMAIL?.trim().toLowerCase()) return 'mateus';
  if(email && email===env.WEDDING_GUEST_EMAIL?.trim().toLowerCase()) return 'rayssa';
  return null;
}
export async function signedIn(request,db) {
  const token=sessionToken(request);
  if(!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  return !!await db.prepare('SELECT 1 FROM access_sessions WHERE token_hash=? AND expires_at>?').bind(await digest(token),Math.floor(Date.now()/1000)).first();
}
const page=(form,heading,description,message='',status=200)=>new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acesso · Nosso casamento</title><link rel="stylesheet" href="/style.css"></head><body class="access-page"><main class="access-card"><span class="mark" aria-hidden="true">❦</span><h1>${heading}</h1><p>${description}</p>${message?'<p class="error" role="alert">'+message+'</p>':''}${form}</main></body></html>`,{status,headers:{...securityHeaders,'Content-Type':'text/html;charset=utf-8'}});
const loginPage=(message,status)=>page('<form method="post" action="/login"><label>Usuário<input name="username" autocomplete="username" required maxlength="32" placeholder="mateus ou rayssa"></label><label>Senha<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label><button class="primary">Entrar</button></form><a href="/ativar">Primeiro acesso</a>','Nosso casamento','Entre para acessar o painel de vocês.',message,status);
const enrollPage=(account,message,status)=>page('<form method="post" action="/ativar"><label>Usuário<input name="username" autocomplete="username" readonly value="'+account+'"></label><label>Crie sua senha<input name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label><label>Confirme sua senha<input name="confirm" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label><button class="primary">Ativar conta</button></form><a href="/login">Voltar ao login</a>','Primeiro acesso','Escolha uma senha de pelo menos 12 caracteres.',message,status);
async function startSession(db,username){
  const token=random(32), now=Math.floor(Date.now()/1000);
  await db.batch([
    db.prepare('DELETE FROM access_sessions WHERE expires_at<=?').bind(now),
    db.prepare('INSERT INTO access_sessions(token_hash,username,expires_at) VALUES (?,?,?)').bind(await digest(token),username,now+maxAge)
  ]);
  return redirect('/',cookie(token,maxAge));
}
export async function handleAuth(request,env,path) {
  const db=env.DB;
  if(request.method==='GET' && path==='/login') return await signedIn(request,db)?redirect('/'):loginPage();
  if(request.method==='GET' && path==='/ativar'){
    const account=accountFromIdentity(request,env);
    if(!account) return page('<a class="primary access-link" href="/signin-with-chatgpt?return_to=%2Fativar">Confirmar identidade com ChatGPT</a><a href="/login">Voltar ao login</a>','Primeiro acesso','Confirme uma vez a conta do ChatGPT autorizada para criar sua senha.');
    if(await db.prepare('SELECT 1 FROM access_accounts WHERE username=?').bind(account).first()) return page('<a href="/login">Ir para o login</a>','Conta ativada','Entre com seu usuário e a senha que você escolheu.');
    return enrollPage(account);
  }
  if(request.method!=='POST' || request.headers.get('Origin')!==new URL(request.url).origin) return new Response('Solicitação inválida.',{status:403,headers:securityHeaders});
  if(path==='/sair'){
    const token=sessionToken(request);
    if(token && /^[a-f0-9]{64}$/.test(token)) await db.prepare('DELETE FROM access_sessions WHERE token_hash=?').bind(await digest(token)).run();
    return redirect('/login',cookie('',0));
  }
  const body=await request.text();
  if(body.length>1500 || !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return new Response('Formato inválido.',{status:400,headers:securityHeaders});
  const form=new URLSearchParams(body), password=form.get('password')||'';
  if(path==='/ativar'){
    const account=accountFromIdentity(request,env);
    if(!account) return redirect('/ativar');
    if(password.length<12 || password.length>128 || password!==form.get('confirm')) return enrollPage(account,'Confira se as senhas coincidem e têm pelo menos 12 caracteres.',400);
    const salt=random(24), hash=await hashPassword(password,salt);
    const result=await db.prepare('INSERT INTO access_accounts(username,salt,password_hash) VALUES (?,?,?) ON CONFLICT(username) DO NOTHING').bind(account,salt,hash).run();
    if(!result.meta.changes) return redirect('/login');
    return startSession(db,account);
  }
  const username=(form.get('username')||'').trim().toLowerCase();
  if(!['mateus','rayssa'].includes(username) || !password || password.length>128) return loginPage('Usuário ou senha inválidos.',401);
  const current=Math.floor(Date.now()/1000);
  const window=Math.floor(current/600);
  const attempt=await db.prepare('INSERT INTO access_attempts(username,window,attempts) VALUES (?,?,1) ON CONFLICT(username) DO UPDATE SET window=excluded.window, attempts=CASE WHEN access_attempts.window=excluded.window THEN access_attempts.attempts+1 ELSE 1 END WHERE access_attempts.window<>excluded.window OR access_attempts.attempts<15 RETURNING attempts').bind(username,window).first();
  if(!attempt) return loginPage('Muitas tentativas. Aguarde alguns minutos e tente novamente.',429);
  const record=await db.prepare('SELECT salt,password_hash FROM access_accounts WHERE username=?').bind(username).first();
  const calculated=await hashPassword(password,record?.salt||'0'.repeat(48));
  if(!sameHash(calculated,record?.password_hash||'0'.repeat(64))) return loginPage('Usuário ou senha inválidos. Se for seu primeiro acesso, ative a conta.',401);
  await db.prepare('DELETE FROM access_attempts WHERE username=? AND window=?').bind(username,window).run();
  return startSession(db,username);
}

