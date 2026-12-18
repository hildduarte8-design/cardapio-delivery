# CONTEXTO DO PROJETO: CARDÁPIO DELIVERY

> Documento de referência para desenvolvimento com Claude, ChatGPT e colaboradores.
> Atualizado em 18/12/2026.
> Partes 1 a 10 = **fixo** (arquitetura, regras, método de trabalho). Partes 11 a 17 = **estado vivo** (muda a cada sessão).
> Fatos confirmados apenas. O código e o Git atuais são a fonte de verdade: nada aqui substitui inspecionar antes de alterar.

---

# PARTE FIXA

## 1. Objetivo do produto

Sistema de delivery em evolução para SaaS multi-restaurantes. A Pastel e Batata Imperial é a loja de referência, mas as decisões de arquitetura não devem limitar o produto a um restaurante.

Visão: vitrine/cardápio, pedidos, gestão operacional e módulos administrativos, evoluindo para estoque, fichas técnicas, financeiro e planos/assinaturas.

Princípios:
- Entregar a solução mais simples que resolva o problema real.
- Evitar complexidade prematura; recursos avançados ficam para depois ou para planos pagos.
- **Não refazer o que já funciona.**

## 2. Stack e arquitetura

### Frontend (`apps/frontend`)
- HTML, CSS e JavaScript. Tailwind CSS 3.4.17.
- Páginas: `index.html` (vitrine), `admin.html` (painel), `acompanhar.html` (acompanhamento do pedido).
- Outros: `manifest.json`, `sw.js`, `tailwind.config.js`, `vercel.json`.
- Módulos JS em `apps/frontend/js`, CSS adicional em `apps/frontend/css`, sons em `apps/frontend/sons`.

### Backend (`apps/backend`)
- Node.js com ES Modules (`"type": "module"`), Express 4.
- Inicialização em `server.js`; código em `src/controllers`, `src/services`, `src/utils`, `src/config`.
- Testes com `node:test`.

### Dados e serviços
- Supabase: PostgreSQL e autenticação.
- O backend usa cliente administrativo com `SUPABASE_SERVICE_ROLE_KEY`. **Chave privilegiada: nunca no frontend, logs, commits ou mensagens.**
- Mapbox e OSRM para localização/frete. `web-push` para notificações.

### Hospedagem
- Frontend: Vercel. Backend: Render. Banco/Auth: Supabase.
- Backend: `https://cardapio-delivery-backend.onrender.com`.
- `apps/frontend/vercel.json`: `buildCommand: npm run build`, `outputDirectory: dist`, `cleanUrls: true`.

## 3. Estrutura relevante

```text
.
├── apps/
│   ├── backend/
│   │   ├── server.js
│   │   ├── .env.example
│   │   ├── src/ (config, controllers, services, utils)
│   │   └── tests/
│   └── frontend/
│       ├── index.html, admin.html, acompanhar.html
│       ├── js/, css/, sons/, src/, tests/, dist/
│       ├── package.json
│       └── vercel.json
└── sql/
    ├── migrations numeradas (02 a 32)
    └── schema_multi_tenant.sql
```

### Módulos do frontend (mapa inicial, conferir o código antes de editar)
- Administração: `admin.js`, `admin-state.js`, `admin-utils.js`, `admin-supabase.js`.
- Pedidos: `admin-pedidos.js`, `admin-pedido-manual.js`, `admin-fases.js`.
- Cardápio: `admin-produtos.js`, `admin-editar.js`, `admin-editar-produto.js`, `admin-adicionais.js`.
- Clientes e fidelidade: `admin-clientes.js`, `admin-selos-relatorio.js`.
- Gestão: `admin-painel.js`, `admin-custos.js`, `admin-entrega.js`, `admin-identidade.js`, `admin-avisos.js`.
- Conta/tema: `admin-tema.js`, `admin-sair-conta.js`, `admin-conta-recolhivel.js`.
- Vitrine e localização: `frete-gps.js`, `rua-autocomplete.js`, `vitrine-adicionais.js`.

