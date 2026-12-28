// Aba "Painel": números de vendas calculados no navegador a partir da tabela pedidos.
// Só lê dados (RLS já limita ao restaurante do usuário). Não altera nada no banco.
import { sb } from './admin-supabase.js';
import { state } from './admin-state.js';
import { $, brl, esc, tratarErro } from './admin-utils.js';

const PERIODOS = { 1: 'Hoje', 7: '7 dias', 30: '30 dias', mes: 'Mês' };
const LIMITE_PEDIDOS = 1000;
const INTERVALO_ATUALIZACAO_MS = 60000;

let periodo = 1; // 1 | 7 | 30 | 'mes'
let mesEscolhido = { ano: new Date().getFullYear(), mes: new Date().getMonth() + 1 };
let pedidos = [];
let pedidosOperacionais = [];
let carregando = false;
let recarregar = false;
let timer = null;

// ---------- Regras de contagem ----------
const forma = (p) => String(p.forma_pagamento || '').trim().toLowerCase();
const pagaNaEntrega = (p) => p.status === 'pendente_pagamento' && ['dinheiro', 'cartao', 'cartão'].includes(forma(p));
const aguardandoPix = (p) => p.status === 'pendente_pagamento' && !pagaNaEntrega(p);
// Conta como venda: tudo que não foi cancelado e não está esperando Pix
const ehVenda = (p) => p.status !== 'cancelado' && !aguardandoPix(p);
const valor = (p) => Number(p.total) || 0;

function itensDe(p) {
  try {
    const itens = typeof p.itens === 'string' ? JSON.parse(p.itens) : p.itens;
    return Array.isArray(itens) ? itens : [];
  } catch (e) { return []; }
}

// ---------- Datas (sempre no fuso do aparelho) ----------
function inicioDoDia(base = new Date(), voltarDias = 0) {
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - voltarDias);
  return d;
}
const chaveDia = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

function intervalo() {
  if (periodo === 'mes') {
    return {
      inicio: new Date(mesEscolhido.ano, mesEscolhido.mes - 1, 1),
      fim: new Date(mesEscolhido.ano, mesEscolhido.mes, 1)
    };
  }
  return { inicio: inicioDoDia(new Date(), periodo - 1), fim: null };
}

const chaveMes = (ano, mes) => `${ano}-${String(mes).padStart(2, '0')}`;
const ehMesAtual = () => {
  const n = new Date();
  return mesEscolhido.ano === n.getFullYear() && mesEscolhido.mes === n.getMonth() + 1;
};

function nomeDoMes() {
  const t = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
    .format(new Date(mesEscolhido.ano, mesEscolhido.mes - 1, 1));
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function deslocarMes(delta) {
  const d = new Date(mesEscolhido.ano, mesEscolhido.mes - 1 + delta, 1);
  const hoje = new Date();
  if (d > new Date(hoje.getFullYear(), hoje.getMonth(), 1)) return; // sem meses futuros
  mesEscolhido = { ano: d.getFullYear(), mes: d.getMonth() + 1 };
  carregarPainel();
}

function escolherMes(texto) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(texto || ''));
  if (!m) return;
  const ano = Number(m[1]), mes = Number(m[2]);
  if (mes < 1 || mes > 12 || ano < 2020) return;
  const hoje = new Date();
  if (new Date(ano, mes - 1, 1) > new Date(hoje.getFullYear(), hoje.getMonth(), 1)) return;
  mesEscolhido = { ano, mes };
  carregarPainel();
}

function rotuloDia(d, curto) {
  if (curto) return new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(d).replace('.', '');
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function compacto(v) {
  return v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v));
}

