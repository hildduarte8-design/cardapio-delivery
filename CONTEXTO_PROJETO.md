# CONTEXTO DO PROJETO — CARDÁPIO DELIVERY

> Documento de referência para desenvolvimento com ChatGPT, Claude e colaboradores.
> Atualizado em 18/12/2026. Este documento registra fatos confirmados e regras de trabalho.
> Não substitui a inspeção do código atual antes de uma alteração.

## 1. Objetivo do produto

O Cardápio Delivery é um sistema de delivery em evolução para um SaaS multi-restaurantes. A operação Pastel e Batata Imperial é a primeira loja de referência, mas decisões de arquitetura não devem limitar o produto a um único restaurante.

Visão de produto: oferecer vitrine/cardápio, pedidos, gestão operacional e módulos administrativos, evoluindo gradualmente para recursos como estoque, fichas técnicas, financeiro e planos/assinaturas.

Princípio de desenvolvimento: entregar a solução mais simples que resolva o problema real. Evitar complexidade prematura e deixar recursos avançados para etapas posteriores ou planos pagos, quando fizer sentido.

## 2. Stack e arquitetura

### Frontend
- HTML, CSS e JavaScript.
- Tailwind CSS 3.4.17.
- Projeto em `apps/frontend`.
- Páginas principais:
  - `index.html`: vitrine.
  - `admin.html`: painel administrativo.
  - `acompanhar.html`: acompanhamento do pedido.
- Outros arquivos relevantes: `manifest.json`, `sw.js`, `tailwind.config.js`, `vercel.json`.
- Os módulos JavaScript ficam em `apps/frontend/js`.
- Estilos adicionais ficam em `apps/frontend/css`.
- Sons ficam em `apps/frontend/sons`.

### Backend
- Node.js com ES Modules (`"type": "module"`).
- Express 4.
- Projeto em `apps/backend`.
- Inicialização em `apps/backend/server.js`.
- Código organizado em `src/controllers`, `src/services`, `src/utils` e `src/config`.
- Testes com o executor nativo `node:test`.

### Dados e serviços
- Supabase: PostgreSQL e serviços de autenticação/dados.
- O backend cria um cliente administrativo usando `SUPABASE_SERVICE_ROLE_KEY`. Essa chave é privilegiada: nunca deve ir para o frontend, logs, commits ou mensagens.
- Há integração com Mapbox e configuração de OSRM para recursos relacionados a localização/frete.
- O backend também usa `web-push` para notificações.

### Hospedagem conhecida
- Frontend: Vercel.
- Backend: Render.
- Banco e autenticação: Supabase.
- URL de backend conhecida: `https://cardapio-delivery-backend.onrender.com`.
- A configuração local de Vercel está em `apps/frontend/vercel.json`, com `buildCommand: npm run build`, `outputDirectory: dist` e `cleanUrls: true`.

## 3. Estrutura relevante

```text
.
├── apps/
│   ├── backend/
│   │   ├── server.js
│   │   ├── .env.example
│   │   ├── src/
│   │   │   ├── config/
│   │   │   ├── controllers/
│   │   │   ├── services/
│   │   │   └── utils/
│   │   └── tests/
│   └── frontend/
│       ├── index.html
│       ├── admin.html
│       ├── acompanhar.html
│       ├── js/
│       ├── css/
│       ├── sons/
│       ├── src/
│       ├── tests/
│       ├── dist/
│       ├── package.json
│       └── vercel.json
└── sql/
    ├── migrations numeradas
    └── schema_multi_tenant.sql
```

### Módulos conhecidos do frontend

Entre os arquivos existentes em `apps/frontend/js`:
- Administração: `admin.js`, `admin-state.js`, `admin-utils.js`, `admin-supabase.js`.
- Pedidos: `admin-pedidos.js`, `admin-pedido-manual.js`, `admin-fases.js`.
- Cardápio: `admin-produtos.js`, `admin-editar.js`, `admin-editar-produto.js`, `admin-adicionais.js`.
- Clientes e fidelidade: `admin-clientes.js`, `admin-selos-relatorio.js`.
- Gestão: `admin-painel.js`, `admin-custos.js`, `admin-entrega.js`, `admin-identidade.js`.
- Vitrine e localização: `frete-gps.js`, `rua-autocomplete.js`, `vitrine-adicionais.js`.

A lista é um mapa inicial, não uma especificação completa das responsabilidades de cada módulo. Conferir o código antes de editar.

### Backend: arquivos e responsabilidades identificados

- `server.js`: inicialização do Express, CORS, middlewares e montagem dos serviços/rotas.
- `src/config/supabase.js`: criação do cliente administrativo do Supabase.
- Controllers:
  - `pedidosController.js`
  - `pedidosManualController.js`
  - `pedidosAvisoController.js`
  - `pedidosStatusController.js`
