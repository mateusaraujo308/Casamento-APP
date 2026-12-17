import { sections, categories, references } from './config.mjs';
import { page, style, client, config } from './assets.mjs';
import { handleAuth, signedIn } from './auth.mjs';

const json = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail = (message,status=400) => json({message}, status);
const assets = {
  '/': [page,'text/html;charset=utf-8'],
  '/style.css': [style,'text/css;charset=utf-8'],
  '/client.mjs': [client,'text/javascript;charset=utf-8'],
  '/config.mjs': [config,'text/javascript;charset=utf-8']
};
const columns = 'id,kind,data,related,version,updated_at';
const unpack = (row) => ({...JSON.parse(row.data), id:row.id, kind:row.kind, version:row.version});
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const uid = /^[a-f0-9-]{36}$/i;

async function validate(db,kind,input) {
  const data = {};
  let related = null;
  for (const [key,title,type,required] of sections[kind].fields) {
    const value = typeof input[key] === 'string' ? input[key].trim() : '';
    if (!value) {
      if (required) throw new Error('Preencha '+title+'.');
      continue;
    }
    let valid = value.length <= (type==='textarea' || type==='url' ? 1500 : 240);
    if (type==='money') {
      valid = /^\d{1,9}(?:[,.]\d{1,2})?$/.test(value);
      if (valid) data[key] = Math.round(Number(value.replace(',','.'))*100);
    } else if (type==='date') valid = valid && validDate(value);
    else if (type==='time') valid = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
    else if (type==='url') valid = valid && /^https?:\/\/[^\s]+$/i.test(value);
    else if (type==='email') valid = valid && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    else if (type==='category') valid = categories.includes(value);
    else if (Array.isArray(type)) valid = type.includes(value);
    else if (references.includes(type)) {
      valid = uid.test(value) && !!await db.prepare('SELECT 1 FROM records WHERE id=? AND kind=?').bind(value,type).first();
      if (valid) related = value;
    }
    if (!valid) throw new Error('Confira o campo '+title+'.');
    if (type!=='money') data[key] = value;
  }
  if (kind==='payment' && data.amount<=0) throw new Error('Informe um pagamento maior que zero.');
  return {data,related};
}

// Traz uma cópia de segurança para uma base vazia e preserva os vínculos.
// Um único INSERT grava tudo ou nada.
async function restore(request,db) {
  if (!request.headers.get('content-type')?.includes('application/json')) return fail('Formato inválido.',415);
  const body=await request.text();
  if (body.length>1500000) return fail('Arquivo muito grande.',413);
  let list;
  try { list=JSON.parse(body); } catch { return fail('O arquivo não é uma cópia de segurança válida.'); }
  if (!Array.isArray(list) || !list.length || list.length>5000) return fail('O arquivo não é uma cópia de segurança válida.');
  const kinds=new Map(list.map((row)=>[row?.id,row?.kind])), clean=[];
  if (kinds.size!==list.length) return fail('O arquivo tem lançamentos repetidos.');
  const local={prepare:()=>({bind:(id,kind)=>({first:async()=>kinds.get(id)===kind ? 1 : null})})};
  for (const row of list) {
    if (!row || !uid.test(row.id) || !Object.hasOwn(sections,row.kind)) return fail('O arquivo não é uma cópia de segurança válida.');
    const input=Object.fromEntries(sections[row.kind].fields.map(([key,,type])=>[key,type==='money' && Number.isSafeInteger(row[key]) ? (row[key]/100).toFixed(2) : row[key]]));
    try { clean.push({id:row.id,kind:row.kind,...await validate(local,row.kind,input)}); }
    catch(error) { return fail((sections[row.kind].label+': '+(row.name||row.category||row.date||'')).trim()+'. '+error.message); }
  }
  const result=await db.prepare("INSERT INTO records(id,kind,data,related) SELECT value->>'id',value->>'kind',value->'data',value->>'related' FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM records)").bind(JSON.stringify(clean)).run();
  return result.meta.changes ? json({count:clean.length},201) : fail('Já existem lançamentos aqui. A cópia só pode ser trazida para um painel vazio.',409);
}

