import { sb } from './admin-supabase.js';
import { state } from './admin-state.js';
import { $, esc, aviso, tratarErro, achar } from './admin-utils.js';

const META = 10;
let clientes = [];
let busca = '';
let carregando = false;
let ajustando = false;

const digitos = (t) => String(t || '').replace(/\D/g, '');
const normalizar = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const BTN = 'min-height:44px;min-width:44px;border:1px solid #3a3a3a;border-radius:10px;background:#1f1f1f;color:#F2EFE8;font-weight:800;font-size:16px;cursor:pointer;padding:0 12px;';

function fone(t) {
  let n = digitos(t);
  if (n.startsWith('55') && n.length > 11) n = n.slice(2);
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return String(t || '—');
}

function linkZap(tel, nome) {
  let n = digitos(tel);
  if (n.length < 10) return null;
  if (!n.startsWith('55') && n.length <= 11) n = '55' + n;
  const primeiro = String(nome || '').trim().split(/\s+/)[0];
  return `https://wa.me/${n}?text=${encodeURIComponent('Oi' + (primeiro ? ' ' + primeiro : '') + ', tudo bem?')}`;
}

function ultimo(iso) {
  if (!iso) return 'sem pedidos';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  const dias = Math.floor((Date.now() - d.getTime()) / 86400000);
  return `${d.toLocaleDateString('pt-BR')} (${dias <= 0 ? 'hoje' : 'há ' + dias + (dias === 1 ? ' dia' : ' dias')})`;
}

const DIAS_ATENCAO = 15;
const DIAS_SUMIDO = 30;
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const BTN_SUAVE = 'min-height:40px;padding:0 12px;border:1px solid rgba(127,127,127,.45);border-radius:10px;background:transparent;color:inherit;font-weight:700;font-size:13px;cursor:pointer;';
let filtro = 'todos';
const fichas = new Map();
let zapCliente = null;

function diasSem(c) {
  if (!c.ultimo_pedido_em) return -1;
  const d = new Date(c.ultimo_pedido_em);
  if (isNaN(d)) return -1;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}

function seloSituacao(c) {
  const dias = diasSem(c);
  if (dias < DIAS_ATENCAO) return '';
  const forte = dias >= DIAS_SUMIDO;
  const base = 'display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:800;';
  return forte
    ? `<span style="${base}background:#fde8e6;color:#a52a1f;">Sumido há ${dias} dias</span>`
    : `<span style="${base}background:#fff1d6;color:#8a5a00;">Sem pedir há ${dias} dias</span>`;
}

function desenharFiltros(sumidos) {
  const raiz = $('clientes-lista');
  if (!raiz) return;
  let caixa = $('clientes-filtros');
  if (!caixa) {
    caixa = document.createElement('div');
    caixa.id = 'clientes-filtros';
    caixa.style.cssText = 'display:flex;gap:8px;margin:0 0 12px;overflow-x:auto;';
    raiz.before(caixa);
  }
  const chip = (valor, rotulo) => {
    const on = filtro === valor;
    return `<button type="button" data-filtro="${valor}" style="flex:none;min-height:38px;padding:0 14px;border-radius:999px;font-size:13px;font-weight:800;cursor:pointer;border:1px solid ${on ? '#C9A24B' : 'rgba(127,127,127,.45)'};background:${on ? '#C9A24B' : 'transparent'};color:${on ? '#16171A' : 'inherit'};">${rotulo}</button>`;
  };
  caixa.innerHTML = chip('todos', `Todos (${clientes.length})`) + chip('sumidos', `Sumidos (${sumidos})`);
}

