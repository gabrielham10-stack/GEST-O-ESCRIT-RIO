# Registro de decisões

Cada decisão importante do projeto, com data e motivo. A mais recente fica no topo.

## 2026-12-09 — Apagar OAB monitorada

Pedido do Gabriel. Além de desativar, quem tem a permissão "config" pode **apagar** uma OAB (por exemplo,
cadastrada por engano), com confirmação ("Sim, apagar"). Sem mudança no banco: a permissão de apagar já
existia para "config", nenhuma tarefa depende da OAB (as tarefas já criadas continuam) e a exclusão fica
na auditoria com o número e a UF apagados. Testes provam que quem não tem "config" não apaga.

## 2026-12-09 — Botão "Buscar no DJEN agora"

Pedido e decisões do Gabriel: quem tem a permissão "importar" pode pedir uma busca fora dos horários;
intervalo mínimo de 5 minutos; botão na faixa do topo e na tela OABs monitoradas.

1. **O banco aciona o robô** (função `buscar_djen_agora`, migration `20261210000003`), com a chave guardada no
   cofre do Supabase. A chave nunca passa pelo navegador nem pela Vercel.
2. **Sem excesso de buscas:** recusa se houver busca em andamento ou se a última (pedida ou agendada)
   começou há menos de 5 minutos, e diz quanto falta esperar. Uma trava impede dois cliques simultâneos.
3. **Cada pedido fica registrado** (tabela `robo_pedidos`) e aparece em Atividades, com quem pediu.
4. Enquanto a busca roda, a faixa do topo mostra "Buscando no DJEN agora".

## 2026-12-09 — Segurança e lançamento (Fase 5)

Decisões do Gabriel: Vercel gratuito e Supabase gratuito enquanto o uso for pessoal (passar para os planos
pagos quando o sistema for usado com a equipe e clientes reais); login encerrado após 8 horas sem uso.

1. **Login encerrado após 8 horas sem uso, controlado pelo próprio sistema** (`src/lib/auth/inatividade.ts`
   e `src/proxy.ts`). O Supabase só oferece isso no plano pago. A cada página aberta, a hora fica num
   cookie protegido; sem ele, vale a hora do login gravada no token do Supabase — apagar o cookie não dá
   passe livre. Cookie estragado ou com hora no futuro encerra o login.
2. **Cabeçalhos de segurança em todas as páginas** (`next.config.ts`): nenhum outro site abre o sistema em
   moldura; o navegador só conversa com o próprio sistema e com o Supabase; HTTPS obrigatório.
   Os scripts do próprio Next.js precisam de `'unsafe-inline'`; a alternativa (nonce) não traria ganho
   relevante aqui, já que o sistema não exibe HTML vindo de usuários.
