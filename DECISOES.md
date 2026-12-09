# Registro de decisões

Cada decisão importante do projeto, com data e motivo. A mais recente fica no topo.

## 2026-12-09 — Fundação do sistema

1. **Tecnologia: Next.js + TypeScript + Supabase.** Ferramentas maduras, muito usadas e com documentação farta. Supabase reúne banco (Postgres), login com MFA e agendador num só serviço, reduzindo peças a manter.
2. **Banco na região São Paulo (sa-east-1).** Dados no Brasil (LGPD) e acesso à API do DJEN a partir de IP brasileiro.
3. **Permissões no banco (RLS), não só na tela.** Uma pessoa com conhecimento técnico não consegue burlar o que o papel dela não permite.
4. **Papéis: sócio, advogado, estagiário, com ajustes individuais.** Mesma lógica do Painel de Prazos usado no Claude, para a migração ser natural. Quem não tem papel não tem acesso.
5. **Auditoria preenchida por trigger, sem UPDATE/DELETE.** O registro de atividades não depende do código das telas e ninguém consegue apagá-lo pelo sistema.
6. **Prazos guardam a sugestão do cálculo e o prazo fatal confirmado separadamente.** O robô sugere; uma pessoa com permissão confirma ("prazo conferido"). O cálculo automático nunca é tratado como definitivo.
7. **Datas sem fuso.** Prazos são datas de calendário (`date` no banco, `AAAA-MM-DD` no código), nunca data-hora, para evitar erro de um dia por fuso horário.
8. **Feriados em tabela no banco.** Cada comarca tem feriados próprios; ficam editáveis por sócios em vez de fixos no código. O código traz só a lista padrão inicial.
9. **Testes do banco com PGlite (Postgres em memória).** Permite provar as regras de permissão sem precisar de servidor, em qualquer computador.
10. **Dependências com versão fixa e já testadas pelo mercado.** Escolhidas versões estáveis com pelo menos algumas semanas de uso (ex.: Next.js 16.4.6 em vez da 16.5 recém-lançada; TypeScript 5.9). Atualização só de forma deliberada, uma de cada vez, com testes.
11. **`.npmrc` com `legacy-peer-deps=true`.** O npm 10 tem um erro ao resolver as dependências opcionais do Vitest. A opção contorna o erro; as dependências necessárias estão declaradas explicitamente.
12. **Feriados padrão: só os previstos em lei.** Na dúvida, um dia não entra como feriado: feriado esquecido deixa o prazo sugerido um dia antes (inofensivo); feriado inventado deixa o prazo depois (risco de perda). Fechamentos por portaria do tribunal são cadastrados pelos sócios.
13. **Recesso suspende também prazos penais (art. 798-A do CPP).** Com opção de não suspender para réu preso, Lei Maria da Penha e medidas urgentes.
14. **Ninguém é apagado da equipe.** Pessoas são desativadas (`ativo = false`), porque a auditoria e as tarefas apontam para elas.