- Services:
  - `frete.js`
  - `funcionamento.js`
  - `geocodificacao.js`
  - `pushLojista.js`
  - `ruas.js`
- Utils:
  - `clientesSelos.js`
  - `pedidosUtils.js`

A inspeção disponível de `server.js` confirmou `/health`, `/api/ruas/buscar` e `/api/geocodificacao/reverso`, além de configuração de frete e limitadores. A listagem completa de rotas ainda precisa ser documentada diretamente do arquivo.

## 4. Comandos de desenvolvimento

### Frontend

Executar dentro de `apps/frontend`:

```bash
cd ~/Documentos/"Cardápio Delivery VsCode"/cardapio-delivery-missao2/apps/frontend
npm run build
```

O build usa Tailwind para gerar `dist/styles.css` e copia páginas, scripts, CSS, manifesto, service worker, ícones e sons para `dist`.

Atenção: executar `npm run build` na raiz do repositório não é o procedimento correto para este projeto.

### Backend

```bash
cd ~/Documentos/"Cardápio Delivery VsCode"/cardapio-delivery-missao2/apps/backend
npm test
npm start
```

Para desenvolvimento com reinicialização automática:

```bash
npm run dev
```

### Testes do frontend

Existe uma pasta `apps/frontend/tests` com testes de frete GPS e autocomplete. O comando exato de execução deve ser confirmado em `apps/frontend/tests/package.json` antes de orientar sua execução.

## 5. Variáveis de ambiente identificadas

O arquivo `apps/backend/.env.example` documenta os seguintes nomes (não os valores):

- Supabase: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- Mapbox: `MAPBOX_TOKEN`.
- Aplicação: `FRONTEND_URL`, `NODE_ENV`, `NODE_VERSION`, `PORT`.
- Push: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- Ruas: `CIDADE_IBGE`.
- OSRM/Mapbox e frete: `OSRM_BASE_URL`, `OSRM_PROFILE`, `MAPBOX_TIMEOUT_MS`, `OSRM_TIMEOUT_MS`, `MAPBOX_MAX_CHAMADAS_MIN`, `MAPBOX_MAX_CHAMADAS_DIA`, `OSRM_MAX_CHAMADAS_MIN`, `FRETE_FATOR_RUA`, `FRETE_MAX_KM_HARD`, `FRETE_CACHE_TTL_MS`, `FRETE_CACHE_MAX`, `FRETE_CB_FALHAS`, `FRETE_CB_PAUSA_MS`.

Observação: a lista acima foi transcrita dos nomes encontrados no `.env.example`; confirmar no código quais variáveis estão efetivamente em uso antes de alterar configuração.

**Segurança:** nunca compartilhar valores de `.env`, tokens, chaves privadas, credenciais ou dados pessoais. Não colocar `SUPABASE_SERVICE_ROLE_KEY` no frontend.

## 6. Regras de negócio e invariantes já estabelecidos

Esta seção registra regras conhecidas do projeto. Antes de alterar qualquer uma, localizar sua implementação atual e avaliar impactos no frontend, backend e banco.

### Pedidos
- O checkout da vitrine envia pedidos para `POST /api/pedidos`.
- Há proteção de idempotência por `chave_idempotencia`.
- O backend valida dados e valores do pedido; não confiar em totais enviados pelo navegador.
- Existe fluxo de pedido manual em `/api/pedidos/manual`.
- Pedidos podem ser de entrega ou retirada.
- Os meios de pagamento tratados incluem dinheiro, Pix e cartão.
- O estado `pendente_pagamento` representa pedido aguardando confirmação do Pix.
- Existe acompanhamento em `acompanhar.html`, com atualização periódica.

### Pedidos retroativos
- O campo `data_venda` registra o horário da venda.
- `registro_retroativo` identifica registros retroativos.
- A regra definida distingue registros recentes (até 30 minutos) dos mais antigos.
- Registros retroativos não devem entrar indevidamente na fila operacional da cozinha/preparo nem disparar alertas como pedidos novos.
- Painel e financeiro precisam considerar `data_venda` conforme a regra do módulo, em vez de assumir sempre `created_at`.

### Frete e localização
- O cálculo e a validação do frete têm implementação no backend.
- Há suporte a taxas por bairro e configuração de frete por distância.
- O projeto possui busca/autocomplete de ruas, geocodificação e integração com localização GPS.
- Existem respostas/códigos de erro específicos para divergência de frete e endereço fora da área.
- Não alterar cálculo, limites, raio, fallback ou validação sem autorização explícita e análise do fluxo completo.