3. **Site publicado na Vercel** (projeto `painel-de-prazos`, endereço https://painel-de-prazos-ruby.vercel.app),
   ligado à branch `main`: cada mudança aprovada é publicada sozinha. Node.js fixado na versão 22 (a mesma
   dos testes), não na mais nova. A proteção da Vercel (só quem está logado na conta da Vercel abre o
   endereço) fica ligada enquanto o uso for pessoal; desligar quando a equipe começar a usar.
4. **Riscos aceitos no plano gratuito, a resolver antes do uso com clientes reais:**
   - Supabase gratuito **não faz cópia de segurança automática** e pode **pausar** o projeto após dias
     sem uso (o robô chama o Supabase duas vezes por dia, o que deve manter o projeto ativo; se pausar,
     o site para de abrir e fica evidente).
   - Vercel gratuito proíbe uso comercial pelos termos da Vercel.
   - Sem bloqueio de senhas vazadas (recurso pago do Supabase); compensado pela senha mínima de
     12 caracteres e pelo MFA obrigatório.

## 2026-12-09 — Robô do DJEN (Fase 4)

Plano aprovado pelo Gabriel: robô no Supabase rodando em São Paulo, prazo sugerido pelo texto,
buscas às 06:30 e 12:30 (Fortaleza).

1. **O robô roda numa função do Supabase executada em São Paulo (sa-east-1).** O DJEN bloqueia acessos
   de fora do Brasil (testado: dos EUA responde 403; de São Paulo, 200). O banco continua nos EUA; só a
   busca sai do Brasil.
2. **Busca dos últimos 7 dias, duas vezes por dia.** Cada publicação tem um código único no DJEN; o banco
   não deixa a mesma entrar duas vezes. Repetir a busca é seguro e cobre um dia em que o robô falhou.
3. **Prazo sugerido pelo texto, com regra conservadora.** O robô só aproveita frases claras como "prazo de
   15 (quinze) dias". Se o texto traz números divergentes, número e extenso diferentes ou o processo é
   criminal, a tarefa entra como **"Prazo a definir"**, no topo da lista e da semana, em vermelho, até
   alguém informar os dias. O prazo calculado entra sempre como "conferir", nunca como definitivo.
4. **Publicação cancelada não apaga a tarefa.** O robô só marca "publicação cancelada" e a tela avisa;
   quem decide se finaliza ou exclui é uma pessoa.
5. **Só o robô cria tarefas do DJEN e marca cancelamentos** (trava no banco). Ninguém consegue, pela tela
   ou por fora dela, fingir que uma tarefa veio do DJEN.
6. **Toda busca fica registrada** (tabela `robo_execucoes`): quando, quantas encontrou, quantas novas,
   erro. Toda tela mostra uma faixa com a última busca; fica **vermelha** se a última deu erro, se o robô
   travou ou se passou mais de 20 horas sem busca certa — sinal para conferir o DJEN à mão.
7. **Chave própria para acionar o robô** (`ROBO_CHAVE`, guardada nos segredos do Supabase, não no
   código). A chave `service_role` fica só dentro do Supabase, nunca no navegador.
8. **Agendamento pelo próprio banco** (pg_cron + pg_net, migration `20261210000002`), às 09:30 e 15:30
   UTC (06:30 e 12:30 em Fortaleza, que não tem horário de verão). O endereço e a chave do robô ficam no
   cofre do Supabase (Vault), fora do código. A migration não faz nada num banco sem agendador (testes).
9. **OABs cadastradas pela tela "OABs monitoradas"** por quem tem a permissão "config"; desativar em
   vez de apagar.

## 2026-12-09 — Atividades (Fase 3)

1. **Só leitura da auditoria**, do mais recente para o mais antigo, 50 por página. Sem mudança no banco:
   a auditoria já era visível a toda a equipe (com MFA) e continua sem UPDATE/DELETE para ninguém.
2. **Frases simples** ("Conferiu o prazo", "Ajustou o prazo à mão", "Desativou"...) e só os campos que
   mudaram, com "antes → depois". Campos internos (atualizado_em, criado_em, id) não aparecem.
   Ao criar ou excluir uma tarefa, mostra o essencial (processo, cliente, prazo...); o resto segue gravado.
3. Textos longos (teor, notas) aparecem cortados em 200 caracteres. Horários em Fortaleza.
4. Filtros por tipo (tarefas, equipe, configurações) e por quem fez; na tela da tarefa, link
   "Ver o histórico desta tarefa".

## 2026-12-09 — Equipe (Fase 3)

Plano aprovado pelo Gabriel, com as 4 proteções (migration `20261209000005_protecoes_da_equipe.sql`).

1. **Login criado no painel do Supabase, pessoa adicionada pela tela.** O sistema não cria logins:
   isso exigiria a chave `service_role` no servidor, e o e-mail gratuito do Supabase só chega a membros
   do projeto no Supabase. O sócio cria o login (Authentication → Users → Add user, senha provisória) e
   adiciona a pessoa na tela Equipe pelo e-mail (função `adicionar_a_equipe`).
2. **Sempre pelo menos um sócio ativo** — nem o administrador do banco desativa, rebaixa ou apaga o último.
   Uma trava (advisory lock) impede que dois sócios se desativem ao mesmo tempo.
3. **Ninguém altera o próprio papel, ajustes ou situação.** Pode corrigir o próprio nome.
4. **Só sócio cria, altera, promove ou rebaixa sócio**, mesmo que um advogado tenha a permissão "equipe".
5. **Ajustes individuais só com permissões existentes e valores sim/não** (antes, um erro de digitação
   no ajuste podia quebrar a verificação de permissões).
6. **E-mails só para quem gerencia a equipe** (função `emails_da_equipe`); os demais veem nome, papel e situação.
7. Na tela, cada permissão tem três opções: padrão do papel, permitir, proibir. A tabela de padrões da
   tela é conferida por teste contra a função `permissao` do banco.

## 2026-12-09 — Quadro por etapa (Fase 3)

1. **Uma coluna por etapa** (A elaborar → Em elaboração → Em revisão → Protocolar), só tarefas abertas.
   Dentro da coluna, prazo mais próximo no alto e sem prazo no fim (mesma ordem da lista).
2. **Somente leitura.** Para mudar a etapa, abre-se a tarefa ("Andamento"), que já passa pelas
   permissões e pela auditoria. Sem arrastar cartões: evita mudança acidental e não exige biblioteca nova.
3. **Nenhuma tarefa some**: etapa fora da lista (o banco já impede) ganharia coluna própria.
4. Mesmas cores de urgência e marcas "conferir" / "ajustado à mão" da lista; filtro "Só os meus".

## 2026-12-09 — Prazos da semana (Fase 3)

1. **Janela de 7 dias corridos, contando hoje**, mais todos os vencidos (de qualquer data) no topo.
   Dias sem prazo aparecem como "Nenhum prazo", para mostrar que o dia está livre; fins de semana e
   feriados são indicados.
2. **Só tarefas abertas.** Prazo não conferido aparece com "conferir"; ajuste manual, com "ajustado à mão".
3. **Filtro "Só os meus"** (tarefas em que a pessoa é responsável).
4. **Menu no topo** (Tarefas / Prazos da semana) compartilhado pelas telas internas (`src/app/topo.tsx`).

## 2026-12-09 — Tela da tarefa: abrir e editar (Fase 3, parte D2)

1. **Cada papel vê só os botões que pode usar** (`src/lib/tarefas/edicao.ts`, com testes por papel):
   estagiário muda etapa e anotações; quem tem "prazo" confere, corrige os dados do prazo e ajusta à mão;
   quem tem "designar" troca o responsável; quem tem "finalizar" finaliza e reabre; só o sócio exclui.
   Tarefa finalizada não se edita (só reabre). O banco continua barrando tudo por conta própria.
2. **"Conferi" confirma exatamente a data mostrada na tela.** Se outra pessoa mudou o prazo nesse
   meio-tempo, nada é gravado e a tela avisa. O botão traz a data ("Conferi: o prazo é DD/MM/AAAA").
3. **Data do ajuste manual digitada como texto DD/MM/AAAA**, não no calendário do navegador, para não
   haver troca de dia e mês em navegadores em inglês. Datas inexistentes são recusadas.
4. **Ação negada pelo banco é detectada.** Quando as regras de acesso negam, o banco não dá erro — só não
   altera nada; a tela confere quantas linhas mudaram e avisa "Seu papel não permite".
5. **Mensagens da tela vêm de uma lista fixa** (código na barra de endereço), nunca texto livre nem dados
   de clientes.
6. **Excluir exige marcar uma confirmação**, e a exclusão fica na auditoria.

## 2026-12-09 — Teste no Supabase real e correção de "conferido por"

1. **Testes no banco real são feitos dentro de um bloco desfeito no final (rollback).** Pessoas e
   tarefas fictícias existem só durante o teste; nada fica gravado — nem na auditoria, que não pode
   ser apagada. Contagens conferidas antes e depois.
2. **Falha encontrada e corrigida:** tarefa criada já como "prazo conferido" ficava sem o registro de
   quem conferiu, e dava para trocar esse nome sem conferir de novo. Agora o banco preenche "conferido
   por" sozinho, com quem está logado, e ninguém edita esse campo (migration
   `20261209000004_registrar_quem_conferiu.sql`, aprovada pelo Gabriel, aplicada no Supabase real).

