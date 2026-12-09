// Sino de avisos do admin: lista os avisos ativos a partir do que o painel já carregou.
// Não toca som nem push (isso continua em admin-pedidos.js e admin-avisos.js).
// Cada tipo de aviso é uma regra independente em REGRAS: estoque baixo entra depois como mais uma.
import { state } from './admin-state.js';
import { esc } from './admin-utils.js';

const INTERVALO_MS = 5000;
const MIN_NOVO = 10;          // depois disso, o pedido sem atendimento vira "sem atendimento"
const MIN_PIX = 15;
const MIN_PREPARO = 40;
const MAX_IDADE_MIN = 12 * 60; // ignora pedidos muito antigos para não virar ruído
const SILENCIO_INICIAL_MS = 10000; // não balança por pedidos que já estavam na tela ao abrir
const ENCERRADOS = ['entregue', 'cancelado'];
const STATUS_ACAO = ['pendente_pagamento', 'pago'];
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const inicio = Date.now();

function minutosDesde(pedido) {
  const bruto = pedido.created_at || pedido.criado_em || pedido.data_venda;
  const t = new Date(bruto || 0).getTime();
  if (!t) return null;
  return Math.floor((Date.now() - t) / 60000);
}

function quem(pedido) {
  const nome = pedido.cliente_nome || pedido.nome_cliente || pedido.nome;
  return typeof nome === 'string' && nome.trim() ? nome.trim() : 'Cliente';
}

function valor(pedido) {
  const v = Number(pedido.total ?? pedido.valor_total);
  return Number.isFinite(v) && v > 0 ? ' · ' + brl.format(v) : '';
}

function regraPedidos() {
  const saida = [];

  for (const p of state.pedidos || []) {
    if (p.registro_retroativo || ENCERRADOS.includes(p.status)) continue;

    const min = minutosDesde(p);
    if (min === null || min < 0 || min > MAX_IDADE_MIN) continue;

    const base = `${quem(p)}${valor(p)}`;

    if (p.status === 'pendente_pagamento' && p.pagamento_avisado_em) {
      saida.push({ id: 'pg-' + p.id, nivel: 'urgente', icone: '💸', titulo: 'Cliente avisou o pagamento', texto: `${base} · confirme o Pix`, aba: 'pedidos' });
    } else if (!p.aceito_em && STATUS_ACAO.includes(p.status)) {
      if (min < MIN_NOVO) {
        saida.push({ id: 'novo-' + p.id, nivel: 'urgente', icone: '🛎️', titulo: 'Novo pedido', texto: `${base} · há ${min} min`, aba: 'pedidos' });
      } else {
        saida.push({ id: 'parado-' + p.id, nivel: 'atencao', icone: '⏰', titulo: 'Pedido sem atendimento', texto: `${base} · há ${min} min`, aba: 'pedidos' });
      }
    } else if (p.status === 'pendente_pagamento' && p.aceito_em && min >= MIN_PIX) {
      saida.push({ id: 'pix-' + p.id, nivel: 'atencao', icone: '⏳', titulo: 'Pix aguardando pagamento', texto: `${base} · há ${min} min`, aba: 'pedidos' });
    } else if (p.status === 'preparando' && min >= MIN_PREPARO) {
      saida.push({ id: 'prep-' + p.id, nivel: 'atencao', icone: '🍳', titulo: 'Preparando há muito tempo', texto: `${base} · pedido de ${min} min atrás`, aba: 'pedidos' });
    }
  }

  return saida;
}

function regraPausados() {
  const pausados = (state.produtos || []).filter((p) => p.disponivel === false).length;
  if (!pausados) return [];
  return [{
    id: 'pausados',
    nivel: 'info',
    icone: '⏸️',
    titulo: pausados === 1 ? '1 produto pausado' : `${pausados} produtos pausados`,
    texto: 'Confira se algum deveria estar disponível',
    aba: 'produtos'
  }];
}

const REGRAS = [regraPedidos, regraPausados];
const PESO = { urgente: 0, atencao: 1, info: 2 };

function avisos() {
  let todos = [];
  for (const regra of REGRAS) {
    try { todos = todos.concat(regra()); } catch (erro) { console.warn('[SINO] regra falhou:', erro); }
  }
  return todos.sort((a, b) => PESO[a.nivel] - PESO[b.nivel]);
}

// ---------- Interface ----------

let botao = null;
let badge = null;
let painel = null;
let aberto = false;
let urgentesAnteriores = null;