### Funcionamento da loja
- Existe serviço backend de funcionamento (`src/services/funcionamento.js`).
- A loja fechada deve impedir a criação de novos pedidos, não apenas esconder elementos visuais na vitrine.

### Clientes e fidelidade
- Há módulo de clientes e fidelidade.
- A meta conhecida é de 10 selos.
- Ajustes manuais de selos exigem motivo e possuem registro/auditoria.
- Não remover validações ou trilhas de auditoria sem autorização.

### Financeiro
- A regra de resultado conhecida considera vendas de produtos menos despesas.
- Taxas de entrega são tratadas separadamente.
- Quando há frete grátis, o desconto deve considerar primeiro a taxa de entrega, conforme regra definida no projeto.
- Mudanças financeiras exigem conferir os filtros de data e o tratamento de pedidos cancelados, pendentes de pagamento e retroativos.

## 7. Banco de dados e SQL

As alterações SQL ficam em `sql/`. Há migrations numeradas de `02` a `32`, além de `schema_multi_tenant.sql`.

Exemplos identificados:
- `30_idempotencia_pedidos.sql`
- `31_horarios_funcionamento.sql`
- `32_pedidos_registro_retroativo.sql`
- `schema_multi_tenant.sql`

**Regra de segurança operacional:** não executar, editar ou propor aplicação de SQL, mudanças de schema, RLS, Auth, policies, triggers, funções RPC ou dados sem explicar o impacto e pedir autorização explícita.

Nunca presumir que um arquivo SQL já foi aplicado no Supabase. Confirmar o estado real do banco antes de qualquer operação.

## 8. Fluxo de trabalho obrigatório

### Etapa 1: entender o pedido
- Identificar o problema e o resultado esperado.
- Delimitar o que está dentro e fora do escopo.
- Não começar editando arquivos sem entender o fluxo afetado.

### Etapa 2: investigar
- Conferir a branch e o estado do Git.
- Inspecionar os arquivos reais envolvidos com `grep`, `sed`, `find` ou ferramentas adequadas.
- Procurar chamadas, dependências e consumidores do código antes de alterar uma função.
- Não inventar nomes de arquivos, funções, tabelas, colunas, rotas ou comportamentos.

### Etapa 3: propor uma solução pequena
Antes de implementar, apresentar:
1. O que será alterado.
2. Quais arquivos serão afetados.
3. Como a solução funcionará.
4. Riscos e impactos.
5. Como será verificada.

Esperar autorização quando a mudança envolver backend, banco, SQL, autenticação, RLS, frete, regras de negócio ou algo destrutivo/difícil de reverter.

### Etapa 4: implementar
- Preferir a menor alteração que resolva o problema.
- Não refatorar arquivos não relacionados.
- Não criar abstrações ou dependências sem necessidade.
- Preservar funcionalidades e identidade visual existentes.
- Entregar comandos e trechos completos, prontos para copiar.

### Etapa 5: revisar e verificar
- Revisar o diff e conferir se só os arquivos previstos mudaram.
- Executar testes direcionados ao fluxo alterado.
- Executar o build do frontend quando houver alteração nele.
- Informar claramente o que foi testado e o que não foi.
- Quando aplicável, conferir o Vercel Preview e testar em celular, preferencialmente em janela anônima.

### Etapa 6: registrar
- Atualizar este documento quando arquitetura, comandos ou regras confirmadas mudarem.
- Registrar decisões relevantes e pendências.
- Não registrar como fato algo que ainda seja hipótese.

## 9. Regras de Git e ambiente local

- Repositório: `hildduarte8-design/cardapio-delivery`.
- Branch de trabalho atual conhecida: `main`.
- Worktree local conhecido:
  `~/Documentos/Cardápio Delivery VsCode/cardapio-delivery-missao2`
- Antes de qualquer comando Git, executar:

```bash
git branch --show-current
```

- Conferir o estado antes de editar:

```bash
git status --short
```

- Nunca usar `git add .`.
- Adicionar apenas os arquivos explicitamente pretendidos, com `git add caminho/do/arquivo`.
- Não fazer commit, push, merge, reset, rebase ou checkout destrutivo sem pedido explícito.
- Não usar o editor web do GitHub para alterar arquivos.
- Não apagar nem reorganizar arquivos auxiliares sem identificar sua finalidade.
- Há scripts não rastreados `aplicar_*.py` na raiz do worktree. Eles devem ser preservados até que sua finalidade seja identificada. Não executar, mover, apagar ou adicionar esses scripts automaticamente.
- Há também arquivos não rastreados observados em `apps/backend` e `apps/frontend`; sempre revisar `git status` antes de qualquer operação.

## 10. Limites de autorização