## 2026-12-09 — Tela "Nova tarefa" (Fase 3, parte D1)

1. **A tela não tem campo de data do prazo.** Mostra a prévia do prazo fatal perguntando ao próprio banco
   (`calcular_vencimento`), ou seja, a mesma regra que vai gravar.
2. **A prévia repete a data de disponibilização por extenso (DD/MM/AAAA e dia da semana).** Navegadores
   em inglês mostram o campo de data como mês/dia/ano; repetir a data evita digitar 04/11 achando que é 11/04.
3. **Campos de responsável e "conferi o prazo" só aparecem para quem tem a permissão** (designar / prazo).
   O servidor confere de novo e o banco barra de qualquer forma.
4. **Erros do banco viram mensagens em português sem dados de clientes**; mensagens desconhecidas viram
   um aviso genérico.

## 2026-12-09 — Prazo calculado pelo banco (Fase 3, parte D0)

1. **Ninguém digita a data do prazo: o banco calcula.** Decisão do Gabriel. A pessoa informa
   disponibilização no DJEN, quantidade de dias, contagem e se o recesso suspende; o banco calcula
   (migration `20261209000003_prazo_calculado_no_banco.sql`). Vale também para o robô do DJEN.
   Refina a decisão 6 da Fundação: o prazo fatal deixa de ser digitado e passa a ser o calculado.
2. **Ajuste manual só em caso excepcional, por sócio/advogado, com motivo obrigatório** (ex.: prazo em
   dobro, portaria). O motivo e quem ajustou ficam na auditoria; a sugestão do cálculo continua guardada.
   Tirar o motivo volta ao prazo calculado. Estagiário não ajusta, nem com permissão extra de finalizar.
3. **Mudou o prazo fatal, volta a "conferir".** Recalcular (ex.: corrigir os dias) ou ajustar à mão
   desfaz a conferência anterior.