function blocoFicha(c) {
  const f = fichas.get(c.id);
  const caixa = 'margin-top:10px;padding-top:10px;border-top:1px solid rgba(127,127,127,.3);';
  if (!f) {
    return `<div style="${caixa}"><button type="button" data-ficha="${esc(c.id)}" style="${BTN_SUAVE}">📊 Ver histórico de compras</button></div>`;
  }
  if (f.carregando) return `<div style="${caixa}font-size:12.5px;opacity:.7;">Calculando…</div>`;
  const media = f.pedidos ? f.total / f.pedidos : 0;
  const cel = (rotulo, valor) =>
    `<div style="flex:1;min-width:0;"><div style="font-size:11.5px;opacity:.7;">${rotulo}</div><div style="font-size:15px;font-weight:800;">${valor}</div></div>`;
  return `<div style="${caixa}">
    <div style="display:flex;gap:8px;">${cel('Pedidos', f.pedidos)}${cel('Total gasto', esc(brl.format(f.total)))}${cel('Ticket médio', esc(brl.format(media)))}</div>
    ${f.cheio ? '<div style="font-size:11.5px;opacity:.65;margin-top:6px;">Considerando os 1000 pedidos mais recentes.</div>' : ''}
  </div>`;
}

async function abrirFicha(c) {
  const atual = fichas.get(c.id);
  if (atual && atual.carregando) return;
  fichas.set(c.id, { carregando: true });
  render();

  const n = digitos(c.telefone);
  const semDDI = n.startsWith('55') && n.length > 11 ? n.slice(2) : n;
  const variantes = [...new Set([n, semDDI, '55' + semDDI])].filter((v) => v.length >= 10);

  if (!variantes.length) {
    fichas.delete(c.id);
    render();
    return aviso('Cliente sem telefone válido.');
  }

  const { data, error } = await sb
    .from('pedidos')
    .select('total, status, created_at, data_venda')
    .eq('restaurante_id', state.rest.id)
    .in('cliente_whatsapp', variantes)
    .neq('status', 'cancelado')
    .order('created_at', { ascending: false })
    .limit(1000);

  if (error) {
    fichas.delete(c.id);
    render();
    return tratarErro(error, 'Não foi possível carregar o histórico.');
  }

  const lista = data || [];
  const total = lista.reduce((soma, p) => soma + (Number(p.total) || 0), 0);
  fichas.set(c.id, { pedidos: lista.length, total, cheio: lista.length >= 1000 });
  render();
}

function modelos(c) {
  const primeiro = String(c.nome || '').trim().split(/\s+/)[0];
  const oi = 'Oi' + (primeiro ? ' ' + primeiro : '');
  const loja = (state.rest && state.rest.nome) || 'nossa loja';
  return [
    { id: 'reativar', rotulo: 'Sumido', texto: `${oi}, tudo bem? Faz um tempinho que você não pede na ${loja} e a gente sentiu sua falta! 😊 Que tal pedir hoje? Qualquer coisa é só chamar aqui.` },
    { id: 'brinde', rotulo: 'Brinde', texto: `${oi}! Seu cartão fidelidade da ${loja} está completo e tem um brinde esperando por você! 🎁 É só nos avisar para resgatar.` },
    { id: 'promo', rotulo: 'Promoção', texto: `${oi}! Hoje tem promoção na ${loja}: [descreva a promoção aqui]. Quer aproveitar?` },
    { id: 'oi', rotulo: 'Conversar', texto: `${oi}, tudo bem?` }
  ];
}

function urlZap(tel, texto) {
  let n = digitos(tel);
  if (n.length < 10) return null;
  if (!n.startsWith('55') && n.length <= 11) n = '55' + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}

function fecharZap() {
  const janela = $('zap-modal');
  if (janela) janela.remove();
  zapCliente = null;
}

function trocarModelo(id) {
  if (!zapCliente) return;
  const lista = modelos(zapCliente);
  const modelo = lista.find((m) => m.id === id) || lista[0];
  const area = $('zap-texto');
  if (area) area.value = modelo.texto;

  const chips = $('zap-chips');
  if (chips) {
    chips.innerHTML = lista.map((m) => {
      const on = m.id === modelo.id;
      return `<button type="button" data-zap-modelo="${m.id}" style="flex:none;min-height:38px;padding:0 14px;border-radius:999px;font-size:13px;font-weight:800;cursor:pointer;border:1px solid ${on ? '#9f3c16' : '#f0dfd7'};background:${on ? '#9f3c16' : '#ffffff'};color:${on ? '#ffffff' : '#38251e'};">${esc(m.rotulo)}</button>`;
    }).join('');
  }
}

