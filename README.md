# Nosso casamento

Dashboard web em português para orçamento, despesas, parcelas, pagamentos, fornecedores, cotações, agenda e checklist.

- Execute `npm run check` para verificar a sintaxe e `npm run build` para montar o Worker.
- Em produção, o Worker usa a autenticação do ChatGPT Sites e a base D1 `DB`. A política de acesso do Site restringe os visitantes. Todos os visitantes autorizados podem gerenciar os mesmos registros.
- A migração em `drizzle/` cria os registros e preserva os vínculos entre despesas, parcelas, pagamentos e fornecedores.
- O repositório guarda somente o código. Os lançamentos ficam na base privada do Site.