### Backend: arquivos identificados
- `server.js`: Express, CORS, middlewares, montagem de serviços/rotas. Confirmadas: `/health`, `/api/ruas/buscar`, `/api/geocodificacao/reverso`; inventário completo de rotas ainda por fazer.
- `src/config/supabase.js`: cliente administrativo.
- Controllers: `pedidosController.js`, `pedidosManualController.js`, `pedidosAvisoController.js`, `pedidosStatusController.js`.
- Services: `frete.js`, `funcionamento.js`, `geocodificacao.js`, `pushLojista.js`, `ruas.js`.
- Utils: `clientesSelos.js`, `pedidosUtils.js`.

## 4. Comandos

Pasta base: `~/Documentos/"Cardápio Delivery VsCode"/cardapio-delivery-missao2`

**Frontend** (dentro de `apps/frontend`; `npm run build` na raiz está errado):
```bash
cd apps/frontend && npm run build
cd ../..
```
O build gera `dist/styles.css` com Tailwind e copia páginas, scripts, CSS, manifesto, service worker, ícones e sons para `dist`.

**Backend** (dentro de `apps/backend`):
```bash
npm test
npm start
npm run dev   # reinício automático
```

**Testes do frontend:** há `apps/frontend/tests` (frete GPS e autocomplete). Confirmar o comando em `apps/frontend/tests/package.json` antes de orientar.

## 5. Variáveis de ambiente (nomes, nunca valores)

Do `apps/backend/.env.example` (lista não fechada; confirmar no código quais estão em uso):
- Supabase: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- Mapbox: `MAPBOX_TOKEN`.
- App: `FRONTEND_URL`, `NODE_ENV`, `NODE_VERSION`, `PORT`.
- Push: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- Ruas: `CIDADE_IBGE`.
- OSRM/Mapbox/frete: `OSRM_BASE_URL`, `OSRM_PROFILE`, `MAPBOX_TIMEOUT_MS`, `OSRM_TIMEOUT_MS`, `MAPBOX_MAX_CHAMADAS_MIN`, `MAPBOX_MAX_CHAMADAS_DIA`, `OSRM_MAX_CHAMADAS_MIN`, `FRETE_FATOR_RUA`, `FRETE_MAX_KM_HARD`, `FRETE_CACHE_TTL_MS`, `FRETE_CACHE_MAX`, `FRETE_CB_FALHAS`, `FRETE_CB_PAUSA_MS`.

**Segurança:** nunca compartilhar valores de `.env`, tokens, chaves, credenciais ou dados pessoais.

## 6. Regras de negócio e invariantes

Antes de alterar qualquer uma: localizar a implementação, avaliar impacto em frontend, backend e banco.

**Pedidos**
- Checkout da vitrine envia para `POST /api/pedidos`, com idempotência por `chave_idempotencia`.
- O backend valida dados e valores; **nunca confiar em totais vindos do navegador**.
- Pedido manual em `/api/pedidos/manual`. Entrega ou retirada. Pagamento: dinheiro, Pix, cartão.
- `pendente_pagamento` = aguardando confirmação do Pix.
- Acompanhamento em `acompanhar.html`, com atualização periódica.

**Pedidos retroativos**
- `data_venda` registra o horário da venda; `registro_retroativo` identifica retroativos.
- Distinção entre recentes (até 30 min) e mais antigos.
- Retroativos não entram na fila da cozinha nem disparam alerta de pedido novo.
- Painel e financeiro usam `data_venda` conforme a regra do módulo, não sempre `created_at`.

**Frete e localização**
- Cálculo e validação no backend; taxas por bairro e frete por distância.
- Autocomplete de ruas, geocodificação e GPS.
- Códigos de erro específicos para divergência de frete e endereço fora da área.
- **Não alterar cálculo, limites, raio, fallback ou validação sem autorização e análise do fluxo completo.**

**Funcionamento da loja**
- Serviço `funcionamento.js`. Loja fechada **bloqueia a criação de pedidos no backend**, não só esconde elementos na vitrine.

**Clientes e fidelidade**
- Meta de 10 selos. Ajuste manual exige motivo e gera registro/auditoria. Não remover validações nem trilha de auditoria.

**Financeiro**
- Resultado = vendas de produtos menos despesas. Taxas de entrega tratadas à parte.
- Com frete grátis, o desconto considera primeiro a taxa de entrega.
- Mudança financeira exige conferir filtros de data e tratamento de cancelados, pendentes de pagamento e retroativos.