function abrirZap(c) {
  fecharZap();
  zapCliente = c;

  const dias = diasSem(c);
  const inicial = (c.selos_fidelidade || 0) >= META ? 'brinde' : dias >= DIAS_ATENCAO ? 'reativar' : 'oi';

  const janela = document.createElement('div');
  janela.id = 'zap-modal';
  janela.setAttribute('role', 'dialog');
  janela.setAttribute('aria-modal', 'true');
  janela.setAttribute('aria-label', 'Mensagem de WhatsApp');
  janela.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);display:flex;align-items:flex-end;justify-content:center;';
  janela.innerHTML = `
    <div style="width:100%;max-width:560px;max-height:92vh;overflow:auto;background:#ffffff;color:#38251e;border-radius:20px 20px 0 0;border:1px solid #f0dfd7;padding:16px 16px 20px">
      <h2 style="font-size:16px;font-weight:700;margin:0 0 10px">Mensagem para ${esc(c.nome || 'o cliente')}</h2>
      <div id="zap-chips" style="display:flex;gap:8px;overflow-x:auto;margin-bottom:10px;"></div>
      <textarea id="zap-texto" rows="7" maxlength="600"
        style="width:100%;min-height:170px;resize:none;font-size:16px;line-height:1.45;padding:10px 12px;border:1px solid #f0dfd7;border-radius:10px;background:#fffaf7;color:#38251e"></textarea>
      <p style="font-size:12px;color:#88766e;margin:8px 0 0">Abre o WhatsApp com o texto pronto. Você revisa e envia.</p>
      <div style="display:flex;gap:8px;margin-top:14px">
        <button type="button" id="zap-cancelar" style="flex:1;min-height:44px;border:1px solid #f0dfd7;border-radius:10px;background:#ffffff;color:#38251e;font-weight:700;cursor:pointer">Cancelar</button>
        <button type="button" id="zap-abrir" style="flex:1;min-height:44px;border:0;border-radius:10px;background:#9f3c16;color:#ffffff;font-weight:700;cursor:pointer">Abrir no WhatsApp</button>
      </div>
    </div>`;
  document.body.appendChild(janela);
  trocarModelo(inicial);
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') fecharZap();
});

const POR_PAGINA = 20;
let pagina = 1;
let chaveLista = '';
const abertos = new Set();

