# Regras do projeto — Sistema de gestão do escritório

Este sistema guarda prazos processuais. Um erro aqui pode fazer o escritório perder um prazo fatal.
Prioridade: confiabilidade > simplicidade > aparência > novidade.

O dono do projeto (Gabriel) é advogado, não programador. Explique tudo em português simples.

## Tecnologia
- Use só o que já está no projeto: Next.js, TypeScript, Supabase, Vitest. Não adicione biblioteca nova sem perguntar antes e explicar por que a atual não resolve.
- Prefira bibliotecas maduras e muito usadas. Nada em versão beta, experimental ou com poucos meses de vida.
- Versões das dependências fixadas (sem `^` nem `~` no package.json).
- TypeScript em modo estrito. Proibido usar `any` ou `@ts-ignore` para contornar erro.

## Como trabalhar
- Uma mudança por vez. Nunca misture correção de bug, nova funcionalidade e "melhorias" no mesmo pedido.
- Não refatore nem reorganize código que não foi pedido, mesmo que pareça feio.
- Antes de mudar algo que afeta prazos, permissões ou o banco de dados, explique o plano em português simples e espere aprovação.
- Se a tarefa for ambígua, pergunte. Não presuma.
- Ao terminar, diga o que mudou, quais arquivos foram alterados e como testar.
- Registre toda decisão importante em `DECISOES.md`, com data e motivo.
- Trabalhe sempre em branch separada; nunca direto na `main`.

## Banco de dados
- Toda mudança no banco é feita por migration nova em `supabase/migrations/`. Nunca edite uma migration já aplicada; crie outra.
- Nunca altere o banco direto pelo painel do Supabase.
- Nunca apague coluna ou tabela com dados. Primeiro pare de usar, depois remova numa etapa separada, com aprovação.
- Toda tabela tem RLS ativado. Permissões ficam no banco, não só na tela.
- A tabela `auditoria` não pode ter UPDATE nem DELETE para nenhum usuário. Ela é preenchida só por trigger.

## Testes
- Todo cálculo de prazo tem teste automatizado, com casos de feriado, fim de semana, recesso, dias úteis e corridos.
- Toda regra de permissão tem teste provando que quem não pode, não consegue (ex.: estagiário tentando finalizar).
- Nenhuma mudança está pronta se algum teste falhar. Não apague nem enfraqueça teste para fazê-lo passar.
- Antes de entregar, rode: `npm run verificar` (tipos + testes + build).

## Segurança
- Nenhuma senha, chave ou token no código. Tudo em variáveis de ambiente (`.env.local`, que não vai para o GitHub).
- Dados de clientes nunca vão para logs, mensagens de erro ou ferramentas externas.
- A chave `service_role` do Supabase nunca é usada no navegador.

## Visual
- Interface simples e funcional, no estilo do Painel de Prazos (painel de tarefas inspirado no SAJ). Sem animações, efeitos ou componentes chamativos que não foram pedidos.

## Mapa do projeto
- `src/lib/prazos/` — cálculo de prazos (regra mais sensível do sistema).
- `supabase/migrations/` — estrutura do banco, permissões (RLS) e auditoria.
- `tests/` — testes automatizados (Vitest). Testes do banco rodam num Postgres em memória (PGlite).
- `src/app/` — telas (Next.js).