## 7. Banco de dados e SQL

- SQL em `sql/`: migrations `02` a `32` e `schema_multi_tenant.sql`. Exemplos: `30_idempotencia_pedidos.sql`, `31_horarios_funcionamento.sql`, `32_pedidos_registro_retroativo.sql`.
- **Não executar, editar ou propor aplicação de SQL, schema, RLS, Auth, policies, triggers, RPCs ou dados sem explicar o impacto e pedir autorização.**
- Nunca presumir que um arquivo SQL já foi aplicado. Confirmar o estado real do banco.

## 8. Método de trabalho

### Regras gerais
- Respostas em português do Brasil, diretas, sem explicação longa.
- Verificação essencial, sem testes excessivos.
- Não inventar arquivos, funções, tabelas, colunas, rotas ou comportamentos.
- Não refatorar o que não é da tarefa; sem dependências ou abstrações desnecessárias; preservar a identidade visual.

### Economia de tokens
- **Pedir saídas pontuais** (`grep`, `sed -n 'X,Yp'`), nunca arquivo inteiro nem zip do projeto.
- Investigar só o necessário para a tarefa, não o repositório todo.

### Plano proporcional à tarefa
- **Ajuste visual isolado no frontend:** basta uma linha de plano e seguir o fluxo combinado.
- **Backend, banco, SQL, Auth, RLS, frete, pagamentos, funcionamento, financeiro ou algo difícil de reverter:** apresentar antes (1) o que muda, (2) arquivos afetados, (3) como funciona, (4) riscos, (5) como será verificado, e **esperar autorização**.

### Padrão de entrega
- Script `aplicar_*.py` que troca trechos exatos e **aborta sem alterar nada** se algum não casar; roda `node --check` antes de gravar.
- **Criar o arquivo pelo VS Code**, nunca colar código no terminal.
- Entregar arquivos completos e prontos para colar, não trechos soltos.

### Fluxo de cada etapa
1. `python3 aplicar_x.py`
2. `git diff --stat`
3. `cd apps/frontend && npm run build`, depois `cd ../..`
4. Commit só com os arquivos da tarefa
5. Push só com aval

Ao final de cada entrega: resumo, arquivos alterados, o que foi testado, o que não foi, pendências. Conferir Vercel Preview e testar no celular (preferir janela anônima) quando aplicável.

## 9. Regras de Git e ambiente

- Repo: `hildduarte8-design/cardapio-delivery`. Branch de trabalho: `main`.
- Antes de qualquer operação Git: `git branch --show-current`. Antes de editar: `git status --short`.
- **Nunca `git add .`.** Adicionar só `git add caminho/do/arquivo`.
- Sem commit, push ou merge sem autorização explícita.
- **Sem `git reset`** (usar `git revert`). Sem rebase nem checkout destrutivo sem pedido explícito.
- Não usar o editor web do GitHub.
- Push: Username `hildduarte8-design`, token **só no campo Password**.
- Arquivos sem rastreamento a **ignorar e preservar** (não executar, mover, apagar nem adicionar): `aplicar_*.py`, `apps/*/package-lock.json`, `apps/frontend/index.antes-loja-aberta.html`. Os scripts `aplicar_tema_cores.py` e `aplicar_remover_tema.py` não valem mais.
- A validação visual é feita na Vercel após o push, porque o admin local pede login.

## 10. Limites de autorização

Pedir autorização antes de: SQL/migrations; schema, RLS, policies, Auth, RPCs, triggers ou dados do Supabase; backend, endpoints, validações ou contratos de API; frete; regras de pedidos, pagamentos, funcionamento ou financeiro; operações destrutivas; commit, push, merge ou publicação.

Alterações visuais isoladas no frontend seguem o fluxo combinado, desde que não toquem regras de negócio nem contratos com o backend.

**Ao receber uma tarefa:** ler este documento, conferir se ainda corresponde ao código, pedir só o necessário, plano curto, alteração pequena e verificável.

---

# ESTADO VIVO (atualizar a cada sessão)

## 11. Meta e ambiente atual

- **Meta:** sistema funcionando na loja própria (Imperial) ainda em dezembro.
- Auditoria completa (RLS) e testes extensos ficam para o final, mas são **obrigatórios antes do segundo restaurante**.

