import { sections, categories, references } from './config.mjs';

const $ = (id) => document.getElementById(id);
const nav = $('nav'), screen = $('screen'), dialog = $('dialog'), form = $('form');
let records = [], ready = false, editing = null, filter = '', view = '';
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
const addMonths = (day,count) => {
  const [y,m,d]=day.split('-').map(Number), last=new Date(Date.UTC(y,m+count,0)).getUTCDate();
  return new Date(Date.UTC(y,m-1+count,Math.min(d,last))).toISOString().slice(0,10);
};
const daysUntil = (day) => Math.round((Date.parse(day)-Date.parse(localDate()))/86400000);
const monthLabel = (key) => new Intl.DateTimeFormat('pt-BR',{month:'short',timeZone:'UTC'}).format(new Date(key+'-01')).replace('.','')+'/'+key.slice(2,4);
const plural = (count,one,many) => count+' '+(count===1?one:many);
const moneyInput = (cents) => new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100);
// Aceita 1500, 1500,50, 1.500,50 e R$ 1.500,50. Devolve centavos ou null.
const parseMoney = (text) => {
  let value=String(text).replace(/R\$|\s/g,'');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(value)) value=value.replace(/\./g,'');
  return /^\d{1,9}([,.]\d{1,2})?$/.test(value) ? Math.round(Number(value.replace(',','.'))*100) : null;
};
const route = () => Object.hasOwn(sections,location.hash.slice(1)) ? location.hash.slice(1) : 'painel';
const byType = (kind) => records.filter((row)=>row.kind===kind);
const find = (id) => records.find((row)=>row.id===id);
const sum = (rows) => rows.reduce((total,row)=>total+(row.amount ?? 0),0);
const remaining = (row) => row.amount-sum(byType('payment').filter((pay)=>pay.parent===row.id));
const installmentsOf = (expense) => byType('installment').filter((row)=>row.parent===expense.id);
const paidOn = (expense) => installmentsOf(expense).reduce((total,row)=>total+row.amount-remaining(row),0);
const unplanned = (expense) => expense.amount-sum(installmentsOf(expense));
const taskLate = (row) => row.status!=='Concluído' && !!row.date && row.date<localDate();
const weddingDay = () => byType('agenda').filter((row)=>row.event==='Dia do casamento' && row.status!=='Cancelado').sort((a,b)=>a.date.localeCompare(b.date))[0];
// O servidor recebe todos os campos como texto, inclusive os valores.
const asInput = (row,changes={}) => {
  const data={version:row.version};
  for (const [key,,type] of sections[row.kind].fields) if (row[key]!==undefined) data[key]=type==='money'?(row[key]/100).toFixed(2):row[key];
  return {...data,...changes};
};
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
    const latest=await api(''), changed=!ready || JSON.stringify(latest)!==JSON.stringify(records);
    records=latest;ready=true;
    if (showMessage) $('message').textContent='Lançamentos atualizados.';
    if (changed || showMessage) render();
  } catch(error) {
    $('message').textContent=error.message;
    if (!ready) screen.replaceChildren(h('h1','Nosso casamento'),button('Tentar novamente','secondary',()=>refresh()));
  }
}
function table(columns,rows,actions) {
  const container=h('div',undefined,'scroll'), grid=h('table'), head=h('thead'), row=h('tr');
  columns.forEach(([,title])=>row.append(h('th',title)));
  if (actions) row.append(h('th','Ações'));
  head.append(row); grid.append(head);
  const body=h('tbody');
  for (const record of rows) {
    const tr=h('tr');
    columns.forEach(([value,title])=>{
      const td=h('td'), content=value(record);td.dataset.label=title;
      td.append(content); tr.append(td);
    });
    if (actions) {
      const td=h('td'), controls=h('div',undefined,'actions');
      if (typeof actions==='function') controls.append(...actions(record));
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
function countdown() {
  const wedding=weddingDay(), box=h('section',undefined,'countdown');
  if (!wedding) {
    const text=h('div');text.append(h('strong','Quando é o grande dia?'),h('p','Com a data definida, o painel mostra a contagem regressiva.'));
    box.append(text,button('Definir a data','primary',()=>openForm('agenda',null,{name:'Nosso casamento',event:'Dia do casamento',status:'Confirmado'})));
    return box;
  }
  const days=daysUntil(wedding.date), text=h('div');
  const full=new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(wedding.date));
  text.append(h('strong',days>1?'Faltam '+days+' dias':days===1?'É amanhã!':days===0?'É hoje!':'Casados há '+plural(-days,'dia','dias')),h('p',[full,wedding.time,wedding.location].filter(Boolean).join(' · ')));
  box.append(text,button('Alterar','secondary',()=>openForm('agenda',wedding)));
  return box;
}
function meter(total,paid,contracted) {
  const bar=h('div',undefined,'meter'), scale=Math.max(total,contracted,paid,1);
  const part=(cls,value)=>{if (value<=0) return;const piece=h('span',undefined,cls);piece.style.width=value/scale*100+'%';bar.append(piece);};
  part('paid',paid);part('contracted',contracted-paid);
  bar.setAttribute('aria-hidden','true');
  return bar;
}
function legend() {
  const box=h('p',undefined,'legend');
  for (const [cls,text] of [['paid','Pago'],['contracted','Contratado, a pagar'],['free','Previsto e ainda livre']]) {const item=h('span');item.append(h('i',undefined,cls),text);box.append(item);}
  return box;
}
function overview(planned,contracted,paid) {
  const box=panel('Como está o orçamento'), figures=h('div',undefined,'figures'), free=planned-contracted;
  const list=[['Previsto',planned],['Contratado',contracted],['Pago',paid],['Falta pagar',contracted-paid]];
  if (planned) list.push([free<0?'Acima do previsto':'Ainda livre',Math.abs(free),free<0]);
  for (const [label,value,bad] of list) {
    const item=h('div');item.append(h('p',label),h('strong',money(value),bad?'danger':undefined));figures.append(item);
  }
  box.append(figures,meter(planned,paid,contracted),legend());
  return box;
}
function attention() {
  const today=localDate(), list=[], add=(level,title,detail,action)=>list.push({level,title,detail,action});
  const open=byType('installment').filter((row)=>remaining(row)>0).sort((a,b)=>a.date.localeCompare(b.date));
  const pay=(row)=>button('Pagar','secondary',()=>payForm(row));
  for (const row of open.filter((x)=>x.date<today)) add('Vencida',recordName(row),money(remaining(row))+' · venceu em '+date(row.date),pay(row));
  for (const row of open.filter((x)=>x.date>=today && x.date<=localDate(7))) add('Esta semana',recordName(row),money(remaining(row))+' · '+(row.date===today?'vence hoje':'vence em '+date(row.date)),pay(row));
  for (const row of byType('checklist').filter(taskLate)) add('Atrasada',row.name,'Tarefa com prazo em '+date(row.date)+(row.owner?' · '+row.owner:''),button('Concluir','secondary',()=>setTask(row,'Concluído')));
  for (const category of categories) {
    const budget=byType('budget').filter((x)=>x.category===category), spent=sum(byType('expense').filter((x)=>x.category===category));
    if (budget.length && spent>sum(budget)) add('Acima',category,money(spent-sum(budget))+' acima do previsto',link('Ver despesas','expense'));
  }
  for (const row of byType('expense')) {
    const left=unplanned(row);
    if (left>0) add('Sem parcela',row.name,money(left)+' ainda sem vencimento definido',button('Parcelar','secondary',()=>splitForm(row)));
    if (left<0) add('Conferir',row.name,'As parcelas somam '+money(-left)+' a mais que o contrato',link('Ver parcelas','installment'));
  }
  for (const row of byType('quote').filter((x)=>x.expires && x.expires>=today && x.expires<=localDate(7) && !['Escolhida','Descartada'].includes(x.status))) add('Cotação',row.name,money(row.amount)+' · válida até '+date(row.expires),link('Comparar','quote'));
  const box=panel('Precisa de atenção');
  if (!list.length) {box.append(h('p','Tudo em dia. Nada vencido ou pendente por aqui.','empty'));return box;}
  const items=h('ul',undefined,'alerts'), show=(rows)=>items.replaceChildren(...rows.map(({level,title,detail,action})=>{
    const li=h('li'), text=h('div');text.append(h('strong',title),h('p',detail,'muted'));
    li.append(h('span',level,'badge'+(['Vencida','Atrasada','Acima'].includes(level)?' late':'')),text,action);return li;
  }));
  show(list.slice(0,6));box.append(items);
  if (list.length>6) {const more=button('Ver todos os '+list.length,'text-action',()=>{show(list);more.remove();});box.append(more);}
  return box;
}
function categoryPanel(budgets,expenses) {
  const box=panel('Orçamento por categoria'), used=categories.filter((category)=>[...budgets,...expenses].some((row)=>row.category===category));
  if (!used.length) {const p=h('p','Defina os primeiros valores para começar. ','empty');p.append(link('Abrir orçamento','budget'));box.append(p);return box;}
  const items=h('ul',undefined,'categories');
  for (const category of used) {
    const own=expenses.filter((x)=>x.category===category), planned=sum(budgets.filter((x)=>x.category===category)), contracted=sum(own), paid=own.reduce((total,row)=>total+paidOn(row),0), free=planned-contracted;
    const li=h('li'), top=h('div',undefined,'row');
    top.append(h('strong',category),planned?h('span',free<0?money(-free)+' acima':money(free)+' livre',free<0?'danger':'muted'):h('span','Sem valor previsto','muted'));
    li.append(top,meter(planned,paid,contracted),h('p','Previsto '+money(planned)+' · Contratado '+money(contracted)+' · Pago '+money(paid),'muted small'));
    items.append(li);
  }
  box.append(items);return box;
}
function monthsPanel() {
  const box=panel('Quanto vence por mês'), open=byType('installment').filter((row)=>remaining(row)>0), current=localDate().slice(0,7);
  if (!open.length) {const p=h('p','Nenhuma parcela em aberto. ','empty');p.append(link('Abrir parcelas','installment'));box.append(p);return box;}
  const total=(rows)=>rows.reduce((value,row)=>value+remaining(row),0), late=open.filter((row)=>row.date<localDate()), next=open.filter((row)=>row.date>=localDate());
  const last=next.map((row)=>row.date.slice(0,7)).sort().at(-1)||current, bars=[];
  if (late.length) bars.push(['Vencidas',total(late),true]);
  for (let i=0,key=current;i<12 && key<=last;i++,key=addMonths(current+'-01',i).slice(0,7)) bars.push([monthLabel(key),total(next.filter((row)=>row.date.slice(0,7)===key))]);
  const limit=addMonths(current+'-01',11).slice(0,7), later=next.filter((row)=>row.date.slice(0,7)>limit), top=Math.max(...bars.map(([,value])=>value),1);
  const chart=h('ol',undefined,'months');
  for (const [label,value,bad] of bars) {
    const li=h('li'), bar=h('i',undefined,bad?'late':undefined);bar.style.width=value/top*100+'%';
    const track=h('span',undefined,'track');track.append(bar);track.setAttribute('aria-hidden','true');
    li.append(h('span',label),track,h('strong',value?money(value):'—'));chart.append(li);
  }
  box.append(chart);
  if (later.length) box.append(h('p','Depois disso: '+money(total(later))+'.','muted small'));
  return box;
}
function tasksPanel() {
  const tasks=byType('checklist'), done=tasks.filter((row)=>row.status==='Concluído').length, box=panel('Checklist');
  if (!tasks.length) {const p=h('p','Nenhuma tarefa cadastrada. ','empty');p.append(link('Abrir checklist','checklist'));box.append(p);return box;}
  box.append(h('p',done+' de '+plural(tasks.length,'tarefa concluída','tarefas concluídas'),'muted'),meter(tasks.length,done,done));
  const items=h('ul',undefined,'items');
  for (const row of sortTasks(tasks.filter((x)=>x.status!=='Concluído')).slice(0,5)) {
    const li=h('li'), text=h('div');text.append(h('span',row.name),h('p',[row.date?'até '+date(row.date):'sem prazo',row.owner].filter(Boolean).join(' · '),'muted small'+(taskLate(row)?' danger':'')));
    li.append(text,button('Concluir','text-action',()=>setTask(row,'Concluído')));items.append(li);
  }
  box.append(items,link('Ver todas','checklist'));return box;
}
function backup() {
  const url=URL.createObjectURL(new Blob([JSON.stringify(records)],{type:'application/json'}));
  Object.assign(h('a'),{href:url,download:'casamento-copia-de-seguranca-'+localDate()+'.json'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function backupPanel() {
  const box=panel('Cópia de segurança');
  if (records.length) {
    box.append(h('p','Guarde uma cópia de todos os lançamentos no seu computador.','muted'),button('Baixar cópia','secondary',backup));
    return box;
  }
  const input=Object.assign(h('input'),{type:'file',accept:'.json,.txt,application/json'});
  input.setAttribute('aria-label','Arquivo da cópia de segurança');
  input.addEventListener('change',async()=>{
    const file=input.files[0];if (!file) return;
    $('message').textContent='Trazendo os lançamentos…';
    try {
      const response=await fetch('/api/restore',{method:'POST',headers:{'Content-Type':'application/json'},body:await file.text()}), result=await response.json();
      if (!response.ok) throw new Error(result.message);
      await refresh();$('message').textContent=plural(result.count,'lançamento trazido.','lançamentos trazidos.');
    } catch(error) { $('message').textContent=error.message;input.value=''; }
  });
  box.append(h('p','Este painel está vazio. Se vocês têm uma cópia do painel anterior, escolham o arquivo para trazer tudo.','muted'),input);
  return box;
}
function dashboard() {
  const budgets=byType('budget'), expenses=byType('expense');
  const appointments=byType('agenda').filter((row)=>row.date>=localDate() && row.event!=='Dia do casamento' && !['Realizado','Cancelado'].includes(row.status)).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')));
  const left=h('div',undefined,'stack'), right=h('div',undefined,'stack'), blocks=h('div',undefined,'panels');
  left.append(attention(),categoryPanel(budgets,expenses));
  right.append(monthsPanel(),listPanel('Próximos compromissos',appointments,'agenda','Nenhum compromisso futuro.',(row)=>date(row.date)+(row.time?' · '+row.time:'')),tasksPanel(),backupPanel());
  blocks.append(left,right);
  screen.append(headers('Painel do casamento','Acompanhem orçamento, pagamentos e próximos compromissos.',button('Nova despesa','primary',()=>openForm('expense'))),countdown(),overview(sum(budgets),sum(expenses),sum(byType('payment'))),blocks);
}
const priorityOrder = ['Alta','Média','Baixa'];
const sortTasks = (rows) => rows.slice().sort((a,b)=>(a.status==='Concluído')-(b.status==='Concluído') || (a.date||'9999').localeCompare(b.date||'9999') || priorityOrder.indexOf(a.priority)-priorityOrder.indexOf(b.priority));
const payForm = (row) => openForm('payment',null,{parent:row.id,date:localDate(),amount:remaining(row)});
async function update(row,changes,message) {
  try {
    const saved=await api('/'+row.id,'PUT',asInput(row,changes));
    records=records.map((item)=>item.id===saved.id?saved:item);render();$('message').textContent=message;return true;
  } catch(error) { $('message').textContent=error.message; return false; }
}
const setTask = (row,status) => update(row,{status},status==='Concluído'?'Tarefa concluída.':'Tarefa reaberta.');
// Divide sem perder centavos: a última parcela recebe a diferença.
const splitAmount = (total,count) => Array.from({length:count},(_,i)=>i===count-1?total-Math.floor(total/count)*(count-1):Math.floor(total/count));
function splitForm(expense) {
  const plan=(data)=>{
    const amount=parseMoney(data.amount), count=Number(data.count);
    if (!amount) throw new Error('Digite o valor como 1.500,00.');
    if (!Number.isInteger(count) || count<1 || count>36) throw new Error('Informe de 1 a 36 parcelas.');
    if (amount>unplanned(expense)) throw new Error('O valor passa dos '+money(unplanned(expense))+' que faltam parcelar.');
    if (amount<count) throw new Error('O valor é pequeno para essa quantidade de parcelas.');
    if (!data.date) throw new Error('Informe o primeiro vencimento.');
    return splitAmount(amount,count).map((value,i)=>({kind:'installment',parent:expense.id,name:count===1?'Parcela única':'Parcela '+(i+1)+' de '+count,date:addMonths(data.date,i),amount:(value/100).toFixed(2)}));
  };
  showForm({title:'Parcelar '+expense.name,save:'Criar parcelas',fields:[['amount','Valor a parcelar','money',true],['count','Número de parcelas','number',true],['date','Primeiro vencimento','date',true]],defaults:{amount:unplanned(expense),count:'1',date:localDate(30)},
    preview:(data)=>{const rows=plan(data);return rows.length===1?'Uma parcela de '+money(parseMoney(data.amount))+' em '+date(rows[0].date)+'.':rows.length+' parcelas mensais de '+money(Number(rows[0].amount)*100)+(rows.at(-1).amount!==rows[0].amount?' (a última de '+money(Number(rows.at(-1).amount)*100)+')':'')+', de '+date(rows[0].date)+' a '+date(rows.at(-1).date)+'.';},
    submit:async(data)=>{
      const rows=plan(data);let created=0;
      try { for (const row of rows) {const saved=await api('','POST',row);records=[saved,...records];created++;} }
      catch(error) { if (!created) throw error;render();return 'Só '+created+' de '+rows.length+' parcelas foram criadas: '+error.message+' Use Parcelar de novo para o valor que falta.'; }
      return plural(created,'parcela criada.','parcelas criadas.');
    }});
}
function hireForm(quote) {
  openForm('expense',null,{name:quote.name,category:quote.category,vendor:quote.vendor,amount:quote.amount,date:localDate(),note:quote.note},async()=>{
    const saved=await api('/'+quote.id,'PUT',asInput(quote,{status:'Escolhida'}));
    records=records.map((item)=>item.id===saved.id?saved:item);
    return 'Despesa criada e cotação marcada como escolhida.';
  });
}
const notes = {
  budget:'Definam quanto pretendem gastar em cada categoria.',
  expense:'Cadastrem a despesa e usem Mês a mês para informar valores e vencimentos diferentes.',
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
const views = {
  installment:[['','Em aberto',(row)=>remaining(row)>0],['late','Vencidas',(row)=>installmentStatus(row)==='Vencida'],['done','Quitadas',(row)=>remaining(row)<=0],['all','Todas',()=>true]],
  checklist:[['','Pendentes',(row)=>row.status!=='Concluído'],['done','Concluídas',(row)=>row.status==='Concluído'],['all','Todas',()=>true]],
  agenda:[['','Próximos',(row)=>row.date>=localDate() && !['Realizado','Cancelado'].includes(row.status)],['past','Anteriores',(row)=>row.date<localDate() || ['Realizado','Cancelado'].includes(row.status)],['all','Todos',()=>true]],
  quote:[['','Em avaliação',(row)=>!['Escolhida','Descartada'].includes(row.status)],['done','Escolhidas',(row)=>row.status==='Escolhida'],['all','Todas',()=>true]]
};
const spentOn = (category) => sum(byType('expense').filter((row)=>row.category===category));
const cheapest = (row) => {
  const same=byType('quote').filter((x)=>x.category===row.category && x.amount>0 && x.status!=='Descartada');
  return same.length>1 && same.includes(row) && row.amount===Math.min(...same.map((x)=>x.amount));
};
const extraColumns = {
  budget:[[(row)=>money(spentOn(row.category)),'Contratado'],[(row)=>h('span',money(row.amount-spentOn(row.category)),row.amount<spentOn(row.category)?'danger':undefined),'Saldo']],
  expense:[[(row)=>money(paidOn(row)),'Pago'],[(row)=>money(row.amount-paidOn(row)),'Falta pagar'],[(row)=>{const left=unplanned(row);return h('span',left>0?'Faltam '+money(left):left<0?'Parcelas a mais':'Parcelada','badge'+(left<0?' late':left?'':' done'));},'Parcelas']],
  installment:[[(row)=>money(remaining(row)),'Saldo'],[(row)=>{const s=installmentStatus(row);return h('span',s,'badge'+(['Vencida','Pago a mais'].includes(s)?' late':s==='Quitada'?' done':''));},'Situação']],
  quote:[[(row)=>cheapest(row)?h('span','Menor da categoria','badge done'):'—','Comparação']],
  checklist:[[(row)=>taskLate(row)?h('span','Atrasada','badge late'):'—','Alerta']]
};
const rowActions = {
  expense:(row)=>unplanned(row)>0?[button('Mês a mês','text-action strong',()=>monthlyForm(row)),button('Parcelar','text-action strong',()=>splitForm(row))]:[],
  installment:(row)=>remaining(row)>0?[button('Pagar','text-action strong',()=>payForm(row))]:[],
  quote:(row)=>['Escolhida','Descartada'].includes(row.status)?[]:[button('Contratar','text-action strong',()=>hireForm(row))],
  checklist:(row)=>row.status==='Concluído'?[button('Reabrir','text-action',()=>setTask(row,'A fazer'))]:[button('Concluir','text-action strong',()=>setTask(row,'Concluído'))]
};
const plain = (value) => value instanceof Node ? (value.href && value.textContent==='Abrir link'?value.href:value.textContent) : String(value);
function exportRows(kind,columns,rows) {
  const cell=(value)=>{const text=value==='—'?'':value.replace(/ /g,' ');return '"'+(/^[=+\-@\t]/.test(text)&&!/^-?R\$/.test(text)&&!/^\+[\d\s()-]+$/.test(text)?"'":'')+text.replace(/"/g,'""')+'"';};
  const lines=[columns.map(([,title])=>cell(title)),...rows.map((row)=>columns.map(([value])=>cell(plain(value(row)))))];
  const url=URL.createObjectURL(new Blob(['﻿'+lines.map((line)=>line.join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  Object.assign(h('a'),{href:url,download:'casamento-'+sections[kind].label.toLowerCase().normalize('NFD').replace(/[^a-z]/g,'')+'-'+localDate()+'.csv'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function monthlyPlan(expense, entries) {
  const rows=[];
  for(const [i,entry] of entries.entries()){
    const cents=parseMoney(entry.amount);
    if(!entry.date || !cents) throw new Error('Confira a data e o valor da linha '+(i+1)+'.');
    rows.push({kind:'installment',parent:expense.id,date:entry.date,
      name:'Parcela de '+date(entry.date),amount:(cents/100).toFixed(2)});
  }
  const total=entries.reduce((n,item)=>n+parseMoney(item.amount),0);
  const left=unplanned(expense)-total;
  if(left<0) throw new Error('O total ultrapassa o saldo em '+money(-left)+'.');
  return {rows,total,left};
}
function monthlyForm(expense){
  const area=$('fields'), list=h('div',undefined,'wide'), summary=h('p',undefined,'wide');
  const entries=[];
  editing={monthly:true,fields:[],submit:saveMonths};
  $('dialog-title').textContent='Mês a mês · '+expense.name;
  $('form-error').textContent='';
  if($('form-preview')) $('form-preview').textContent='';
  $('save').textContent='Salvar parcelas';
  const add=button('+ Adicionar mês','secondary wide',()=>appendMonth());
  area.replaceChildren(h('p','Disponível para parcelar: '+money(unplanned(expense)),'wide'),list,add,summary);
  summary.setAttribute('aria-live','polite');
  function read(){return entries.map(e=>({date:e.day.value,amount:e.value.value}));}
  function updateSummary(){
    const total=read().reduce((n,item)=>n+(parseMoney(item.amount)||0),0);
    const left=unplanned(expense)-total;
    summary.textContent='Total: '+money(total)+(left<0?' · Excedente: '+money(-left):' · A distribuir: '+money(left));
    $('save').disabled=left<0;
    entries.forEach(e=>e.remove.disabled=entries.length===1);
  }
  let anchor;
  function appendMonth(){
    const last=entries.at(-1)?.day.value;
    if(last) anchor=Math.max(anchor,Number(last.slice(-2)));
    const base=last||localDate();
    const d=new Date(base+'T12:00:00Z');
    if(last){
      d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+2);d.setUTCDate(0);
      d.setUTCDate(Math.min(anchor,d.getUTCDate()));
    }else anchor=d.getUTCDate();
    const line=h('div',undefined,'toolbar');
    line.style.display='flex';line.style.flexWrap='wrap';
    line.style.gap='10px';line.style.alignItems='end';
    const day=Object.assign(h('input'),{type:'date',required:true,value:d.toISOString().slice(0,10)});
    const value=Object.assign(h('input'),{type:'text',required:true,inputMode:'decimal',placeholder:'0,00'});
    const due=h('label','Vencimento'), price=h('label','Valor (R$)');
    due.style.flex='1 1 145px';price.style.flex='1 1 115px';
    due.append(day);price.append(value);
    const remove=button('Remover','text-action danger',()=>{
      entries.splice(entries.indexOf(item),1);line.remove();updateSummary();
    });
    const item={day,value,remove};
    day.addEventListener('change',()=>{if(day.value) anchor=Number(day.value.slice(-2));});
    value.addEventListener('input',updateSummary);
    entries.push(item);line.append(due,price,remove);list.append(line);updateSummary();
    if(dialog.open)value.focus();
  }
  async function saveMonths(){
    const {rows}=monthlyPlan(expense,read());
    let created=0;
    area.inert=true;
    try{
      for(const row of rows){
        const saved=await api('','POST',row);
        records=[saved,...records];created++;
      }
    }catch(error){
      if(!created)throw error;
      return created+' de '+rows.length+' parcelas salvas. Confira as parcelas antes de continuar. '+error.message;
    }finally{area.inert=false;}
    return created===1?'Parcela salva.':created+' parcelas salvas.';
  }
  appendMonth();dialog.showModal();
}

function register(kind) {
  const meta=sections[kind];let rows=byType(kind);
  if (kind==='agenda'||kind==='installment') rows.sort((a,b)=>a.date.localeCompare(b.date));
  if (kind==='payment') rows.sort((a,b)=>b.date.localeCompare(a.date));
  if (kind==='checklist') rows=sortTasks(rows);
  if (kind==='quote') rows.sort((a,b)=>categories.indexOf(a.category)-categories.indexOf(b.category) || a.amount-b.amount);
  const area=h('div',undefined,'panel'), toolbar=h('div',undefined,'toolbar'), grid=h('div'), total=h('p',undefined,'muted total');
  const search=Object.assign(h('input'),{type:'search',placeholder:'Buscar lançamentos',value:filter});
  search.setAttribute('aria-label','Buscar lançamentos');
  const fields=meta.fields.filter(([key])=>key!=='event');
  const columns=[...fields.filter(([key])=>key!=='note').map(([key,title,type])=>[(row)=>display(row,key,type),title]),...(extraColumns[kind]||[])];
  let found=[];
  const showRows=()=>{
    const needle=filter.trim().toLocaleLowerCase('pt-BR'), option=views[kind]?.find(([id])=>id===view);
    found=rows.filter((row)=>(!option || option[2](row)) && (!needle || [...Object.values(row).filter((v)=>typeof v==='string'),recordName(find(row.parent)),recordName(find(row.vendor))].some((v)=>v.toLocaleLowerCase('pt-BR').includes(needle))));
    const value=kind==='installment' && view!=='done' && view!=='all' ? found.reduce((all,row)=>all+remaining(row),0) : sum(found);
    total.textContent=plural(found.length,'lançamento','lançamentos')+(['budget','expense','installment','payment'].includes(kind)?' · '+money(value)+(kind==='installment' && (view===''||view==='late')?' em aberto':''):'');
    if (!found.length) {
      grid.replaceChildren(h('p',needle?'Nenhum resultado para esta busca.':rows.length?'Nada nesta lista. Veja em “'+views[kind].at(-1)[1]+'”.':'Nenhum lançamento nesta seção.','empty'));return;
    }
    grid.replaceChildren(table(columns,found,rowActions[kind]||true));
  };
  search.addEventListener('input',()=>{filter=search.value;showRows();});
  toolbar.append(search,button('Atualizar','secondary',()=>refresh(true)),button('Baixar planilha','secondary',()=>exportRows(kind,[...columns,[(row)=>row.note||'—','Observações']],found)));
  if (views[kind]) {
    const tabs=h('div',undefined,'tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Lançamentos mostrados');
    for (const [id,label,test] of views[kind]) {
      const tab=button(label+' ('+rows.filter(test).length+')','tab',()=>{view=id;for (const other of tabs.children) other.setAttribute('aria-pressed',String(other===tab));showRows();});
      tab.setAttribute('aria-pressed',String(view===id));tabs.append(tab);
    }
    area.append(tabs);
  }
  area.append(toolbar,total,grid);showRows();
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
function openForm(kind,row=null,defaults={},after) {
  const meta=sections[kind];
  showForm({kind,title:row?'Editar lançamento':meta.add,save:'Salvar lançamento',fields:meta.fields,defaults:row||defaults,submit:async(data)=>{
    if (kind==='payment') {
      const parcel=find(data.parent), limit=parcel?remaining(parcel)+(row?.parent===parcel.id?row.amount:0):0, value=Math.round(Number(data.amount)*100);
      if (parcel && value>limit && !confirm('O pagamento é '+money(value-limit)+' maior que o saldo da parcela. Salvar assim mesmo?')) return false;
    }
    const saved=await api(row?'/'+row.id:'',row?'PUT':'POST',{...data,kind,version:row?.version});
    records=[saved,...records.filter((item)=>item.id!==saved.id)];
    if (!after) return 'Lançamento salvo.';
    try { return await after(saved); } catch(error) { return 'Lançamento salvo, mas a cotação não foi atualizada: '+error.message; }
  }});
}
// Nos pagamentos, as parcelas em aberto vêm primeiro e mostram o saldo.
const optionRows = (type,kind) => kind!=='payment'||type!=='installment' ? byType(type).map((row)=>[recordName(row),row.id]) :
  byType(type).sort((a,b)=>(remaining(a)<=0)-(remaining(b)<=0) || a.date.localeCompare(b.date)).map((row)=>[recordName(row)+' · '+date(row.date)+' · '+(remaining(row)>0?'saldo '+money(remaining(row)):'quitada'),row.id]);
function showForm(config) {
  const {kind,title,save,fields,defaults={}}=config;
  editing=config;
  $('dialog-title').textContent=title;$('save').textContent=save;
  $('form-error').textContent='';$('form-preview').textContent='';
  const area=$('fields');area.replaceChildren();
  let blocked=false;
  for (const [key,name,type,required] of fields) {
    const label=h('label',name+(required?' *':''));
    const options=type==='category'?categories.map((x)=>[x,x]):Array.isArray(type)?type.map((x)=>[x,x]):references.includes(type)?optionRows(type,kind):null;
    let input;
    if (options) {
      input=h('select');input.append(new Option('Selecione',''));
      for (const [text,value] of options) input.append(new Option(text,value));
      if (required && !options.length) {
        $('form-error').textContent='Cadastre um item em '+sections[type].label+' antes de continuar.';
        blocked=true;
      }
      if (type==='installment') label.classList.add('wide');
    } else if (type==='textarea') {
      input=h('textarea');label.classList.add('wide');
    } else {
      input=h('input');input.type=type==='money'?'text':type;
      if (type==='money') {input.inputMode='decimal';input.placeholder='1.500,00';}
      if (type==='number') {input.min='1';input.max='36';}
    }
    input.name=key;input.required=!!required;
    if (defaults[key]!==undefined) input.value=type==='money'?moneyInput(defaults[key]):defaults[key];
    label.append(input);area.append(label);
  }
  if (kind==='payment') area.querySelector('[name=parent]').addEventListener('change',(event)=>{
    const parcel=find(event.target.value), amount=area.querySelector('[name=amount]');
    if (parcel && !amount.value && remaining(parcel)>0) amount.value=moneyInput(remaining(parcel));
  });
  $('save').disabled=blocked;
  showPreview();dialog.showModal();
}
function showPreview() {
  if (!editing?.preview) return;
  try { $('form-preview').textContent=editing.preview(Object.fromEntries(new FormData(form))); } catch(error) { $('form-preview').textContent=error.message; }
}
form.addEventListener('input',showPreview);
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
  const {fields,submit}=editing, data=Object.fromEntries(new FormData(form));
  try {
    for (const [key,name,type] of fields) if (type==='money' && data[key]) {
      const cents=parseMoney(data[key]);
      if (cents===null) throw new Error('Confira '+name.toLowerCase()+'. Exemplo: 1.500,00.');
      data[key]=(cents/100).toFixed(2);
    }
    const message=await submit(data);
    if (message!==false) {dialog.close();render();$('message').textContent=message;}
  } catch(error) { $('form-error').textContent=error.message; }
  finally { $('save').disabled=false; }
});
for (const control of ['close','cancel']) $(control).addEventListener('click',()=>dialog.close());
window.addEventListener('hashchange',()=>{filter='';view='';$('message').textContent='';render();window.scrollTo(0,0);});
document.addEventListener('visibilitychange',()=>{if (!document.hidden && ready && !dialog.open) refresh();});
render();
refresh();