async function api(request,db,path) {
  if (path==='/api/records' && request.method==='GET') {
    const {results} = await db.prepare('SELECT '+columns+' FROM records ORDER BY updated_at DESC, id').all();
    return json(results.map(unpack));
  }
  if (request.headers.get('origin')!==new URL(request.url).origin) return fail('Origem inválida.',403);
  if (path==='/api/restore' && request.method==='POST') return restore(request,db);
  const id = path.split('/')[3] || '';
  if (path!=='/api/records' && !(uid.test(id) && path==='/api/records/'+id)) return fail('Rota não encontrada.',404);
  const create = !id && request.method==='POST';
  const editing = !!id && request.method==='PUT';
  const deleting = !!id && request.method==='DELETE';
  if (!create && !editing && !deleting) return fail('Método inválido.',405);
  if (!request.headers.get('content-type')?.includes('application/json')) return fail('Formato inválido.',415);
  const body = await request.text();
  if (body.length>12000) return fail('Lançamento muito grande.',413);
  let input;
  try { input=JSON.parse(body); } catch { return fail('Dados inválidos.'); }
  if (!input || typeof input!=='object') return fail('Dados inválidos.');
  const current = id ? await db.prepare('SELECT '+columns+' FROM records WHERE id=?').bind(id).first() : null;
  if (id && (!current || current.version!==input.version)) return fail('Este item foi alterado. Atualize a lista e tente novamente.',409);
  try {
    if (deleting) {
      const result=await db.prepare('DELETE FROM records WHERE id=? AND version=?').bind(id,input.version).run();
      return result.meta.changes ? json({ok:true}) : fail('Este item foi alterado. Atualize a lista.',409);
    }
    const kind=current?.kind || input.kind;
    if (!Object.hasOwn(sections,kind)) return fail('Seção inválida.');
    let payload;
    try { payload=await validate(db,kind,input); } catch(error) { return fail(error.message); }
    const {data,related}=payload;
    if (create) {
      const key=crypto.randomUUID();
      await db.prepare('INSERT INTO records(id,kind,data,related) VALUES (?,?,?,?)').bind(key,kind,JSON.stringify(data),related).run();
      return json({...data,kind,id:key,version:1},201);
    }
    const result=await db.prepare("UPDATE records SET data=?,related=?,version=version+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND version=?").bind(JSON.stringify(data),related,id,input.version).run();
    return result.meta.changes ? json({...data,kind,id,version:input.version+1}) : fail('Este item foi alterado. Atualize a lista.',409);
  } catch (error) {
    if (/FOREIGN KEY/.test(error.message)) return fail('Há lançamentos vinculados. Confira os vínculos antes de continuar.',409);
    if (/UNIQUE/.test(error.message)) return fail('Já existe um orçamento para essa categoria.',409);
    throw error;
  }
}

export default {async fetch(request,env) {
  const path=new URL(request.url).pathname;
  try {
    if (['/login','/ativar','/sair'].includes(path)) return await handleAuth(request,env,path);
    if (path!=='/style.css' && !await signedIn(request,env.DB)) {
      if (path==='/' && request.method==='GET') return Response.redirect(new URL('/login',request.url),303);
      return fail('Entre para acessar o dashboard.',401);
    }
    if (path.startsWith('/api/')) return await api(request,env.DB,path);
    if (!Object.hasOwn(assets,path) || request.method!=='GET') return fail('Página não encontrada.',404);
    const [body,type]=assets[path];
    return new Response(body,{headers:{'Content-Type':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'"}});
  } catch(error) {
    console.error(error.message);
    return fail('Não foi possível acessar os registros. Tente novamente.',500);
  }
}};