## 12. Publicado (14 a 17/12)

| Commit | O que fez |
|---|---|
| `d9452bf`, `581957d` | Primeira tentativa de tema. Não ficou bom |
| `b21d187` | Remove o tema antigo e mantém "Sair da conta" (`js/admin-sair-conta.js`) |
| `81ffe05` | Tema claro/escuro, etapa 1: fundo, menu, abas, cabeçalho, chave. Claro é o padrão. Salvo em `localStorage` (`cardapio-admin-theme`, atributo `data-admin-theme`) |
| `86a3589` | Aba Clientes: lista enxuta que expande ao clicar, paginação de 20 |
| `3ccbf55` | Avatar da conta no cabeçalho (abre Gestão › Conta). Tema e Sair da conta só nessa aba. `js/admin-tema.js` reescrito |
| `b7bf363` | Aba Conta: 4 blocos HTML recolhíveis (`details.conta-acordeao`) |
| `cdce703` | 5 cartões montados por JS também recolhíveis (`js/admin-conta-recolhivel.js`). Publicado |
| `1e28a71` | Publicou a documentação (`CONTEXTO_PROJETO.md`) |

**Tema:** o admin é bege/terracota, vindo de blocos "Stitch: tema claro" com cores fixas e ~160 `!important`. O modo escuro cobre só a estrutura geral. Próximas etapas por aba: Painel, Pedidos, Clientes, Cardápio, Gestão/Financeiro/Entrega, sino. Cada uma sobrescreve com `html[data-admin-theme="dark"] #tela-admin ...` e `!important`. O escuro é conforto, não bloqueio.

## 13. Validações pendentes (aguardando resultado do Hild)

- **Aba Conta recolhível:** 9 blocos fechados (Avisos, WhatsApp, Pix, Horário, Previsão, Imagens, Cores, Segurança, Aparência e sessão). Conferir prévias de logo e banner, Salvar cores, Salvar horários, Pix, WhatsApp e status dos Avisos.
- **Horários: único bloqueador técnico do lançamento.** O banco só tinha segunda-feira aberta. Marcar os dias certos, salvar e recarregar.
- Pedido público de ponta a ponta no celular (entrega com adicional, Pix e dinheiro, acompanhamento).
- Sino, aba Clientes (ficha, WhatsApp, selos), fechamento do dia batendo com "Hoje" do Painel, resultado do teste do combo.

## 14. Venda para outros restaurantes (conversado, sem decisão)

- Sistema único com domínio próprio: cardápio em `seudominio.com.br/nomedaloja` (mais simples) ou subdomínio; painel em `admin.seudominio.com.br`. Sem conta Vercel nem domínio por restaurante.
- Vercel Hobby é só uso não comercial. Para vender, contar com o Pro (~US$ 20/mês por conta, não por restaurante).
- Antes de implementar, conferir como o código identifica a loja pelo link (hoje `?r=imperial`).
- Auditoria de RLS obrigatória antes do segundo cliente.

## 15. Segurança: consulta RLS de 09/12

**OK no sistema novo:** `clientes`, `pedidos`, `produtos`, `adicionais`, `bairros`, `restaurantes`, `push_aparelhos` e fotos, isolados por `meus_restaurantes()`.

**PROBLEMA (app antigo delivery-control, mesmo projeto Supabase):** políticas públicas abertas em `customers`, `products`, `store_settings` e `orders`; sem RLS em `expenses`, `recipes`, `sales`, `shopping_list` e `stock`. A chave pública está no JS do site e há dado pessoal de clientes antigos (LGPD). Verificação opcional pendente: `selos_log` é `SECURITY DEFINER` executável por visitante.

## 16. Migração do app antigo (em andamento)

O Hild ainda usa o delivery-control. Plano: mover para outro projeto Supabase (organização da esposa, `delivery-control-legado`, região São Paulo) e depois limpar o projeto atual.

Contagens atuais: customers 15, orders 58, products 23, store_settings 1, expenses 2, recipes 1, sales 0, shopping_list 10, stock 4. Storage: `product-images` 24 arquivos (app antigo), `imagens-restaurantes` 6 (sistema novo, ficam).

