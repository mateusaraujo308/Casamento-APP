# Nosso casamento

Dashboard web em português para orçamento, despesas, parcelas, pagamentos, fornecedores, cotações, agenda e checklist.

- Execute `npm run check` para verificar a sintaxe e `npm run build` para montar o Worker.
- Em produção, o painel roda como Worker da Cloudflare com a base D1 `DB` (`wrangler.jsonc`). A tela de entrada fica pública e cada operação exige sessão própria. Os dois usuários gerenciam os mesmos registros.
- No primeiro acesso, `mateus` e `rayssa` criam suas senhas com o código de ativação, guardado no segredo `WEDDING_SETUP_CODE` (mínimo de 12 caracteres). Depois que os dois ativarem, o segredo pode ser apagado.
- **Cópia de segurança**, no painel, baixa todos os lançamentos. Com o painel vazio, o mesmo quadro traz uma cópia de volta.
- A migração em `drizzle/` cria os registros e preserva os vínculos entre despesas, parcelas, pagamentos e fornecedores.
- O repositório guarda somente o código. Os lançamentos ficam na base privada do Site.
- O painel mostra contagem regressiva, pendências, gasto por categoria e parcelas por mês. A data vem do compromisso da Agenda com o tipo "Dia do casamento".
- Atalhos: **Parcelar** (Despesas), **Pagar** (Parcelas), **Contratar** (Cotações) e **Concluir** (Checklist). Cada seção pode ser baixada em planilha CSV.
- As melhorias do painel não exigem migração da base.
