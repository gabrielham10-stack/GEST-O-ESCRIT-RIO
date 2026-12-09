# Painel de Prazos — sistema de gestão do escritório

Sistema próprio do escritório para controlar intimações, prazos fatais e tarefas da equipe, com
permissões por papel e registro de atividades que ninguém consegue apagar.

As regras de trabalho do projeto estão em [CLAUDE.md](CLAUDE.md) e as decisões em [DECISOES.md](DECISOES.md).

## Onde estamos

| Fase | O que é | Situação |
| --- | --- | --- |
| 0 | Regras do escritório (papéis, fluxo, prazos) | Feita, com base no Painel de Prazos do Claude |
| 2 | Esqueleto: projeto, cálculo de prazos e banco com permissões e auditoria | Pronta |
| 3 | Telas: login, lista, quadro, prazos da semana, equipe, atividades | Pronta |
| 4 | Robô do DJEN (busca diária automática) | **Em andamento**: pronto e agendado no Supabase; falta cadastrar as OABs e conferir a primeira busca real |
| 5 | Segurança, testes finais e lançamento | **Em andamento**: site no ar (https://painel-de-prazos-ruby.vercel.app); falta o teste final e o cadastro das OABs |

### O que já existe

- **Cálculo de prazos** (`src/lib/prazos/`): publicação, início e prazo fatal sugerido, em dias úteis (CPC)
  ou corridos (CPP), com feriados, prorrogação e suspensão no recesso de 20/12 a 20/01
  (art. 220 do CPC e art. 798-A do CPP, com a exceção de réu preso, Maria da Penha e urgentes).
- **Banco de dados** (`supabase/migrations/`): equipe, tarefas, etiquetas, OABs monitoradas, feriados e auditoria.
  - Papéis sócio, advogado e estagiário, com ajustes individuais por pessoa.
  - As permissões valem no banco: estagiário não finaliza, não altera prazo, não designa e não exclui,
    nem usando ferramentas técnicas.
  - Toda alteração é registrada automaticamente na auditoria, com o antes e o depois; ninguém apaga.
- **Login com MFA**: e-mail e senha + código do aplicativo autenticador, obrigatório para todos.
  O banco também exige o MFA: só a senha não dá acesso a nada.
- **Lista de tarefas** (tela inicial, somente leitura): prazo mais próximo primeiro, destaque para vencidos,
  vencendo hoje e em até 3 dias úteis, prazo não conferido marcado como sugestão, filtros por situação,
  responsável e busca por processo ou cliente.
- **Prazo calculado pelo banco**: ninguém digita a data do prazo; ajuste manual só por sócio/advogado,
  com motivo registrado na auditoria.
- **Criar e editar tarefas**: nova tarefa com prévia do prazo calculado; na tela da tarefa, etapa e
  anotações, conferir o prazo, ajuste manual, designar, finalizar/reabrir e excluir — cada papel vê só
  o que pode fazer.
- **Prazos da semana**: vencidos e cada dia dos próximos 7 dias, com filtro "Só os meus".
- **Quadro**: tarefas abertas em colunas por etapa, com filtro "Só os meus".
- **Equipe**: adicionar pessoa (login criado antes no painel do Supabase), papel, ajustes de permissão, desativar/reativar.
- **Atividades**: histórico da auditoria (quem fez o quê e quando), com filtros e histórico por tarefa.
- **Robô do DJEN** (`supabase/functions/robo-djen/`): busca as intimações das OABs monitoradas, cria as
  tarefas com o prazo sugerido pelo texto ("Prazo a definir" quando o texto não é claro) e marca
  publicações canceladas. Tela **OABs monitoradas** e faixa no topo de todas as telas com a última busca
  (vermelha quando algo deu errado).
- **Testes automáticos** (`tests/`): 250 testes, incluindo cada regra de permissão, o MFA no banco, cada caso
  de prazo contado à mão, o cálculo do banco igual ao do código em 4.368 combinações e o que cada papel
  vê na tela.

## Como rodar no seu computador (opcional)

Precisa do [Node.js 22](https://nodejs.org) instalado.

```bash
npm install
npm run verificar   # confere tipos, roda os testes e monta o site
npm run dev         # abre o sistema em http://localhost:3000
```

## Como colocar o banco no Supabase (quando for a hora)

1. Crie o projeto no [Supabase](https://supabase.com) na região **South America (São Paulo)**, plano Pro.
2. Instale a [CLI do Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started) e rode,
   na pasta do projeto:
   ```bash
   npx supabase login
   npx supabase link --project-ref SEU-PROJETO
   npx supabase db push
   ```
   Isso aplica as migrations de `supabase/migrations/` exatamente como foram testadas.
3. Copie `.env.example` para `.env.local` e preencha com as chaves do projeto.
4. No painel do Supabase, em **Authentication**:
   - **Sign In / Providers → Email**: deixe ligado; **desligue "Allow new users to sign up"**
     (ninguém cria conta sozinho).
   - **Multi-Factor → TOTP (App Authenticator)**: deixe ligado.
   - **Users → Add user → Create new user**: crie a sua conta (e-mail e senha).
5. Rode **uma vez** o arquivo `supabase/primeiro-socio.sql` no SQL Editor, com o seu e-mail.
6. Abra o sistema, entre com e-mail e senha e, no primeiro acesso, leia o QR code com o aplicativo
   autenticador (Google Authenticator ou Microsoft Authenticator). Daí em diante, o código do aplicativo
   é pedido a cada login. Sem ele, o banco não mostra nada.
7. Para cada pessoa da equipe: crie o login em **Users → Add user → Create new user** (senha provisória)
   e, no sistema, em **Equipe → Adicionar pessoa**, informe o mesmo e-mail, o nome e o papel.
8. **Robô do DJEN** (já feito no projeto atual; repetir só se recriar o projeto):
   - Publique a função `supabase/functions/robo-djen/` (`npx supabase functions deploy robo-djen --no-verify-jwt`).
   - Em **Edge Functions → Secrets**, crie `ROBO_CHAVE` com uma chave aleatória longa
     (ex.: `openssl rand -hex 32`).
   - No cofre do banco (Vault), guarde `robo_djen_url` (endereço da função) e `robo_djen_chave`
     (a mesma chave). A migration `20261210000002_agendar_robo_djen.sql` agenda o robô às 06:30 e
     às 12:30 (Fortaleza), rodando em São Paulo, porque o DJEN bloqueia acessos de fora do Brasil.
   - Cadastre as OABs na tela **OABs monitoradas**. A faixa no topo das telas mostra a última busca
     e fica vermelha se algo der errado.

## Como colocar o site no ar (Vercel)

O site roda na Vercel; os dados e o robô ficam no Supabase. O servidor do site fica em Portland, EUA
(`vercel.json`, região `pdx1`), perto do banco (Oregon), para as telas abrirem rápido.

1. Entre em [vercel.com](https://vercel.com) com a sua conta do GitHub (plano **Hobby**, gratuito, enquanto
   o uso for pessoal; **Pro** quando a equipe começar a usar — os termos do gratuito proíbem uso comercial).
2. **Add New → Project** → escolha o repositório `GEST-O-ESCRIT-RIO` → **Import**.
3. Antes de clicar em **Deploy**, abra **Environment Variables** e cadastre (valores em
   Supabase → Project Settings → API):
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://SEU-PROJETO.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = a chave **anon / public** (nunca a `service_role`)
4. Clique em **Deploy**. Ao terminar, a Vercel mostra o endereço do site (algo como
   `https://gest-o-escrit-rio.vercel.app`).
5. No Supabase, em **Authentication → URL Configuration**, troque o **Site URL** pelo endereço do site.
6. Abra o site, entre com e-mail, senha e código do aplicativo autenticador, e cadastre as OABs em
   **OABs monitoradas**.

A Vercel publica de novo sozinha a cada mudança aprovada na branch `main`.
