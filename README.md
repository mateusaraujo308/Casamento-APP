# Nosso casamento

Dashboard web em português para orçamento, despesas, parcelas, pagamentos, fornecedores, cotações, agenda e checklist.

- Execute `npm run check` para verificar a sintaxe e `npm run build` para montar o Worker.
- Em produção, o Worker usa a base D1 `DB`. A tela de entrada fica pública e cada operação do painel exige sessão própria. Os dois usuários gerenciam os mesmos registros.
- O primeiro acesso confirma a identidade do ChatGPT e cadastra uma senha própria. Configure `WEDDING_OWNER_EMAIL` e `WEDDING_GUEST_EMAIL` como segredos do ambiente do Site. Os usuários são `mateus` e `rayssa`.
- A migração em `drizzle/` cria os registros e preserva os vínculos entre despesas, parcelas, pagamentos e fornecedores.
- O repositório guarda somente o código. Os lançamentos ficam na base privada do Site.
- O painel mostra contagem regressiva, pendências, gasto por categoria e parcelas por mês. A data vem do compromisso da Agenda com o tipo "Dia do casamento".
- Atalhos: **Parcelar** (Despesas), **Pagar** (Parcelas), **Contratar** (Cotações) e **Concluir** (Checklist). Cada seção pode ser baixada em planilha CSV.
- As melhorias do painel não exigem migração da base.