Pedir autorização antes de:
- Alterar ou executar SQL/migrations.
- Modificar schema, RLS, policies, Auth, RPCs, triggers ou dados do Supabase.
- Alterar backend, endpoints, validações ou contratos de API.
- Alterar cálculo, validação, raio ou regras de frete.
- Alterar regras de pedidos, pagamentos, funcionamento ou financeiro.
- Fazer operações destrutivas ou difíceis de reverter.
- Fazer commit, push, merge ou publicar em produção.

Alterações visuais isoladas no frontend podem seguir o fluxo combinado, desde que não alterem regras de negócio ou contratos com o backend.

## 11. Como as IAs devem trabalhar

Ao receber uma tarefa:
1. Ler este documento.
2. Conferir se ele ainda corresponde ao código atual.
3. Pedir/inspecionar apenas os arquivos necessários.
4. Explicar o plano de forma curta.
5. Fazer uma alteração pequena e verificável.
6. Entregar resumo, arquivos alterados, verificações realizadas e pendências.

Não presumir que uma conversa anterior descreve perfeitamente o estado atual do repositório. O código e o Git atuais são a fonte de verdade.

## 12. Pendências de documentação

Os itens abaixo ainda precisam ser conferidos no código ou nos serviços hospedados:
- Inventário completo das rotas de `apps/backend/server.js`.
- Responsabilidade e dependências exatas de cada módulo JavaScript.
- Comando exato para executar os testes do frontend.
- Configuração efetiva de deploy do Render e variáveis configuradas nos ambientes hospedados.
- Estado real das migrations aplicadas no Supabase.
- Mapa das tabelas, relacionamentos, policies e RPCs vigentes.
- Fluxo completo de autenticação e autorização do painel.
- Fluxo completo de criação, atualização, cancelamento e acompanhamento de pedidos.

Não preencher essas lacunas por suposição. Documentar após inspeção.

---

## Histórico de atualização

- **18/12/2026:** primeira versão criada a partir da estrutura local, `package.json`, `.env.example`, `vercel.json`, trechos inspecionados de `server.js` e `supabase.js`, e regras de trabalho já acordadas.

## 13. Segurança das rotas e validações confirmadas

### Pedido manual — POST /api/pedidos/manual
- Exige token Bearer válido do Supabase.
- Valida o usuário com `auth.getUser(token)`.
- Confere vínculo em `restaurante_usuarios` usando `user_id` e `restaurante_id`.
- Não foi identificada, no controller inspecionado, diferenciação de permissões entre proprietário e funcionário.
- Valida restaurante ativo.
- Produtos precisam pertencer ao restaurante e estar disponíveis.
- Preços são consultados no banco e recalculados no servidor.
- Adicionais precisam estar ativos, pertencer ao restaurante e estar vinculados ao produto.
- Frete é calculado no servidor para entregas; retirada não cobra taxa.
- Desconto possui validação e pode ter motivo registrado.
- Formas de pagamento aceitas: Pix, dinheiro e cartão.
- Pedido manual Pix inicia como `pendente_pagamento`; dinheiro e cartão iniciam como `preparando`.
- O servidor define `registro_retroativo` conforme a diferença entre a data da venda e o horário atual.
- Após gravar o pedido, tenta registrar cliente e selo de fidelidade.

### Acompanhamento — GET /api/pedidos/:id/status
- Rota pública, sem autenticação visível no controller.
- Consulta pedido pelo ID.
- Não retorna nome, telefone ou endereço.
- Retorna status, código curto, etapas do andamento e, quando habilitada, previsão de entrega/retirada.
- ATENÇÃO: também retorna total, subtotal, taxa de entrega e forma de pagamento.
- O comentário inicial do controller diz que não retorna valores, mas o JSON efetivamente inclui esses campos. Divergência a revisar.

### Pontos técnicos para revisão futura
1. Avaliar se a rota pública de status deve expor resumo financeiro e forma de pagamento.
2. Avaliar se o sistema precisa distinguir permissões de proprietário e funcionário.
3. Revisar o tratamento de falha no registro de fidelidade após a gravação do pedido manual. Uma falha nessa etapa pode resultar em resposta HTTP 500 mesmo com o pedido já persistido.
4. Revisar políticas RLS do Supabase separadamente. A validação no frontend e os filtros por restaurante não substituem políticas de segurança no banco.

### Testes backend identificados
- `apps/backend/tests/frete.test.js`
- `apps/backend/tests/geocodificacao.test.js`
- `apps/backend/tests/pedidosController.test.js`
- `apps/backend/tests/pedidosIdempotencia.test.js`
- `apps/backend/tests/ruas.test.js`

Não foi identificado, pela listagem dos arquivos, teste dedicado ao controller de pedido manual ou à autenticação.