4. **O cálculo do banco é provado igual ao do código** (`src/lib/prazos/calcular.ts`) em 4.368
   combinações (out/2026 a mar/2027, com feriados e recesso). Um teste antigo do robô digitava
   28/01/2027 para 15 dias úteis a partir de 03/12/2026; o correto, contado à mão, é 27/01/2027 —
   o teste passou a não digitar a data, mantendo o que ele confere.
5. **Feriado cadastrado depois não altera tarefas já criadas sozinho**; o prazo só é recalculado quando
   alguém corrige os dados do prazo. (Recalcular em massa fica para uma etapa futura, se for desejado.)

## 2026-12-09 — Lista de tarefas (Fase 3, parte C)

1. **"Dias úteis restantes" nunca exageram o tempo disponível.** Não contam fins de semana, feriados
   (da tabela `feriados`) nem dias do recesso de 20/12 a 20/01. Na dúvida, a tela parece mais urgente.
   Destaque: vencido (vermelho), vence hoje (laranja), até 3 dias úteis (amarelo).
2. **Prazo sem conferência aparece como "sugestão — conferir".** Se ainda não há prazo fatal adotado, a
   lista mostra (e ordena por) o vencimento sugerido pelo cálculo, sempre marcado como não conferido.
3. **"Hoje" é calculado no fuso de Fortaleza**, para a virada do dia não depender do servidor.
4. **Lista somente leitura nesta etapa.** Criar, editar e finalizar tarefas vêm em pedido separado.
   Os dados são lidos com o login da própria pessoa; o banco (RLS) decide o que aparece. Se a leitura
   falhar, a tela avisa para não confiar nela, em vez de mostrar lista incompleta.

## 2026-12-09 — Projeto Supabase real e região

1. **Banco fica nos EUA (us-west-2), substituindo a decisão 2 da Fundação (São Paulo).** O projeto
   Supabase (`ggjbnatdshusbrbuyitd`) foi criado em us-west-2 e o Gabriel decidiu mantê-lo lá; a região não
   pode ser trocada depois. Riscos aceitos e a acompanhar: (a) dados de clientes armazenados fora do Brasil
   (avaliar cláusulas de transferência internacional da LGPD); (b) a API do DJEN pode recusar acessos de IP
   estrangeiro — a verificar na Fase 4; se recusar, o robô terá de rodar a partir do Brasil.
2. **Migrations aplicadas pela API de administração do Supabase**, a pedido do Gabriel, em vez do
   `npx supabase db push` no computador dele. Foram aplicados exatamente os arquivos de
   `supabase/migrations/`, num bloco único (tudo ou nada), e registrados no histórico do Supabase
   (`supabase_migrations.schema_migrations`), para que um `db push` futuro não os aplique de novo.
3. **Cadastro livre desligado no Supabase** ("Allow new users to sign up" desmarcado): contas só são
   criadas pelo painel.

## 2026-12-09 — Fase 3: login e lista de tarefas (plano aprovado)

1. **MFA obrigatório para todos, exigido pelo banco.** Só quem entrou com senha + código do aplicativo
   autenticador (`aal2` no token do Supabase) é tratado como membro da equipe (migration
   `20261209000002_exigir_mfa.sql`). Motivo: uma senha vazada sozinha não pode dar acesso a prazos e
   dados de clientes, nem por fora das telas.
2. **MFA por aplicativo autenticador (TOTP), não SMS.** Gratuito no Supabase e mais seguro que SMS.
3. **Login por e-mail e senha**, sem "link mágico" e sem cadastro livre: contas são criadas pelo sócio.
4. **Bibliotecas `@supabase/supabase-js` e `@supabase/ssr`** (oficiais do Supabase para Next.js),
   aprovadas para a tela de login, com versão fixa. Escrever o login à mão traria mais risco.
5. **Fase 3 entregue em partes separadas:** (A) banco exige MFA, (B) tela de login, (C) lista de tarefas.
6. **Proteção das páginas em `src/proxy.ts`.** No Next.js 16, o antigo "middleware" passou a se chamar
   "proxy". Ele confere a assinatura do login (`getClaims`) antes de cada página e, sem a configuração do
   Supabase, não abre nada (falha fechada). A regra de redirecionamento fica em `src/lib/auth/destino.ts`,
   com testes próprios.

## 2026-12-09 — Fundação do sistema

1. **Tecnologia: Next.js + TypeScript + Supabase.** Ferramentas maduras, muito usadas e com documentação farta. Supabase reúne banco (Postgres), login com MFA e agendador num só serviço, reduzindo peças a manter.
2. **Banco na região São Paulo (sa-east-1).** *(Substituída em 2026-12-09: o projeto real ficou nos EUA — ver acima.)* Dados no Brasil (LGPD) e acesso à API do DJEN a partir de IP brasileiro.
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