function render() {
  const raiz = $('clientes-lista');
  if (!raiz) return;
  const termo = normalizar(busca).trim();
  const num = digitos(busca);
  const lista = clientes.filter((c) =>
    (filtro !== 'sumidos' || diasSem(c) >= DIAS_ATENCAO) &&
    (!termo || normalizar(c.nome).includes(termo) || (num.length >= 3 && digitos(c.telefone).includes(num))));

  const cheios = clientes.filter((c) => (c.selos_fidelidade || 0) >= META).length;
  const sumidos = clientes.filter((c) => diasSem(c) >= DIAS_ATENCAO).length;
  desenharFiltros(sumidos);
  $('clientes-resumo').textContent =
    `${clientes.length} ${clientes.length === 1 ? 'cliente' : 'clientes'} · ${cheios} com cartão cheio (${META} selos) · ${sumidos} sem pedir há ${DIAS_ATENCAO}+ dias`;

  // Mudou busca ou filtro: volta para a primeira página
  const chave = `${filtro}|${busca}`;
  if (chave !== chaveLista) { chaveLista = chave; pagina = 1; }

  if (!lista.length) {
    raiz.innerHTML = `<p class="secao-desc">${clientes.length ? 'Nenhum cliente encontrado.' : 'Ainda não há clientes cadastrados.'}</p>`;
    return;
  }

  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  if (pagina > paginas) pagina = paginas;
  if (pagina < 1) pagina = 1;
  const inicio = (pagina - 1) * POR_PAGINA;
  const visiveis = lista.slice(inicio, inicio + POR_PAGINA);

  const cartao = (c) => {
    const selos = c.selos_fidelidade || 0;
    const pct = Math.min(100, Math.round((selos / META) * 100));
    const zap = linkZap(c.telefone, c.nome);
    const aberto = abertos.has(String(c.id));
    const cheio = selos >= META;
    const cont = `${String(selos).padStart(2, '0')}/${String(META).padStart(2, '0')}`;
    const topo = `<div style="display:flex;align-items:center;gap:8px;">
        <button type="button" data-abrir="${esc(c.id)}" aria-expanded="${aberto}" style="flex:1;min-width:0;min-height:44px;display:flex;align-items:center;gap:8px;text-align:left;font-weight:800;font-size:15px;color:inherit;background:none;border:0;cursor:pointer;padding:0;">
          <span style="flex:none;font-size:11px;opacity:.6;">${aberto ? '▾' : '▸'}</span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.nome || 'Sem nome')}</span>
        </button>
        <span title="Fidelidade" style="flex:none;font-size:13px;font-weight:800;${cheio ? 'color:#C9A24B;' : 'opacity:.8;'}">${cont}</span>
        ${zap ? `<button type="button" data-zap="${esc(c.id)}" style="${BTN}display:inline-flex;align-items:center;font-size:13px;flex:none;">WhatsApp</button>` : ''}
      </div>`;
    const detalhes = aberto ? `<div style="margin-top:6px;padding-top:10px;border-top:1px solid rgba(127,127,127,.35);">
        <div style="font-size:12.5px;opacity:.75;">${esc(fone(c.telefone))}</div>
        <div style="font-size:12px;opacity:.65;margin-top:2px;">Último pedido: ${esc(ultimo(c.ultimo_pedido_em))}</div>
        ${seloSituacao(c)}
        <div style="margin-top:10px;">
          <div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>Fidelidade</span><strong>${selos}/${META}</strong></div>
          <div style="height:8px;border-radius:6px;background:#1f1f1f;margin-top:4px;overflow:hidden;"><div style="height:100%;width:${pct}%;background:#C9A24B;"></div></div>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;align-items:center;">
          <button type="button" data-selo="${esc(c.id)}" data-d="-1" style="${BTN}" aria-label="Tirar um selo (pede motivo)">−</button>
          <button type="button" data-selo="${esc(c.id)}" data-d="1" style="${BTN}" aria-label="Dar um selo (pede motivo)">+</button>
          ${cheio ? `<button type="button" data-resgatar="${esc(c.id)}" style="${BTN}flex:1;background:#C9A24B;color:#16171A;border-color:#C9A24B;font-size:14px;">🎁 Resgatar brinde</button>` : '<span style="flex:1"></span>'}
        </div>
        ${blocoFicha(c)}
      </div>` : '';
    return `<div style="border:1px solid #3a3a3a;border-radius:14px;padding:6px 12px;margin-bottom:8px;background:#2a2a2a;color:#F2EFE8;">${topo}${detalhes}</div>`;
  };

  const nav = paginas > 1 ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:14px 0 4px;">
      <button type="button" data-pag="ant" ${pagina <= 1 ? 'disabled' : ''} style="${BTN}${pagina <= 1 ? 'opacity:.4;cursor:default;' : ''}">‹ Anterior</button>
      <span style="font-size:13px;opacity:.8;">Página ${pagina} de ${paginas}</span>
      <button type="button" data-pag="prox" ${pagina >= paginas ? 'disabled' : ''} style="${BTN}${pagina >= paginas ? 'opacity:.4;cursor:default;' : ''}">Próxima ›</button>
    </div>` : '';

  raiz.innerHTML = visiveis.map(cartao).join('') + nav;
}

document.addEventListener('click', (e) => {
  const ab = e.target.closest('[data-abrir]');
  if (ab) {
    const id = String(ab.dataset.abrir);
    if (abertos.has(id)) abertos.delete(id); else abertos.add(id);
    render();
    return;
  }
  const pg = e.target.closest('[data-pag]');
  if (pg && !pg.disabled) {
    pagina += pg.dataset.pag === 'prox' ? 1 : -1;
    render();
    const topo = $('clientes-resumo');
    if (topo) topo.scrollIntoView({ block: 'start' });
  }
});

async function carregar() {
  if (carregando || !state.rest || !sb) return;
  carregando = true;
  const { data, error } = await sb
    .from('clientes')
    .select('id, nome, telefone, endereco, selos_fidelidade, ultimo_pedido_em')
    .eq('restaurante_id', state.rest.id)
    .order('ultimo_pedido_em', { ascending: false, nullsFirst: false })
    .limit(1000);
  carregando = false;
  if (error) return tratarErro(error, 'Erro ao carregar clientes.');
  clientes = data || [];
  fichas.clear();
  render();
}

// Ajuste sempre pela função do banco (registra histórico e exige motivo)
async function ajustar(c, delta, motivo, tipo, msg) {
  if (ajustando) return;
  ajustando = true;
  const { data, error } = await sb.rpc('ajustar_selos', {
    p_cliente_id: c.id,
    p_delta: delta,
    p_motivo: motivo,
    p_tipo: tipo
  });
  ajustando = false;
  if (error) return tratarErro(error, 'Não foi possível ajustar os selos.');
  c.selos_fidelidade = data;
  render();
  aviso(msg);
}

document.addEventListener('click', async (e) => {
  const s = e.target.closest('[data-selo]');
  if (s) {
    const c = achar(clientes, s.dataset.selo);
    if (!c) return;
    const delta = Number(s.dataset.d);
    if (delta < 0 && (c.selos_fidelidade || 0) <= 0) return;
    const motivo = prompt(`Motivo para ${delta > 0 ? 'DAR' : 'TIRAR'} 1 selo de ${c.nome || 'este cliente'} (obrigatório):`);
    if (motivo === null) return;
    if (motivo.trim().length < 3) { aviso('Informe o motivo para ajustar o selo.'); return; }
    await ajustar(c, delta, motivo.trim(), 'manual', 'Selos atualizados');
    return;
  }
  const r = e.target.closest('[data-resgatar]');
  if (r) {
    const c = achar(clientes, r.dataset.resgatar);
    if (c && confirm(`Resgatar o brinde de ${c.nome || 'este cliente'}? Isso desconta ${META} selos.`)) {
      await ajustar(c, -META, 'Brinde resgatado', 'resgate', 'Brinde resgatado');
    }
  }
});

document.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-filtro]');
  if (chip) { filtro = chip.dataset.filtro; render(); return; }

  const ficha = e.target.closest('[data-ficha]');
  if (ficha) {
    const c = achar(clientes, ficha.dataset.ficha);
    if (c) abrirFicha(c);
    return;
  }

  const zap = e.target.closest('[data-zap]');
  if (zap) {
    const c = achar(clientes, zap.dataset.zap);
    if (c) abrirZap(c);
    return;
  }

  const modelo = e.target.closest('[data-zap-modelo]');
  if (modelo) { trocarModelo(modelo.dataset.zapModelo); return; }

  if (e.target.id === 'zap-cancelar' || e.target.id === 'zap-modal') { fecharZap(); return; }

  if (e.target.id === 'zap-abrir' && zapCliente) {
    const texto = ($('zap-texto').value || '').trim();
    if (!texto) return aviso('Escreva a mensagem.');
    if (texto.includes('[descreva')) return aviso('Preencha a promoção antes de abrir o WhatsApp.');
    const url = urlZap(zapCliente.telefone, texto);
    if (!url) return aviso('Telefone inválido.');
    window.open(url, '_blank', 'noopener,noreferrer');
    fecharZap();
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'clientes-busca') { busca = e.target.value; render(); }
});

// Carrega sempre que a aba Clientes fica visível
const aba = $('aba-clientes');
if (aba) {
  new MutationObserver(() => { if (!aba.classList.contains('hidden')) carregar(); })
    .observe(aba, { attributes: true, attributeFilter: ['class'] });
  if (!aba.classList.contains('hidden')) carregar();
}