// ---------- Dados ----------
export async function carregarPainel() {
  if (!sb || !state.rest) return;
  if (carregando) { recarregar = true; return; } // pedido de nova busca enquanto outra roda
  carregando = true;
  try {
    const { inicio, fim } = intervalo();
    const desde = periodo === 'mes' ? inicio : inicioDoDia(new Date(), Math.max(periodo, 7) - 1);
    let consultaVendas = sb
      .from('pedidos')
      .select('id, status, total, data_venda, forma_pagamento, bairro_id, itens, registro_retroativo')
      .eq('restaurante_id', state.rest.id)
      .gte('data_venda', desde.toISOString());

    let consultaOperacional = sb
      .from('pedidos')
      .select('id, status, total, created_at, forma_pagamento')
      .eq('restaurante_id', state.rest.id)
      .eq('registro_retroativo', false)
      .gte('created_at', desde.toISOString());

    if (fim) {
      consultaVendas = consultaVendas.lt('data_venda', fim.toISOString());
      consultaOperacional = consultaOperacional.lt('created_at', fim.toISOString());
    }

    const [resultadoVendas, resultadoOperacional] = await Promise.all([
      consultaVendas.order('data_venda', { ascending: false }).limit(LIMITE_PEDIDOS),
      consultaOperacional.order('created_at', { ascending: false }).limit(LIMITE_PEDIDOS)
    ]);

    const error = resultadoVendas.error || resultadoOperacional.error;

    if (error) {
      tratarErro(error, 'Não foi possível carregar o painel.');
      $('painel-conteudo').innerHTML = '<p class="dash-vazio">Não foi possível carregar os números. Toque em "Atualizar" para tentar de novo.</p>' +
        '<p style="margin-top:12px"><button type="button" class="dash-btn" data-atualizar>Atualizar</button></p>';
      return;
    }
    pedidos = resultadoVendas.data || [];
    pedidosOperacionais = resultadoOperacional.data || [];
    renderPainel();
  } finally {
    carregando = false;
    if (recarregar) { recarregar = false; carregarPainel(); }
  }
}