function injetarCss() {
  if (document.getElementById('sino-css')) return;
  const estilo = document.createElement('style');
  estilo.id = 'sino-css';
  estilo.textContent = `
    .admin-header { display:flex; align-items:center; justify-content:space-between; gap:10px; }
    .admin-header .admin-rest-info { min-width:0; }
    #sino-btn { position:relative; flex:none; width:44px; height:44px; display:flex; align-items:center; justify-content:center;
      border:1px solid #f0dfd7; border-radius:12px; background:#fff8f4; color:#795345; cursor:pointer; padding:0; }
    #sino-btn svg { width:22px; height:22px; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
    #sino-badge { position:absolute; top:-6px; right:-6px; min-width:20px; height:20px; padding:0 5px; border-radius:999px;
      background:#c0392b; color:#fff; font-size:11px; font-weight:800; align-items:center; justify-content:center; display:none; }
    @keyframes sino-balanca { 0%,100%{transform:rotate(0)} 20%{transform:rotate(-14deg)} 40%{transform:rotate(12deg)} 60%{transform:rotate(-8deg)} 80%{transform:rotate(5deg)} }
    #sino-btn.sino-balanca svg { animation: sino-balanca .7s ease; transform-origin: 50% 10%; }
    @media (prefers-reduced-motion: reduce) { #sino-btn.sino-balanca svg { animation:none; } }
    #sino-painel { position:fixed; z-index:10000; overflow:auto; display:none; padding:6px; background:#ffffff; color:#38251e;
      border:1px solid #f0dfd7; border-radius:14px; box-shadow:0 12px 30px rgba(74,43,29,.2); }
    #sino-painel .sino-titulo { padding:8px 10px 4px; font-size:12px; font-weight:800; letter-spacing:.04em; text-transform:uppercase; color:#88766e; }
    #sino-painel .sino-vazio { margin:0; padding:22px 12px; text-align:center; font-weight:700; }
    #sino-painel .sino-item { display:flex; align-items:flex-start; gap:10px; width:100%; min-height:52px; padding:10px; margin-top:4px;
      border:0; border-left:4px solid transparent; border-radius:10px; background:#fffaf7; color:inherit; text-align:left; cursor:pointer; }
    #sino-painel .sino-urgente { border-left-color:#c0392b; background:#fff3f1; }
    #sino-painel .sino-atencao { border-left-color:#d98a00; background:#fff8ea; }
    #sino-painel .sino-info { border-left-color:#c9b5ab; }
    #sino-painel .sino-ico { font-size:20px; line-height:1.2; }
    #sino-painel .sino-txt { display:flex; flex-direction:column; min-width:0; }
    #sino-painel .sino-txt b { font-size:14px; }
    #sino-painel .sino-txt small { font-size:12px; color:#6f5a51; overflow-wrap:anywhere; }
  `;
  document.head.appendChild(estilo);
}

function montar() {
  if (document.getElementById('sino-btn')) return true;
  const cabecalho = document.querySelector('.admin-header');
  if (!cabecalho) return false;

  injetarCss();

  botao = document.createElement('button');
  botao.id = 'sino-btn';
  botao.type = 'button';
  botao.setAttribute('aria-haspopup', 'true');
  botao.setAttribute('aria-expanded', 'false');
  botao.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>' +
    '<span id="sino-badge"></span>';
  cabecalho.appendChild(botao);
  badge = botao.querySelector('#sino-badge');

  painel = document.createElement('div');
  painel.id = 'sino-painel';
  painel.setAttribute('role', 'region');
  painel.setAttribute('aria-label', 'Avisos');
  document.body.appendChild(painel);

  botao.addEventListener('click', () => (aberto ? fechar() : abrir()));

  painel.addEventListener('click', (evento) => {
    const item = evento.target.closest('[data-sino-ir]');
    if (!item) return;
    fechar();
    const aba = document.querySelector(`#abas [data-aba="${item.dataset.sinoIr}"]`);
    if (aba) aba.click();
  });

  document.addEventListener('click', (evento) => {
    if (aberto && !painel.contains(evento.target) && !botao.contains(evento.target)) fechar();
  });

  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && aberto) fechar();
  });

  window.addEventListener('resize', () => { if (aberto) posicionar(); });

  return true;
}

function posicionar() {
  const r = botao.getBoundingClientRect();
  const largura = Math.min(360, window.innerWidth - 16);
  const esquerda = Math.max(8, Math.min(r.right - largura, window.innerWidth - largura - 8));
  painel.style.width = largura + 'px';
  painel.style.left = esquerda + 'px';
  painel.style.top = (r.bottom + 6) + 'px';
  painel.style.maxHeight = Math.max(160, window.innerHeight - r.bottom - 20) + 'px';
}

function renderPainel(lista) {
  if (!lista.length) {
    painel.innerHTML = '<p class="sino-vazio">Tudo em dia! ✅</p>';
    return;
  }

  painel.innerHTML =
    '<div class="sino-titulo">Avisos</div>' +
    lista.map((a) => `
      <button type="button" class="sino-item sino-${esc(a.nivel)}" data-sino-ir="${esc(a.aba)}">
        <span class="sino-ico">${a.icone}</span>
        <span class="sino-txt"><b>${esc(a.titulo)}</b><small>${esc(a.texto)}</small></span>
      </button>`).join('');
}

function abrir() {
  aberto = true;
  botao.setAttribute('aria-expanded', 'true');
  renderPainel(avisos());
  posicionar();
  painel.style.display = 'block';
}

function fechar() {
  aberto = false;
  botao.setAttribute('aria-expanded', 'false');
  painel.style.display = 'none';
}

function balancar() {
  botao.classList.remove('sino-balanca');
  void botao.offsetWidth;
  botao.classList.add('sino-balanca');
  setTimeout(() => botao.classList.remove('sino-balanca'), 800);
}

function atualizar() {
  if (!montar()) return;

  const lista = avisos();
  const contaveis = lista.filter((a) => a.nivel !== 'info').length;

  badge.textContent = contaveis > 99 ? '99+' : String(contaveis);
  badge.style.display = contaveis ? 'flex' : 'none';
  botao.setAttribute(
    'aria-label',
    contaveis ? `Notificações: ${contaveis} ${contaveis === 1 ? 'aviso' : 'avisos'}` : 'Notificações: tudo em dia'
  );

  const urgentes = new Set(lista.filter((a) => a.nivel === 'urgente').map((a) => a.id));

  if (urgentesAnteriores === null || Date.now() - inicio < SILENCIO_INICIAL_MS) {
    urgentesAnteriores = urgentes;
  } else {
    for (const id of urgentes) {
      if (!urgentesAnteriores.has(id)) { balancar(); break; }
    }
    urgentesAnteriores = urgentes;
  }

  if (aberto) renderPainel(lista);
}

document.addEventListener('admin:produtos-renderizados', atualizar);
document.addEventListener('admin:produtos-carregados', atualizar);
setInterval(atualizar, INTERVALO_MS);
atualizar();
