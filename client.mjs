import { sections, categories, references } from './config.mjs';

const $ = (id) => document.getElementById(id);
const nav = $('nav'), screen = $('screen'), dialog = $('dialog'), form = $('form');
let records = [], ready = false, editing = null, filter = '';
const h = (tag,text,cls) => {
  const node=document.createElement(tag);
  if (text!==undefined) node.textContent=text;
  if (cls) node.className=cls;
  return node;
};
const link = (label,path) => Object.assign(h('a',label),{href:'#'+path});
const button = (label,className,handler) => {
  const node=Object.assign(h('button',label,className),{type:'button'});
  node.addEventListener('click',handler);
  return node;
};
const money = (cents) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const date = (value) => value ? value.split('-').reverse().join('/') : '—';
const localDate = (offset=0) => {
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const value=new Date(day+'T12:00:00Z'); value.setUTCDate(value.getUTCDate()+offset);
  return value.toISOString().slice(0,10);
};
const route = () => Object.hasOwn(sections,location.hash.slice(1)) ? location.hash.slice(1) : 'painel';
const byType = (kind) => records.filter((row)=>row.kind===kind);
const find = (id) => records.find((row)=>row.id===id);
const sum = (rows) => rows.reduce((total,row)=>total+(row.amount ?? 0),0);
const remaining = (row) => row.amount-sum(byType('payment').filter((pay)=>pay.parent===row.id));
const recordName = (row) => {
  if (!row) return '—';
  return row.kind==='installment' ? [find(row.parent)?.name,row.name].filter(Boolean).join(' · ') : (row.name || row.category || date(row.date));
};
const installmentStatus = (row) => {
  const left=remaining(row);
  if (left<0) return 'Pago a mais';
  if (left===0) return 'Quitada';
  if (row.date<localDate()) return 'Vencida';
  return left<row.amount ? 'Parcial' : 'Em aberto';
};
const headers = (title,description,action) => {
  const node=h('header',undefined,'page-header');
  const intro=h('div'); intro.append(h('h1',title),h('p',description)); node.append(intro);
  if (action) node.append(action);
  return node;
};
async function api(path,method='GET',data) {
  const response=await fetch('/api/records'+path,{method,cache:'no-store',headers:data ? {'Content-Type':'application/json'} : {},body:data ? JSON.stringify(data) : undefined});
  if (response.status===401) throw new Error('Sua sessão expirou. Recarregue a página para entrar.');
  const payload=await response.json();
  if (!response.ok) throw new Error(payload.message || 'Não foi possível concluir a operação.');
  return payload;
}
async function refresh(showMessage=false) {
  try {
    records=await api('');
    ready=true;
    if (showMessage) $('message').textContent='Lançamentos atualizados.';
    render();
  } catch(error) {
    $('message').textContent=error.message;
    if (!ready) screen.replaceChildren(h('h1','Nosso casamento'),button('Tentar novamente','secondary',()=>refresh()));
  }
}
function metric(label,value) {
  const card=h('div',undefined,'card');
  card.append(h('p',label),h('strong',value));
  return card;
}
function table(columns,rows,actions) {
  const container=h('div',undefined,'scroll'), grid=h('table'), head=h('thead'), row=h('tr');
  columns.forEach(([,title])=>row.append(h('th',title)));
  if (actions) row.append(h('th','Ações'));
  head.append(row); grid.append(head);
  const body=h('tbody');
  for (const record of rows) {
    const tr=h('tr');
    columns.forEach(([value])=>{
      const td=h('td'), content=value(record);
      td.append(content); tr.append(td);
    });
    if (actions) {
      const td=h('td'), controls=h('div',undefined,'actions');
      controls.append(button('Editar','text-action',()=>openForm(record.kind,record)),button('Excluir','text-action danger',()=>remove(record)));
      td.append(controls);tr.append(td);
    }
    body.append(tr);
  }
  grid.append(body);container.append(grid);return container;
}
function panel(title) {
  const node=h('section',undefined,'panel');node.append(h('h2',title));return node;
}
function listPanel(title,rows,kind,empty,details) {
  const box=panel(title);
  if (!rows.length) {
    const p=h('p',empty+' ','empty');p.append(link('Abrir '+sections[kind].label.toLowerCase(),kind));box.append(p);return box;
  }
  const items=h('ul',undefined,'items');
  for (const item of rows.slice(0,5)) {
    const li=h('li');li.append(link(recordName(item),kind),h('span',details(item),'muted'));items.append(li);
  }
  box.append(items);return box;
}
function dashboard() {
  const budgets=byType('budget'), expenses=byType('expense'), installments=byType('installment'), tasks=byType('checklist');
  const due=installments.filter((row)=>remaining(row)>0);
  const overdue=due.filter((row)=>row.date<localDate());
  const upcoming=due.filter((row)=>row.date>=localDate() && row.date<=localDate(30));
  const totalOpen=(rows)=>rows.reduce((total,row)=>total+remaining(row),0);
  const sorted=(rows)=>rows.slice().sort((a,b)=>a.date.localeCompare(b.date));
  const appointments=sorted(byType('agenda').filter((row)=>row.date>=localDate() && !['Realizado','Cancelado'].includes(row.status)));
  const completed=tasks.filter((row)=>row.status==='Concluído').length;
  const metrics=h('div',undefined,'metrics');
  metrics.append(
    metric('Orçamento previsto',money(sum(budgets))),metric('Valor contratado',money(sum(expenses))),
    metric('Total pago',money(sum(byType('payment')))),metric('Saldo do orçamento',money(sum(budgets)-sum(expenses))),
    metric('Parcelas em aberto',money(totalOpen(due))),metric('Saldo vencido',money(totalOpen(overdue))),
    metric('Vence em 30 dias',money(totalOpen(upcoming))),metric('Checklist concluído',completed+' de '+tasks.length)
  );
  const blocks=h('div',undefined,'panels'), costs=panel('Orçamento por categoria'), side=h('div',undefined,'stack');
  const used=categories.filter((category)=>[...budgets,...expenses].some((row)=>row.category===category));
  if (used.length) {
    const rows=used.map((category)=>({category,budget:sum(budgets.filter((x)=>x.category===category)),spent:sum(expenses.filter((x)=>x.category===category))}));
    costs.append(table([[(x)=>x.category,'Categoria'],[(x)=>money(x.budget),'Previsto'],[(x)=>money(x.spent),'Contratado'],[(x)=>money(x.budget-x.spent),'Saldo']],rows));
  } else {
    const p=h('p','Defina os primeiros valores para começar. ','empty');p.append(link('Abrir orçamento','budget'));costs.append(p);
  }
  side.append(listPanel('Vencimentos',sorted([...overdue,...upcoming]),'installment','Nenhuma parcela vencida ou a vencer em 30 dias.',(row)=>date(row.date)+' · '+money(remaining(row))));
  side.append(listPanel('Próximos compromissos',appointments,'agenda','Nenhum compromisso futuro.',(row)=>date(row.date)+(row.time?' · '+row.time:'')));
  blocks.append(costs,side);
  screen.append(headers('Painel do casamento','Acompanhem orçamento, pagamentos e próximos compromissos.',button('Nova despesa','primary',()=>openForm('expense'))),metrics,blocks);
}
const notes = {
  budget:'Definam quanto pretendem gastar em cada categoria.',
  expense:'Registrem os gastos contratados e vinculem as parcelas depois.',
  installment:'Vinculem cada parcela a uma despesa. Para gasto à vista, criem uma parcela.',
  payment:'Lancem os pagamentos por parcela. Cada pagamento parcial tem seu próprio registro.',
  vendor:'Acompanhem contatos e negociações.',
  quote:'Comparem valores, condições e validade das propostas.',
  agenda:'Organizem reuniões, provas e entregas.',
  checklist:'Dividam as tarefas e acompanhem os prazos.'
};
function display(record,key,type) {
  const value=record[key];
  if (type==='money') return money(value || 0);
  if (type==='date') return date(value);
  if (references.includes(type)) return recordName(find(value));
  if (type==='url' && value) {
    const a=h('a','Abrir link');a.href=value;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  if (key==='status' && value) return h('span',value,'badge'+(['Concluído','Contratado','Realizado'].includes(value)?' done':''));
  return value || '—';
}
function register(kind) {
  const meta=sections[kind], rows=byType(kind);
  if (kind==='agenda'||kind==='installment') rows.sort((a,b)=>a.date.localeCompare(b.date));
  const area=h('div',undefined,'panel'), toolbar=h('div',undefined,'toolbar'), grid=h('div');
  const search=Object.assign(h('input'),{type:'search',placeholder:'Buscar lançamentos',value:filter});
  search.setAttribute('aria-label','Buscar lançamentos');
  const showRows=()=>{
    const needle=filter.trim().toLocaleLowerCase('pt-BR');
    const found=rows.filter((row)=>!needle || [...Object.values(row).filter((v)=>typeof v==='string'),recordName(find(row.parent)),recordName(find(row.vendor))].some((v)=>v.toLocaleLowerCase('pt-BR').includes(needle)));
    if (!found.length) {
      grid.replaceChildren(h('p',needle?'Nenhum resultado para esta busca.':'Nenhum lançamento nesta seção.','empty'));return;
    }
    const columns=meta.fields.filter(([key])=>key!=='note').map(([key,title,type])=>[(row)=>display(row,key,type),title]);
    if (kind==='installment') columns.push([(row)=>money(remaining(row)),'Saldo'],[(row)=>{const s=installmentStatus(row);return h('span',s,'badge'+(s==='Vencida'?' late':s==='Quitada'?' done':''));},'Situação']);
    grid.replaceChildren(table(columns,found,true));
  };
  search.addEventListener('input',()=>{filter=search.value;showRows();});
  toolbar.append(search,button('Atualizar','secondary',()=>refresh(true)));area.append(toolbar,grid);showRows();
  screen.append(headers(meta.label,notes[kind],button(meta.add,'primary',()=>openForm(kind))),area);
}
function render() {
  const active=route();
  nav.replaceChildren();
  for (const [kind,label,icon] of [['painel','Painel','⌂'],...Object.entries(sections).map(([key,value])=>[key,value.label,value.icon])]) {
    const a=link('',kind), symbol=h('span',icon);symbol.setAttribute('aria-hidden','true');a.append(symbol,label);
    if (active===kind) a.setAttribute('aria-current','page');
    nav.append(a);
  }
  if (!ready) return;
  screen.replaceChildren();
  if (active==='painel') dashboard(); else register(active);
}
function openForm(kind,row=null) {
  editing={kind,row};
  $('dialog-title').textContent=row?'Editar lançamento':sections[kind].add;
  $('form-error').textContent='';
  const area=$('fields');area.replaceChildren();
  let blocked=false;
  for (const [key,title,type,required] of sections[kind].fields) {
    const label=h('label',title+(required?' *':''));
    const options=type==='category'?categories:Array.isArray(type)?type:references.includes(type)?byType(type):null;
    let input;
    if (options) {
      input=h('select');input.append(new Option('Selecione',''));
      for (const option of options) input.append(typeof option==='string'?new Option(option,option):new Option(recordName(option),option.id));
      if (required && !options.length) {
        $('form-error').textContent='Cadastre um item em '+sections[type].label+' antes de continuar.';
        blocked=true;
      }
    } else if (type==='textarea') {
      input=h('textarea');label.classList.add('wide');
    } else {
      input=h('input');input.type=type==='money'?'text':type;
      if (type==='money') {input.inputMode='decimal';input.placeholder='0,00';input.pattern='[0-9]{1,9}([,.][0-9]{1,2})?';}
    }
    input.name=key;input.required=!!required;
    if (row?.[key]!==undefined) input.value=type==='money'?(row[key]/100).toFixed(2).replace('.',','):row[key];
    label.append(input);area.append(label);
  }
  $('save').disabled=blocked;
  dialog.showModal();
}
async function remove(row) {
  if (!confirm('Excluir este lançamento?')) return;
  try {
    await api('/'+row.id,'DELETE',{version:row.version});
    records=records.filter((item)=>item.id!==row.id);
    render();$('message').textContent='Lançamento excluído.';
  } catch(error) { $('message').textContent=error.message; }
}
form.addEventListener('submit',async(event)=>{
  event.preventDefault();$('save').disabled=true;$('form-error').textContent='';
  const {row,kind}=editing;
  const data={...Object.fromEntries(new FormData(form)),kind,version:row?.version};
  try {
    const saved=await api(row?'/'+row.id:'',row?'PUT':'POST',data);
    records=[saved,...records.filter((item)=>item.id!==saved.id)];
    dialog.close();render();$('message').textContent='Lançamento salvo.';
  } catch(error) { $('form-error').textContent=error.message; }
  finally { $('save').disabled=false; }
});
for (const control of ['close','cancel']) $(control).addEventListener('click',()=>dialog.close());
window.addEventListener('hashchange',()=>{filter='';$('message').textContent='';render();window.scrollTo(0,0);});
document.addEventListener('visibilitychange',()=>{if (!document.hidden && ready && !dialog.open) refresh();});
render();
refresh();