No app antigo, URL e chave do Supabase estão só em `js/storage.js`, linhas 3 e 4 (único ponto a trocar, mais as variáveis da função da pasta `api`, a conferir).

**Falta fazer, em ordem:**
1. **Passo E**, no repo novo (rodar na pasta `cardapio-delivery-missao2`):
   `grep -rnE "store_settings|from\(['\"](orders|products|customers|sales|stock|expenses|recipes|shopping_list)['\"]\)" apps --exclude-dir=node_modules --exclude-dir=dist | head -20`
2. **Instalar o `pg_dump`**. Falta a saída de `grep PRETTY_NAME /etc/os-release` e de `show server_version;` (SQL Editor do projeto atual); o `pg_dump` precisa ser da mesma versão ou mais novo.
3. `pg_dump` das 9 tabelas para `legado.sql` (`--no-owner --no-privileges`), **fora da pasta do repo**, e restaurar com `psql` no projeto novo. Dados de conexão pela aba Session pooler. **Senhas e strings nunca no chat.** No `pg_dump` e no `psql`, passar host, porta, usuário e banco em parâmetros separados e usar `-W` para digitar a senha no prompt interativo. Nunca colocar a senha nem a string completa de conexão no comando, para não ficar no histórico do terminal.
4. Conferir as contagens no projeto novo.
5. SQL para as 5 tabelas sem política recuperarem acesso no projeto novo (o RLS automático vai bloqueá-las).
6. Copiar os 24 arquivos de `product-images` e ajustar os endereços das imagens.
7. Trocar URL e chave no `js/storage.js` do delivery-control, publicar na Vercel e usar alguns dias conferindo.
8. **Só então**, com autorização e backup: fechar o projeto atual (RLS nas 5 tabelas e remover políticas públicas). O rascunho do SQL precisa ser reapresentado para autorização.

Apagar o `legado.sql` ao terminar (tem dados de clientes).

## 17. Fila, nesta ordem

1. Horários e pedido público de ponta a ponta no celular (ensaio de abertura).
2. Migração do app antigo (parte 16), na mesma semana. A loja pode começar a vender antes de ela terminar.
3. Divulgar o link só ao público do Hild, sem anúncio pago, com o admin aberto no balcão.
4. Saldo do mês no Painel (opcional; exige autorização para ler despesas).
5. Clientes: produtos favoritos na ficha. Cadastro manual só depois de definir a identificação de cliente por dispositivo.
6. Tema escuro: etapas 2 a 7, por aba.
7. No final: auditoria completa (RLS) e testes extensos.
8. Depois: estoque (e aviso de estoque baixo no sino), promoção por período, "mais vendidos" na vitrine, multi-restaurante, assinaturas.

---

# PENDÊNCIAS DE DOCUMENTAÇÃO

Conferir no código ou nos serviços hospedados, sem preencher por suposição:
- Inventário completo das rotas de `server.js`.
- Responsabilidade e dependências de cada módulo JS.
- Comando exato dos testes do frontend.
- Configuração de deploy do Render e variáveis nos ambientes hospedados.
- Estado real das migrations aplicadas no Supabase.
- Mapa de tabelas, relacionamentos, policies e RPCs vigentes.
- Fluxo de autenticação e autorização do painel.
- Fluxo completo de criação, atualização, cancelamento e acompanhamento de pedidos.

---

## Ao abrir um novo chat

**Não alterar nada por conta própria.** Primeiro, ler a tarefa que o Hild trouxe.
- Se for um assunto novo ou avulso, seguir o método de trabalho (parte 8) e pedir só o necessário.
- Se for continuidade da fila (parte 17), perguntar em qual passo da parte 13 ou da parte 16 ele está e esperar a saída dos comandos.

## Histórico

- **18/12/2026 (ajustes finais):** commits `cdce703` e `1e28a71` marcados como publicados; `pg_dump`/`psql` com `-W` e sem senha no comando; abertura de novo chat verifica a tarefa antes de perguntar sobre a fila.
- **18/12/2026:** versão unificada (arquitetura e regras do documento do GPT + estado vivo de 17/12 + método de trabalho com plano proporcional e economia de tokens).
- **17/12/2026:** contexto de sessão (commits, validações, migração, fila).
