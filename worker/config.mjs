export const categories = ['Espaço','Buffet e bebidas','Decoração e flores','Foto e vídeo','Música e som','Trajes e beleza','Papelaria','Cerimônia','Alianças','Doces e bolo','Transporte','Outros'];
const label = ['name','Descrição','text',true];
const category = ['category','Categoria','category',true];
const amount = (name) => ['amount',name,'money',true];
const note = ['note','Observações','textarea'];
const status = (...options) => ['status','Situação',options,true];
export const sections = {
  budget: {label:'Orçamento', icon:'◫', add:'Novo valor previsto', fields:[category,amount('Valor previsto'),note]},
  expense: {label:'Despesas',icon:'▤',add:'Nova despesa',fields:[label,category,['vendor','Fornecedor','vendor'],amount('Valor contratado'),['date','Data da contratação','date'],note]},
  installment: {label:'Parcelas',icon:'◷',add:'Nova parcela',fields:[['parent','Despesa','expense',true],['name','Identificação da parcela','text',true],['date','Vencimento','date',true],amount('Valor da parcela'),note]},
  payment: {label:'Pagamentos',icon:'✓',add:'Novo pagamento',fields:[['parent','Parcela','installment',true],['date','Data do pagamento','date',true],amount('Valor pago'),['method','Forma',['Pix','Boleto','Cartão','Transferência','Dinheiro','Outro'],true],['url','Link do comprovante','url'],note]},
  vendor: {label:'Fornecedores',icon:'◇',add:'Novo fornecedor',fields:[['name','Fornecedor','text',true],category,['contact','Pessoa de contato','text'],['phone','Telefone / WhatsApp','tel'],['email','E-mail','email'],status('A pesquisar','Em contato','Em negociação','Contratado','Descartado'),note]},
  quote: {label:'Cotações',icon:'≡',add:'Nova cotação',fields:[['name','Serviço ou proposta','text',true],category,['vendor','Fornecedor','vendor',true],amount('Valor cotado'),['date','Recebida em','date'],['expires','Válida até','date'],status('Solicitada','Recebida','Em análise','Escolhida','Descartada'),['url','Link da proposta','url'],note]},
  agenda: {label:'Agenda',icon:'▦',add:'Novo compromisso',fields:[['name','Compromisso','text',true],['event','Tipo',['Compromisso','Dia do casamento']],['date','Data','date',true],['time','Hora','time'],['location','Local ou link','text'],['owner','Responsável','text'],status('A confirmar','Confirmado','Realizado','Cancelado'),note]},
  checklist: {label:'Checklist',icon:'☷',add:'Nova tarefa',fields:[['name','Tarefa','text',true],category,['date','Prazo','date'],['owner','Responsável','text'],['priority','Prioridade',['Alta','Média','Baixa'],true],status('A fazer','Em andamento','Concluído'),note]}
};
export const references = ['vendor','expense','installment'];