// ---------- Cálculo ----------
function calcular() {
  const { inicio, fim } = intervalo();
  const vendasNoPeriodo = pedidos.filter((p) => {
    const d = new Date(p.data_venda || p.created_at);
    return d >= inicio && (!fim || d < fim);
  });
  const operacionaisNoPeriodo = pedidosOperacionais.filter((p) => {
    const d = new Date(p.created_at);
    return d >= inicio && (!fim || d < fim);
  });

  const vendas = vendasNoPeriodo.filter(ehVenda);
  const faturamento = vendas.reduce((s, p) => s + valor(p), 0);

  const aPix = operacionaisNoPeriodo.filter(aguardandoPix);
  const andamento = operacionaisNoPeriodo.filter((p) => !['entregue', 'cancelado'].includes(p.status));

  const agrupar = (lista, chave) => {
    const mapa = new Map();
    lista.forEach((x) => {
      const [k, q, v] = chave(x);
      const atual = mapa.get(k) || { q: 0, v: 0 };
      atual.q += q; atual.v += v;
      mapa.set(k, atual);
    });
    return [...mapa.entries()].sort((a, b) => b[1].q - a[1].q || b[1].v - a[1].v);
  };

  const produtos = agrupar(
    vendas.flatMap((p) => itensDe(p)),
    (i) => [String(i.nome || 'Item'), Number(i.qtd ?? i.quantidade) || 0, 0]
  ).slice(0, 5);

  const rotuloForma = (p) => ({ pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', 'cartão': 'Cartão' }[forma(p)] || 'Outros');
  const pagamentos = agrupar(vendas, (p) => [rotuloForma(p), 1, valor(p)]);

  const nomeBairro = (id) => (state.bairros.find((b) => String(b.id) === String(id)) || {}).nome || 'Outros';
  const bairros = agrupar(vendas, (p) => [nomeBairro(p.bairro_id), 1, valor(p)]).slice(0, 5);

  const recentes = [...vendas]
    .sort((a, b) => new Date(b.data_venda || b.created_at) - new Date(a.data_venda || a.created_at))
    .slice(0, 5)
    .map((p) => ({
      quando: new Date(p.data_venda || p.created_at).toLocaleString('pt-BR', {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
      }),
      forma: rotuloForma(p),
      valor: valor(p),
      retro: p.registro_retroativo === true
    }));

  return {
    vendas, faturamento, aPix, andamento, bairros, pagamentos, produtos, recentes,
    cancelados: operacionaisNoPeriodo.filter((p) => p.status === 'cancelado').length,
    ticket: vendas.length ? faturamento / vendas.length : 0
  };
}

function barras(colunas) {
  const maximo = Math.max(...colunas.map((c) => c.v), 0);
  return '<div class="dash-barras">' + colunas.map((c) => {
    const altura = maximo > 0 && c.v > 0 ? Math.max(3, Math.round((c.v / maximo) * 100)) : 0;
    return `<div class="dash-col" title="${esc(c.titulo)}">
      <span>${c.v > 0 ? esc(compacto(c.v)) : ''}</span>
      <div class="dash-area"><div class="dash-barra" style="height:${altura}%"></div></div>
      <span>${esc(c.rotulo)}</span></div>`;
  }).join('') + '</div>';
}

function listaDeDias() {
  if (periodo === 'mes') {
    const total = new Date(mesEscolhido.ano, mesEscolhido.mes, 0).getDate();
    return Array.from({ length: total }, (_, i) => new Date(mesEscolhido.ano, mesEscolhido.mes - 1, i + 1));
  }
  const n = periodo === 1 ? 7 : periodo;
  return Array.from({ length: n }, (_, i) => inicioDoDia(new Date(), n - 1 - i));
}

function graficoPorDia() {
  const dias = listaDeDias();
  const passo = dias.length > 14 ? 5 : 1;
  const colunas = dias.map((dia, pos) => {
    const total = pedidos
      .filter((p) => ehVenda(p) && chaveDia(new Date(p.data_venda || p.created_at)) === chaveDia(dia))
      .reduce((soma, p) => soma + valor(p), 0);
    return {
      v: total,
      titulo: `${rotuloDia(dia, false)}: ${brl.format(total)}`,
      rotulo: pos % passo === 0 || pos === dias.length - 1 ? rotuloDia(dia, dias.length <= 7) : ''
    };
  });
  return barras(colunas);
}

function graficoPorHora(vendas) {
  if (!vendas.length) return '<p class="dash-vazio">Ainda não há vendas hoje.</p>';
  const porHora = new Array(24).fill(0);
  vendas.forEach((p) => { porHora[new Date(p.data_venda || p.created_at).getHours()] += valor(p); });
  const horas = porHora.map((v, h) => (v > 0 ? h : -1)).filter((h) => h >= 0);
  const de = Math.min(...horas), ate = Math.max(...horas);
  const colunas = [];
  for (let h = de; h <= ate; h++) {
    colunas.push({ v: porHora[h], titulo: `${h}h: ${brl.format(porHora[h])}`, rotulo: (ate - de > 11 && (h - de) % 2) ? '' : `${h}h` });
  }
  return barras(colunas);
}

const lista = (itens, vazio) => itens.length
  ? '<ul class="dash-lista">' + itens.join('') + '</ul>'
  : `<p class="dash-vazio">${vazio}</p>`;

// ---------- Tela ----------
function renderPainel() {
  const r = calcular();
  const rotuloPeriodo = periodo === 1 ? 'hoje' : periodo === 'mes' ? `em ${nomeDoMes()}` : `nos últimos ${periodo} dias`;
  const hoje = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  const periodos = Object.entries(PERIODOS).map(([dias, nome]) =>
    `<button type="button" class="dash-btn" data-periodo="${dias}" aria-pressed="${String(dias) === String(periodo)}">${nome}</button>`).join('');

  const totalPix = r.aPix.reduce((s, p) => s + valor(p), 0);

  $('painel-conteudo').innerHTML = `
    <div class="dash-topo">
      <div><h2>Painel de Vendas</h2><span class="dash-d">Acompanhe o desempenho da sua loja · ${esc(hoje)}</span></div>
      <button type="button" class="dash-btn" data-atualizar>Atualizar</button>
    </div>
    <div class="dash-periodos">${periodos}</div>
    ${periodo === 'mes' ? `<div class="dash-mes">
      <button type="button" class="dash-btn" data-mes-delta="-1" aria-label="Mês anterior">◄</button>
      <label class="dash-mes-rotulo">📅 ${esc(nomeDoMes())}
        <input type="month" value="${chaveMes(mesEscolhido.ano, mesEscolhido.mes)}" max="${chaveMes(new Date().getFullYear(), new Date().getMonth() + 1)}" data-mes-input aria-label="Escolher mês" />
      </label>
      <button type="button" class="dash-btn" data-mes-delta="1" aria-label="Próximo mês" ${ehMesAtual() ? 'disabled' : ''}>►</button>
    </div>` : ''}
    ${(pedidos.length >= LIMITE_PEDIDOS || pedidosOperacionais.length >= LIMITE_PEDIDOS) ? '<p class="dash-aviso dash-atencao">Há muitos pedidos no período: o painel considera só os 1.000 mais recentes, então os números podem estar incompletos.</p>' : ''}

    <div class="dash-grade">
      <div class="dash-k"><span class="dash-l">Faturamento</span><span class="dash-n">${brl.format(r.faturamento)}</span></div>
      <div class="dash-k"><span class="dash-l">Pedidos</span><span class="dash-n">${r.vendas.length}</span></div>
      <div class="dash-k"><span class="dash-l">Ticket médio</span><span class="dash-n">${brl.format(r.ticket)}</span></div>
      <button type="button" class="dash-k" data-ir-pedidos><span class="dash-l">Em andamento</span><span class="dash-n">${r.andamento.length}</span></button>
      <button type="button" class="dash-k ${r.aPix.length ? 'dash-alerta' : ''}" data-ir-pedidos><span class="dash-l">Aguardando Pix</span><span class="dash-n">${r.aPix.length ? `${r.aPix.length} · ${brl.format(totalPix)}` : '0'}</span></button>
      <div class="dash-k"><span class="dash-l">Cancelados</span><span class="dash-n">${r.cancelados}</span></div>
    </div>

    <div class="dash-bloco">
      <h3>${periodo === 1 ? 'Faturamento dos últimos 7 dias' : periodo === 'mes' ? `Faturamento por dia (${esc(nomeDoMes())})` : `Faturamento por dia (${PERIODOS[periodo]})`}</h3>
      ${graficoPorDia()}
    </div>
    ${periodo === 1 ? `<div class="dash-bloco"><h3>Vendas por hora (hoje)</h3>${graficoPorHora(r.vendas)}</div>` : ''}

    <div class="dash-bloco"><h3>Mais vendidos ${rotuloPeriodo}</h3>
      ${lista(r.produtos.map(([nome, d]) => `<li><span>${esc(nome)}</span><strong>${d.q}x</strong></li>`), 'Sem vendas no período.')}</div>
    <div class="dash-bloco"><h3>Formas de pagamento ${rotuloPeriodo}</h3>
      ${lista(r.pagamentos.map(([nome, d]) => `<li><span>${esc(nome)} · ${d.q} ${d.q === 1 ? 'pedido' : 'pedidos'}</span><strong>${brl.format(d.v)}</strong></li>`), 'Sem vendas no período.')}</div>
    <div class="dash-bloco"><h3>Bairros que mais pedem ${rotuloPeriodo}</h3>
      ${lista(r.bairros.map(([nome, d]) => `<li><span>${esc(nome)}</span><strong>${d.q} ${d.q === 1 ? 'pedido' : 'pedidos'}</strong></li>`), 'Sem vendas no período.')}</div>
    <div class="dash-bloco"><h3>Últimas vendas ${rotuloPeriodo}</h3>
      ${lista(r.recentes.map((v) => `<li><span>${esc(v.quando)} · ${esc(v.forma)}${v.retro ? ' · retroativo' : ''}</span><strong>${brl.format(v.valor)}</strong></li>`), 'Sem vendas no período.')}</div>
    <div id="painel-fechamento"></div>
    <p class="dash-vazio" style="margin-top:6px">Faturamento e pedidos não incluem cancelados nem pedidos aguardando Pix.</p>`;
  pintarFechamento();
}

// ---------- Fechamento do dia (por data da venda) ----------
let fechamentoDia = null;
let fechamentoResumo = null;
let fechamentoEm = 0;
let fechamentoCarregando = false;
let fechamentoErro = false;

const chaveData = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dataBR = (chave) => chave.split('-').reverse().join('/');

function resumirFechamento(dia, lista) {
  const vendas = lista.filter(ehVenda);
  const soma = (arr, f) => arr.reduce((s, p) => s + f(p), 0);
  const faturamento = soma(vendas, valor);
  const rotulo = (p) => ({ pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', 'cartão': 'Cartão' }[forma(p)] || 'Outros');
  const mapa = new Map();
  vendas.forEach((p) => {
    const k = rotulo(p);
    const a = mapa.get(k) || { q: 0, v: 0 };
    a.q += 1;
    a.v += valor(p);
    mapa.set(k, a);
  });
  const retro = vendas.filter((p) => p.registro_retroativo === true);
  return {
    dia,
    qtd: vendas.length,
    faturamento,
    ticket: vendas.length ? faturamento / vendas.length : 0,
    pagamentos: [...mapa.entries()].sort((a, b) => b[1].v - a[1].v),
    entregas: vendas.filter((p) => p.tipo_atendimento === 'entrega').length,
    retiradas: vendas.filter((p) => p.tipo_atendimento === 'retirada').length,
    frete: soma(vendas, (p) => Number(p.taxa_entrega) || 0),
    descontos: soma(vendas, (p) => Number(p.desconto) || 0),
    cancelados: lista.filter((p) => p.status === 'cancelado').length,
    aPix: lista.filter(aguardandoPix).length,
    retroQtd: retro.length,
    retroValor: soma(retro, valor),
    cheio: lista.length >= LIMITE_PEDIDOS
  };
}

async function carregarFechamento(dia) {
  if (!sb || !state.rest) return;
  fechamentoDia = dia;
  fechamentoCarregando = true;
  fechamentoErro = false;
  pintarFechamento();
  const [a, m, d] = dia.split('-').map(Number);
  const ini = new Date(a, m - 1, d);
  const fim = new Date(a, m - 1, d + 1);
  try {
    const { data, error } = await sb
      .from('pedidos')
      .select('id, status, total, data_venda, forma_pagamento, tipo_atendimento, taxa_entrega, desconto, registro_retroativo')
      .eq('restaurante_id', state.rest.id)
      .gte('data_venda', ini.toISOString())
      .lt('data_venda', fim.toISOString())
      .limit(LIMITE_PEDIDOS);
    if (dia !== fechamentoDia) return;
    if (error) {
      tratarErro(error, 'Não foi possível carregar o fechamento.');
      fechamentoErro = true;
      fechamentoResumo = null;
    } else {
      fechamentoResumo = resumirFechamento(dia, data || []);
      fechamentoEm = Date.now();
    }
  } catch (e) {
    if (dia !== fechamentoDia) return;
    tratarErro(e, 'Não foi possível carregar o fechamento.');
    fechamentoErro = true;
    fechamentoResumo = null;
  } finally {
    if (dia === fechamentoDia) {
      fechamentoCarregando = false;
      pintarFechamento();
    }
  }
}

function textoFechamento(r) {
  const linhas = [
    `*Fechamento ${dataBR(r.dia)}*`,
    `Vendas: ${brl.format(r.faturamento)} (${r.qtd} ${r.qtd === 1 ? 'pedido' : 'pedidos'})`,
    `Ticket médio: ${brl.format(r.ticket)}`,
    ...r.pagamentos.map(([nome, d]) => `${nome}: ${brl.format(d.v)} (${d.q})`),
    `Entregas: ${r.entregas} · Retiradas: ${r.retiradas}`,
    `Frete cobrado: ${brl.format(r.frete)}`,
    `Descontos: ${brl.format(r.descontos)}`,
    `Cancelados: ${r.cancelados}`
  ];
  if (r.retroQtd) linhas.push(`Retroativos incluídos: ${r.retroQtd} (${brl.format(r.retroValor)})`);
  return linhas.join('\n');
}

function pintarFechamento() {
  const el = $('painel-fechamento');
  if (!el) return;
  const hoje = chaveData(new Date());
  if (!fechamentoDia) fechamentoDia = hoje;

  const desatualizado = fechamentoDia === hoje && Date.now() - fechamentoEm > 55000;
  if (!fechamentoCarregando && !fechamentoErro && (!fechamentoResumo || desatualizado)) {
    carregarFechamento(fechamentoDia);
    return;
  }

  const r = fechamentoResumo;
  let corpo;
  if (fechamentoCarregando) {
    corpo = '<p class="dash-vazio">Carregando…</p>';
  } else if (fechamentoErro || !r) {
    corpo = '<p class="dash-vazio">Não foi possível carregar o fechamento.</p>' +
      '<p style="margin-top:8px"><button type="button" class="dash-btn" data-fech-atualizar>Tentar de novo</button></p>';
  } else {
    corpo = `
      <div class="dash-grade">
        <div class="dash-k"><span class="dash-l">Total vendido</span><span class="dash-n">${brl.format(r.faturamento)}</span></div>
        <div class="dash-k"><span class="dash-l">Pedidos</span><span class="dash-n">${r.qtd}</span></div>
        <div class="dash-k"><span class="dash-l">Ticket médio</span><span class="dash-n">${brl.format(r.ticket)}</span></div>
        <div class="dash-k"><span class="dash-l">Entregas · Retiradas</span><span class="dash-n">${r.entregas} · ${r.retiradas}</span></div>
        <div class="dash-k"><span class="dash-l">Cancelados</span><span class="dash-n">${r.cancelados}</span></div>
      </div>
      ${lista(r.pagamentos.map(([nome, d]) => `<li><span>${esc(nome)} · ${d.q} ${d.q === 1 ? 'pedido' : 'pedidos'}</span><strong>${brl.format(d.v)}</strong></li>`), 'Sem vendas neste dia.')}
      <p class="dash-vazio" style="margin-top:6px">Frete cobrado: ${brl.format(r.frete)} · Descontos concedidos: ${brl.format(r.descontos)}</p>
      ${r.retroQtd ? `<p class="dash-vazio">Inclui ${r.retroQtd} ${r.retroQtd === 1 ? 'lançamento retroativo' : 'lançamentos retroativos'} (${brl.format(r.retroValor)}) com data de venda neste dia.</p>` : ''}
      ${r.aPix ? `<p class="dash-vazio">${r.aPix} ${r.aPix === 1 ? 'pedido aguardando Pix não entra' : 'pedidos aguardando Pix não entram'} no total.</p>` : ''}
      ${r.cheio ? '<p class="dash-aviso dash-atencao">Há muitos pedidos neste dia: só os 1.000 mais recentes foram considerados.</p>' : ''}
      <p style="margin-top:8px"><button type="button" class="dash-btn" data-fech-copiar>Copiar resumo</button></p>`;
  }

  el.innerHTML = `
    <div class="dash-bloco">
      <h3>Fechamento do dia</h3>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
        <input type="date" value="${esc(fechamentoDia)}" max="${hoje}" data-fech-data aria-label="Data do fechamento" style="padding:6px 8px;border-radius:8px;border:1px solid #cbd5e1;font:inherit">
        <button type="button" class="dash-btn" data-fech-atualizar>Atualizar</button>
      </div>
      ${corpo}
    </div>`;
}

function inicializarFechamento() {
  const caixa = $('painel-conteudo');

  caixa.addEventListener('change', (e) => {
    const campo = e.target.closest('[data-fech-data]');
    if (!campo) return;
    const v = campo.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v > chaveData(new Date())) return;
    fechamentoResumo = null;
    carregarFechamento(v);
  });

  caixa.addEventListener('click', async (e) => {
    if (e.target.closest('[data-fech-atualizar]')) {
      carregarFechamento(fechamentoDia || chaveData(new Date()));
      return;
    }
    const botao = e.target.closest('[data-fech-copiar]');
    if (botao && fechamentoResumo) {
      const original = botao.textContent;
      try {
        await navigator.clipboard.writeText(textoFechamento(fechamentoResumo));
        botao.textContent = 'Copiado!';
      } catch (erro) {
        botao.textContent = 'Não foi possível copiar';
      }
      setTimeout(() => { botao.textContent = original; }, 1800);
    }
  });
}

// ---------- Abrir / fechar a aba ----------
export function abrirAbaPainel() {
  carregarPainel();
  clearInterval(timer);
  timer = setInterval(() => { if (!document.hidden) carregarPainel(); }, INTERVALO_ATUALIZACAO_MS);
}

export function fecharAbaPainel() {
  clearInterval(timer);
  timer = null;
}

export function inicializarAbaPainel() {
  inicializarFechamento();
  $('painel-conteudo').addEventListener('click', (e) => {
    const botaoPeriodo = e.target.closest('[data-periodo]');
    if (botaoPeriodo) {
      const escolhido = botaoPeriodo.dataset.periodo;
      periodo = escolhido === 'mes' ? 'mes' : Number(escolhido);
      carregarPainel();
      return;
    }
    const delta = e.target.closest('[data-mes-delta]');
    if (delta) { if (!delta.disabled) deslocarMes(Number(delta.dataset.mesDelta)); return; }
    if (e.target.matches('[data-mes-input]')) {
      try { if (e.target.showPicker) e.target.showPicker(); } catch (erro) { /* navegador sem suporte */ }
      return;
    }
    if (e.target.closest('[data-atualizar]')) { carregarPainel(); return; }
    if (e.target.closest('[data-ir-pedidos]')) {
      const aba = document.querySelector('[data-aba="pedidos"]');
      if (aba) aba.click();
    }
  });

  $('painel-conteudo').addEventListener('change', (e) => {
    if (e.target.matches('[data-mes-input]')) escolherMes(e.target.value);
  });
}
