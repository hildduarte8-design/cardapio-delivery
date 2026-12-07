import { sb } from './admin-supabase.js';
import { state } from './admin-state.js';
import { $, brl, esc, aviso, tratarErro, atualizar, achar } from './admin-utils.js';
import { montarMensagemCancelamento } from './admin-cancelamento-whatsapp.js';

// Nome do botão de WhatsApp conforme a situação do pedido
function rotuloAvisoZap(pedido) {
  if (pedido.status === 'cancelado') return 'Explicar cancelamento';
  if (ehRetirada(pedido) && pedido.status === 'pronto_retirada') return 'Avisar que está pronto';
  return 'Avisar cliente';
}

const STATUS = {
  pendente_pagamento: {
    rotulo: 'Aguardando Pix',
    classe: 'badge-amarelo',
    btnClasse: 'btn-amarelo',
    prox: 'pago',
    acao: 'Confirmar pagamento'
  },
  pago: {
    rotulo: 'Pago',
    classe: 'badge-azul',
    btnClasse: 'btn-verde',
    prox: 'preparando',
    acao: 'Iniciar preparo'
  },
  preparando: {
    rotulo: 'Em preparo',
    classe: 'badge-laranja',
    btnClasse: 'btn-roxo',
    prox: 'saiu_entrega',
    acao: 'Saiu para entrega'
  },
  pronto_retirada: {
    rotulo: 'Pronto p/ retirada',
    classe: 'badge-roxo',
    btnClasse: 'btn-verde',
    prox: 'entregue',
    acao: 'Entregue ao cliente'
  },
  saiu_entrega: {
    rotulo: 'Saiu p/ entrega',
    classe: 'badge-roxo',
    btnClasse: 'btn-verde',
    prox: 'entregue',
    acao: 'Marcar como entregue'
  },
  entregue: {
    rotulo: 'Entregue',
    classe: 'badge-verde'
  },
  cancelado: {
    rotulo: 'Cancelado',
    classe: 'badge-cinza'
  }
};

const ENCERRADOS = ['entregue', 'cancelado'];

// Pedido em dinheiro ou cartão não espera Pix antecipado:
// no banco continua 'pendente_pagamento', mas para o lojista vira "Novo pedido"
const STATUS_NOVO_NA_ENTREGA = {
  rotulo: 'Novo pedido',
  classe: 'badge-laranja-vivo',
  btnClasse: 'btn-verde',
  prox: 'preparando',
  acao: 'Aceitar e preparar'
};

function formaDe(pedido) {
  return String(pedido.forma_pagamento || '').trim().toLowerCase();
}

function pagaNaEntrega(pedido) {
  return (
    pedido.status === 'pendente_pagamento' &&
    ['dinheiro', 'cartao', 'cartão'].includes(formaDe(pedido))
  );
}

function ehRetirada(pedido) {
  return pedido.tipo_atendimento === 'retirada';
}

function ehManual(pedido) {
  return pedido.origem === 'manual';
}

function descontoDe(pedido) {
  const valor = Number(pedido.desconto);
  return Number.isFinite(valor) && valor > 0 ? valor : 0;
}

// Pix novo: primeiro o lojista só aceita (para o alarme); o status só muda ao confirmar o pagamento
const STATUS_PIX_NOVO = {
  rotulo: 'Novo pedido (Pix)',
  classe: 'badge-laranja-vivo',
  btnClasse: 'btn-verde',
  soAceitar: true,
  acao: 'Aceitar pedido'
};

// Na retirada não existe "saiu para entrega": do preparo vai direto para entregue ao cliente
const STATUS_PREPARANDO_RETIRADA = {
  rotulo: 'Em preparo',
  classe: 'badge-laranja',
  btnClasse: 'btn-verde',
  prox: 'pronto_retirada',
  acao: 'Pronto para retirada'
};

function statusDe(pedido) {
  if (pagaNaEntrega(pedido)) return STATUS_NOVO_NA_ENTREGA;
  if (pedido.status === 'pendente_pagamento' && !pedido.aceito_em && !pedido.pagamento_avisado_em) return STATUS_PIX_NOVO;
  if (ehRetirada(pedido) && pedido.status === 'preparando') return STATUS_PREPARANDO_RETIRADA;
  return STATUS[pedido.status] || null;
}

function rotuloPagamento(pedido) {
  const forma = formaDe(pedido);

  if (forma === 'pix') return 'Pix';
  if (forma === 'cartao' || forma === 'cartão') return 'Cartão na entrega';

  if (forma === 'dinheiro') {
    const troco = Number(pedido.troco_para) || 0;
    return troco > 0
      ? `Dinheiro · troco para ${brl.format(troco)}`
      : 'Dinheiro · sem troco';
  }

  return pedido.forma_pagamento || '';
}

function dataDoPedido(pedido) {
  return pedido.data_venda || pedido.created_at || pedido.criado_em || null;
}

function hora(valor) {
  if (!valor) return '--:--';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return '--:--';

  return data.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

function minutosDesde(valor) {
  if (!valor) return 0;
  const data = new Date(valor).getTime();
  if (!Number.isFinite(data)) return 0;
  return Math.max(0, Math.round((Date.now() - data) / 60000));
}

function codigo(pedido) {
  return String(pedido.id || '').slice(-4).toUpperCase();
}

function itensDe(pedido) {
  try {
    const itens = typeof pedido.itens === 'string'
      ? JSON.parse(pedido.itens)
      : pedido.itens;

    return Array.isArray(itens) ? itens : [];
  } catch (error) {
    console.error('Não foi possível interpretar os itens do pedido:', error);
    return [];
  }
}

function quantidadeDoItem(item) {
  const quantidade = Number(item?.qtd ?? item?.quantidade ?? 0);
  return Number.isInteger(quantidade) && quantidade > 0
    ? quantidade
    : 0;
}

function telefoneDoPedido(pedido) {
  return String(
    pedido.cliente_whatsapp || pedido.cliente_phone || ''
  ).replace(/\D/g, '');
}

function nomeBairroPedido(pedido) {
  if (ehRetirada(pedido)) return 'Retirada no balcão';
  if (pedido.bairro) return pedido.bairro;

  const bairro = state.bairros.find(
    (item) => String(item.id) === String(pedido.bairro_id)
  );

  return bairro?.nome || (pedido.cliente_lat != null ? 'Localização GPS' : 'Bairro não informado');
}

function desbloquearAudio() {
  try {
    state.audioCtx = state.audioCtx ||
      new (window.AudioContext || window.webkitAudioContext)();

        if (state.audioCtx.state === 'suspended') {
      state.audioCtx.resume();
    }

    carregarSom();
  } catch (error) {
    console.warn('Áudio não disponível neste navegador.', error);
  }
}

let bufferSom = null;
let carregandoSom = null;

async function carregarSom() {
  if (bufferSom || carregandoSom || !state.audioCtx) return;

  carregandoSom = fetch('/sons/novo-pedido.mp3')
    .then((resposta) => {
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      return resposta.arrayBuffer();
    })
    .then((dados) => state.audioCtx.decodeAudioData(dados))
    .then((buffer) => {
      bufferSom = buffer;
    })
    .catch((error) => {
      console.warn('Não foi possível carregar o som de pedido.', error);
    })
    .finally(() => {
      carregandoSom = null;
    });
}

function beep() {
  if (!state.somLigado) return;

  if (!state.audioCtx) {
    console.warn('[ALARME] Áudio ainda não liberado: nenhum clique na página.');
    aviso('🔇 Clique em qualquer lugar da tela para liberar o som.');
    return;
  }

  // Se o navegador pausou o áudio, tenta retomar e avisa na tela
  if (state.audioCtx.state !== 'running') {
    console.warn('[ALARME] Áudio pausado pelo navegador:', state.audioCtx.state);
    state.audioCtx.resume().catch(() => {});
    aviso('🔇 Som bloqueado pelo navegador. Toque na tela para liberar.');
  }

  if (!bufferSom) {
    carregarSom();
    beepSintetico();
    return;
  }

  try {
    const origem = state.audioCtx.createBufferSource();
    const ganho = state.audioCtx.createGain();

    origem.buffer = bufferSom;
    ganho.gain.value = 1;
    origem.connect(ganho);
    ganho.connect(state.audioCtx.destination);
    origem.start();

    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  } catch (error) {
    console.warn('Falha ao tocar o som.', error);
    beepSintetico();
  }
}

function beepSintetico() {
  if (!state.somLigado || !state.audioCtx) return;

  try {
    const ctx = state.audioCtx;
    const inicio = ctx.currentTime;

    // Campainha: 4 toques alternando duas notas
    const notas = [
      { freq: 988, atraso: 0 },
      { freq: 784, atraso: 0.3 },
      { freq: 988, atraso: 0.6 },
      { freq: 784, atraso: 0.9 }
    ];

    notas.forEach(({ freq, atraso }) => {
      const oscilador = ctx.createOscillator();
      const ganho = ctx.createGain();

      oscilador.type = 'square';
      oscilador.frequency.value = freq;
      ganho.gain.setValueAtTime(0.6, inicio + atraso);
      ganho.gain.exponentialRampToValueAtTime(0.001, inicio + atraso + 0.28);

      oscilador.connect(ganho);
      ganho.connect(ctx.destination);
      oscilador.start(inicio + atraso);
      oscilador.stop(inicio + atraso + 0.3);
    });

    // Vibração, nos celulares que permitem
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  } catch (error) {
    console.warn('Falha ao reproduzir aviso sonoro.', error);
  }
}

// Alarme repetido: toca a cada 8 segundos enquanto houver pedido esperando atendimento
const STATUS_ALERTA = ['pendente_pagamento', 'pago']; // mesmos status da aba "Ação"
const INTERVALO_ALARME_MS = 8000;
const IDADE_MAX_ALARME_MS = 60 * 60 * 1000; // ignora pedidos com mais de 1 hora

function clienteAvisouPagamento(pedido) {
  return pedido.status === 'pendente_pagamento' && Boolean(pedido.pagamento_avisado_em);
}

function pedidosQuePedemAtencao() {
  return (state.pedidos || []).filter((pedido) => {
    if (pedido.registro_retroativo) return false;
    if (pedido.aceito_em) return false;
    if (!STATUS_ALERTA.includes(pedido.status)) return false;
    const criado = new Date(dataDoPedido(pedido) || 0).getTime();
    return Date.now() - criado < IDADE_MAX_ALARME_MS;
  });
}

function pararAlarme() {
  if (state.timerAlarme) {
    clearInterval(state.timerAlarme);
    state.timerAlarme = null;
  }
}

// Mantém a tela acesa enquanto o som estiver ligado (aparelho do balcão)
let wakeLock = null;

async function pedirTelaAcesa() {
  if (!('wakeLock' in navigator) || wakeLock || document.hidden) return;

  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch (error) {
    console.warn('[TELA] Não foi possível manter a tela acesa:', error.message);
  }
}

function liberarTelaAcesa() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

function atualizarTelaAcesa() {
  if (state.somLigado) pedirTelaAcesa();
  else liberarTelaAcesa();
}

function atualizarAlarme() {
  atualizarTelaAcesa();
  
  const precisa = state.somLigado && pedidosQuePedemAtencao().length > 0;

  if (!precisa) {
    pararAlarme();
    return;
  }

  if (state.timerAlarme) return;

  state.timerAlarme = setInterval(() => {
    if (!state.somLigado || pedidosQuePedemAtencao().length === 0) {
      pararAlarme();
      return;
    }
    beep();
  }, INTERVALO_ALARME_MS);
}

function chaveDia(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// O dia da loja vira as 05:00 (pedido da madrugada conta no dia anterior)
const HORA_VIRADA_DIA = 5;

function diaOperacionalHoje() {
  const d = new Date();
  d.setHours(d.getHours() - HORA_VIRADA_DIA);
  return chaveDia(d);
}

function somarDias(chave, n) {
  const [a, m, d] = chave.split('-').map(Number);
  return chaveDia(new Date(a, m - 1, d + n));
}

function limitesDoDia(chave) {
  const [a, m, d] = (chave || diaOperacionalHoje()).split('-').map(Number);
  const inicio = new Date(a, m - 1, d, HORA_VIRADA_DIA, 0, 0, 0);
  const fim = new Date(a, m - 1, d + 1, HORA_VIRADA_DIA, 0, 0, 0);
  return { inicio: inicio.toISOString(), fim: fim.toISOString() };
}

function escolherDiaEncerrados(chave) {
  state.diaEncerrados = chave || null;
  state.idsVistos = null;
  const barra = $('barra-dia-encerrados');
  if (barra) barra.dataset.sig = '';
  carregarPedidos();
}

function atualizarBarraDia(encerrados) {
  const lista = $('lista-pedidos');
  if (!lista || !lista.parentNode) return;
  let barra = $('barra-dia-encerrados');
  if (!barra) {
    barra = document.createElement('div');
    barra.id = 'barra-dia-encerrados';
    barra.className = 'barra-dia hidden';
    lista.parentNode.insertBefore(barra, lista);
    barra.addEventListener('click', (e) => {
      const b = e.target.closest('[data-dia]');
      if (!b) return;
      escolherDiaEncerrados(b.dataset.dia === 'ontem' ? somarDias(diaOperacionalHoje(), -1) : null);
    });
    barra.addEventListener('change', (e) => {
      if (e.target.id !== 'dia-calendario' || !e.target.value) return;
      escolherDiaEncerrados(e.target.value === diaOperacionalHoje() ? null : e.target.value);
    });
  }
  if (state.filtroStatus !== 'encerrados') {
    barra.classList.add('hidden');
    return;
  }
  barra.classList.remove('hidden');

  const hoje = diaOperacionalHoje();
  const chave = state.diaEncerrados || hoje;
  const ontem = somarDias(hoje, -1);
  const entregues = encerrados.filter((p) => p.status === 'entregue');
  const cancelados = encerrados.length - entregues.length;
  const total = entregues.reduce((soma, p) => soma + (Number(p.total) || 0), 0);
  const sig = [chave, hoje, entregues.length, cancelados, total].join('|');
  if (barra.dataset.sig === sig) return;
  barra.dataset.sig = sig;

  barra.innerHTML = `
    <div class="dia-botoes">
      <button type="button" class="dia-chip ${chave === hoje ? 'ativo' : ''}" data-dia="hoje">Hoje</button>
      <button type="button" class="dia-chip ${chave === ontem ? 'ativo' : ''}" data-dia="ontem">Ontem</button>
      <input type="date" id="dia-calendario" value="${chave}" max="${hoje}" aria-label="Escolher outro dia" />
    </div>
    <p class="dia-resumo">${entregues.length} entregue${entregues.length === 1 ? '' : 's'} · ${brl.format(total)}${cancelados ? ` · ${cancelados} cancelado${cancelados === 1 ? '' : 's'}` : ''}</p>
  `;
}

export async function carregarPedidos() {
  if (!state.rest || !sb) return;

  // Ativos: de qualquer data (nunca somem). Encerrados: so do dia escolhido.
  const { inicio, fim } = limitesDoDia(state.diaEncerrados);
  const baseConsulta = () => sb.from('pedidos').select('*').eq('restaurante_id', state.rest.id);
  const [resAtivos, resEncerrados, resRetroativos] = await Promise.all([
    baseConsulta()
      .eq('registro_retroativo', false)
      .not('status', 'in', `(${ENCERRADOS.join(',')})`)
      .order('created_at', { ascending: false })
      .limit(300),
    baseConsulta()
      .in('status', ENCERRADOS)
      .eq('registro_retroativo', false)
      .gte('created_at', inicio)
      .lt('created_at', fim)
      .order('created_at', { ascending: false })
      .limit(500),
    baseConsulta()
      .eq('registro_retroativo', true)
      .gte('data_venda', inicio)
      .lt('data_venda', fim)
      .order('data_venda', { ascending: false })
      .limit(500)
  ]);
  const error = resAtivos.error || resEncerrados.error || resRetroativos.error;
  const data = [
    ...(resAtivos.data || []),
    ...(resEncerrados.data || []),
    ...(resRetroativos.data || [])
  ];

  if (error) {
    tratarErro(error, 'Erro ao carregar pedidos.');
    return;
  }

  const lista = (data || []).sort((a, b) => {
    return new Date(dataDoPedido(b) || 0) - new Date(dataDoPedido(a) || 0);
  });

  if (
    state.idsVistos &&
    lista.some((pedido) => !pedido.registro_retroativo && !state.idsVistos.has(String(pedido.id)))
  ) {
    beep();
    aviso('🔔 Novo pedido recebido!');
  }

  state.idsVistos = new Set(lista.map((pedido) => String(pedido.id)));
  state.pedidos = lista;
  atualizarAlarme();
  renderPedidos(false);
}

export function iniciarPedidos() {
  if (state.timerPedidos || !state.rest || !sb) return;

  try {
    state.canalPedidos = sb
      .channel(`pedidos-${state.rest.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'pedidos',
          filter: `restaurante_id=eq.${state.rest.id}`
        },
        carregarPedidos
      )
      .subscribe();
  } catch (error) {
    console.error('Não foi possível iniciar o Realtime:', error);
  }

  state.timerPedidos = setInterval(carregarPedidos, 30000);
}

export function pararPedidos() {
  if (state.canalPedidos && sb) {
    try {
      sb.removeChannel(state.canalPedidos);
    } catch (error) {
      console.warn('Erro ao encerrar canal de pedidos:', error);
    }
  }
  pararAlarme();
  liberarTelaAcesa();
  state.canalPedidos = null;
  clearInterval(state.timerPedidos);
  state.timerPedidos = null;
  state.pedidos = [];
  state.idsVistos = null;
}

// Ordem de prioridade para a cozinha/gestor:
// 1º Pedidos aguardando ação (Novos ou Pix pendente)
// 2º Em preparo (os mais antigos primeiro)
// 3º Em entrega
function pesoPrioridade(pedido) {
  if (pedido.status === 'pendente_pagamento') return 1;
  if (pedido.status === 'pago') return 2;
  if (pedido.status === 'preparando') return 3;
  if (pedido.status === 'saiu_entrega' || pedido.status === 'pronto_retirada') return 4;
  return 5;
}

let ouvinteMenuInstalado = false;

// Valor do item na linha (mesma regra da comanda: subtotal, ou preco x quantidade)
function valorDoItem(item) {
  const preco = Number(item.preco ?? item.preco_unitario) || 0;
  const subtotal = Number(item.subtotal) || preco * quantidadeDoItem(item);
  if (!(subtotal > 0)) return '';
  return `<span class="item-preco">${brl.format(subtotal)}</span>`;
}

// Frete mostrado na linha do endereco (so pedidos de entrega)
function freteResumo(pedido) {
  const valor = brl.format(Number(pedido.taxa_entrega) || 0);
  const km = pedido.distancia_km
    ? ' · ' + Number(pedido.distancia_km).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km'
    : '';
  return `🛵 ${valor}${km}`;
}

// Avisos que continuam no bloco financeiro: frete estimado e desconto
function avisosFinanceiro(pedido) {
  const partes = [];
  if (!ehRetirada(pedido) && /estimad/i.test(pedido.frete_tipo || '')) {
    partes.push('⚠️ frete estimado, confirmar');
  }
  if (descontoDe(pedido) > 0) {
    partes.push(`desconto −${brl.format(descontoDe(pedido))}${pedido.desconto_motivo ? ` (${esc(pedido.desconto_motivo)})` : ''}`);
  }
  return partes.join(' · ');
}

// forcar=false: render automatico (timer/Realtime), respeita menu aberto
export function renderPedidos(forcar = true) {
  // Preserva a rolagem da tela durante atualizações automáticas
  const scrollAtual = window.scrollY;

  const ativos = state.pedidos.filter((p) => !p.registro_retroativo && !ENCERRADOS.includes(p.status));
  const encerrados = state.pedidos.filter((p) => p.registro_retroativo || ENCERRADOS.includes(p.status));
  atualizarBarraDia(encerrados);

  // Faturamento bruto dos pedidos entregues no dia selecionado
  const barraFaturamento = $('resumo-faturamento-dia');
  if (barraFaturamento) {
    const entreguesDia = encerrados.filter((p) => p.status === 'entregue' || p.registro_retroativo);
    const totalDia = entreguesDia.reduce(
      (soma, p) => soma + (Number(p.total) || 0),
      0
    );

    barraFaturamento.innerHTML = `
      <div>
        <span class="resumo-label">Faturamento do dia</span>
        <strong class="resumo-valor">${brl.format(totalDia)}</strong>
      </div>
      <span class="resumo-quantidade">
        ${entreguesDia.length} venda${entreguesDia.length === 1 ? '' : 's'} registrada${entreguesDia.length === 1 ? '' : 's'}
      </span>
    `;
  }

  // Contadores por etapa
  const contAcao = ativos.filter((p) => p.status === 'pendente_pagamento' || p.status === 'pago').length;
  const contPreparo = ativos.filter((p) => p.status === 'preparando').length;
  const contEntrega = ativos.filter((p) => p.status === 'saiu_entrega' || p.status === 'pronto_retirada').length;
  const contEncerrados = encerrados.length;
  const contTodosAtivos = ativos.length;

  // Atualiza badge geral de pedidos
  const badge = $('badge-pedidos');
  if (badge) {
    badge.innerText = contTodosAtivos;
    badge.classList.toggle('hidden', contTodosAtivos === 0);
  }

  // Atualiza números nos chips de filtro
  const chipNum = (id, n) => {
    const el = $(id);
    if (el) el.innerText = n;
  };
  chipNum('chip-num-todos', contTodosAtivos);
  chipNum('chip-num-acao', contAcao);
  chipNum('chip-num-preparo', contPreparo);
  chipNum('chip-num-entrega', contEntrega);
  chipNum('chip-num-encerrados', contEncerrados);

  // Destaca o chip ativo (e informa o estado para leitores de tela)
  document.querySelectorAll('[data-status-filtro]').forEach((btn) => {
    const ativo = btn.dataset.statusFiltro === state.filtroStatus;
    btn.classList.toggle('ativo', ativo);
    btn.setAttribute('aria-pressed', ativo ? 'true' : 'false');
  });

 // Atualiza ícone do som (só o ícone; o texto fica na dica e no leitor de tela)
  if ($('btn-som')) {
    const btnSom = $('btn-som');
    const rotuloSom = state.somLigado
      ? 'Som de novo pedido ligado (toque para silenciar)'
      : 'Som mudo (toque para ligar)';
    btnSom.innerText = state.somLigado ? '🔔' : '🔕';
    btnSom.title = rotuloSom;
    btnSom.setAttribute('aria-label', rotuloSom);
    btnSom.classList.toggle('mudo', !state.somLigado);
  }
  // Filtra e ordena a lista
  let lista = [];
  if (state.filtroStatus === 'encerrados') {
    lista = [...encerrados].sort((a, b) => new Date(dataDoPedido(b) || 0) - new Date(dataDoPedido(a) || 0));
  } else {
    let filtrados = ativos;
    if (state.filtroStatus === 'acao') {
      filtrados = ativos.filter((p) => p.status === 'pendente_pagamento' || p.status === 'pago');
    } else if (state.filtroStatus === 'preparando') {
      filtrados = ativos.filter((p) => p.status === 'preparando');
    } else if (state.filtroStatus === 'saiu_entrega') {
        filtrados = ativos.filter((p) => p.status === 'saiu_entrega' || p.status === 'pronto_retirada');
    }

    // Ordenação inteligente: pedidos que exigem ação primeiro, depois mais antigos
    lista = [...filtrados].sort((a, b) => {
      const pesoA = pesoPrioridade(a);
      const pesoB = pesoPrioridade(b);
      if (pesoA !== pesoB) return pesoA - pesoB;
      return new Date(dataDoPedido(a) || 0) - new Date(dataDoPedido(b) || 0);
    });
  }

  const container = $('lista-pedidos');
  if (!container) return;

  // Menu "Mais opcoes" aberto: nao repinta a lista no render automatico
  if (!forcar && container.querySelector('.menu-acoes-pedido[open]')) {
    state.renderPendente = true;
    if (!ouvinteMenuInstalado) {
      ouvinteMenuInstalado = true;
      // 'toggle' nao borbulha: captura no container, vale para todos os menus
      container.addEventListener('toggle', (e) => {
        if (e.target.open || !state.renderPendente) return;
        state.renderPendente = false;
        renderPedidos();
      }, true);
    }
    window.scrollTo({ top: scrollAtual, behavior: 'instant' });
    return;
  }
  state.renderPendente = false;

  if (!lista.length) {
    let mensagemVazia = 'Nenhum pedido ativo no momento.';
    if (state.filtroStatus === 'acao') mensagemVazia = 'Nenhum pedido aguardando ação. Tudo em dia! 👏';
    else if (state.filtroStatus === 'preparando') mensagemVazia = 'Nenhum pedido na cozinha no momento.';
    else if (state.filtroStatus === 'saiu_entrega') mensagemVazia = 'Nenhum pedido na rota de entrega agora.';
    else if (state.filtroStatus === 'encerrados') mensagemVazia = 'Nenhum pedido encerrado neste dia.';

    container.innerHTML = `
      <div class="painel-vazio">
        <p class="vazio-texto">${esc(mensagemVazia)}</p>
      </div>
    `;
    window.scrollTo({ top: scrollAtual, behavior: 'instant' });
    return;
  }

  container.innerHTML = lista.map((pedido) => {
    const status = statusDe(pedido) || {
      rotulo: pedido.status || '—',
      classe: 'badge-cinza',
      btnClasse: 'btn-verde'
    };

    const encerrado = ENCERRADOS.includes(pedido.status);
    const minutos = minutosDesde(dataDoPedido(pedido));

    // Destaque visual para pedidos demorando
    let classeAtraso = '';
    let badgeTempoHTML = '';
    if (!encerrado) {
      if (minutos >= 45) {
        classeAtraso = 'card-atraso-critico';
        badgeTempoHTML = `<span class="tag-tempo atraso-critico">⚠️ ${minutos} min</span>`;
      } else if (minutos >= 30) {
        classeAtraso = 'card-atraso-alerta';
        badgeTempoHTML = `<span class="tag-tempo atraso-alerta">⏰ ${minutos} min</span>`;
      } else {
        badgeTempoHTML = `<span class="tag-tempo">há ${minutos} min</span>`;
      }
    }

    const itensHTML = itensDe(pedido).map((item) => {
      const obs = item.observacao ? `<div class="item-obs">Obs: ${esc(item.observacao)}</div>` : '';
      return `
        <li class="item-linha">
          <span class="item-qtd">${quantidadeDoItem(item)}x</span>
          <span class="item-nome">${esc(item.nome)}</span>
          ${valorDoItem(item)}
          ${adicionaisDoItem(item).length ? `<div class="item-obs">+ ${adicionaisDoItem(item).map((n) => esc(n)).join(', ')}</div>` : ''}
          ${obs}
        </li>
      `;
    }).join('');

    const estaProcessando = String(state.processandoPedidoId) === String(pedido.id);

    return `
      <div class="card-pedido ${classeAtraso}" id="card-ped-${esc(pedido.id)}">
        <div class="card-topo">
          <div class="card-cliente">
            <h3 class="cliente-nome">${esc(pedido.cliente_nome)}</h3>
            <div class="cliente-meta">
              ${ehManual(pedido) ? '<span class="tag-origem">Manual</span>' : ''}
              <span class="pedido-hora">${esc(hora(dataDoPedido(pedido)))}</span>
              ${badgeTempoHTML}
              <span class="pedido-cod">#${esc(codigo(pedido))}</span>
            </div>
          </div>
          <span class="badge-status ${status.classe}">
            ${esc(status.rotulo)}
          </span>
        </div>

        <ul class="lista-itens">${itensHTML}</ul>

        <div class="card-endereco">
          ${
            ehRetirada(pedido)
              ? `<span class="end-icone">🏪</span>
                 <span class="end-texto"><strong>Retirada no balcão</strong></span>`
              : `<span class="end-icone">📍</span>
                 <span class="end-texto">
                   <strong>${esc(nomeBairroPedido(pedido))}</strong> — ${esc(pedido.endereco_completo)}
                 </span>
                 <span class="end-frete">${freteResumo(pedido)}</span>`
          }
        </div>

        ${pedido.observacao ? `
          <div class="card-obs-geral">
            <strong>Observação:</strong> ${esc(pedido.observacao)}
          </div>
        ` : ''}

        <div class="card-financeiro">
          <div class="pagto-info">
            <span class="pagto-forma">${esc(rotuloPagamento(pedido))}</span>
            ${clienteAvisouPagamento(pedido) ? '<span class="pagto-forma" style="color:#b45309;font-weight:700">💬 Cliente avisou que pagou</span>' : ''}
            ${avisosFinanceiro(pedido) ? `<span class="pagto-taxa">${avisosFinanceiro(pedido)}</span>` : ''}
          </div>
          <strong class="pagto-total">${brl.format(Number(pedido.total) || 0)}</strong>
        </div>

        <div class="card-acoes">
          ${
            (status.prox || status.soAceitar)
              ? `
                <button
                  data-avancar="${esc(pedido.id)}"
                  class="btn-acao-principal ${status.btnClasse}"
                  ${estaProcessando ? 'disabled' : ''}
                >
                  ${estaProcessando ? 'Salvando...' : esc(status.acao)}
                </button>
              `
              : ''
          }

          <button
            data-zap="${esc(pedido.id)}"
            class="btn-acao-sec btn-zap"
            title="Avisar o cliente pelo WhatsApp"
            aria-label="Avisar o cliente pelo WhatsApp"
          >
            💬 ${rotuloAvisoZap(pedido)}
          </button>

          <details class="menu-acoes-pedido">
            <summary title="Mais opções" aria-label="Mais opções do pedido">
              <span aria-hidden="true">⋮</span>
            </summary>
            <div class="menu-acoes-lista">
              ${(ehRetirada(pedido) || encerrado) ? '' : `
                <button data-entregador="${esc(pedido.id)}">
                  🛵 Enviar ao entregador
                </button>
                <button data-copiar-local="${esc(pedido.id)}">
                  📋 Copiar localização
                </button>
              `}

              <button data-imprimir="${esc(pedido.id)}" class="btn-comanda">
                🖨️ Imprimir comanda
              </button>

              ${encerrado ? '' : `
                <button
                  data-cancelar="${esc(pedido.id)}"
                  class="btn-cancelar"
                  ${estaProcessando ? 'disabled' : ''}
                  title="Cancelar pedido"
                >
                  Cancelar pedido
                </button>
              `}
            </div>
          </details>
        </div>

      </div>
    `;
  }).join('');

  // Restaura a posição da tela exatamente de onde estava
  window.scrollTo({ top: scrollAtual, behavior: 'instant' });
}

function foneZap(pedido) {
  let numero = telefoneDoPedido(pedido);
  if (!numero) return null;

  if (!numero.startsWith('55') && numero.length <= 11) {
    numero = `55${numero}`;
  }

  return numero;
}

/* ===== Localização do cliente para o entregador ===== */

// Nome do bairro "de verdade" (sem os textos de aviso)
function bairroReal(pedido) {
  const nome = nomeBairroPedido(pedido);
  const avisos = ['Bairro não informado', 'Localização GPS', 'Retirada no balcão'];
  return avisos.includes(nome) ? '' : nome;
}

// Link do mapa: ponto exato se o cliente usou o GPS, senão busca pelo endereço digitado
function linkLocalizacao(pedido) {
  const lat = Number(pedido.cliente_lat);
  const lon = Number(pedido.cliente_lon);
  const temGps = pedido.cliente_lat != null && pedido.cliente_lon != null
    && Number.isFinite(lat) && Number.isFinite(lon);

  if (temGps) {
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
      exata: true
    };
  }

  const busca = [pedido.endereco_completo, bairroReal(pedido), state.rest && state.rest.cidade]
    .filter(Boolean)
    .join(', ');

  return {
    url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(busca)}`,
    exata: false
  };
}

function textoEntregador(pedido) {
  const { url, exata } = linkLocalizacao(pedido);
  const bairro = bairroReal(pedido);
  const fone = telefoneDoPedido(pedido);
  const total = brl.format(Number(pedido.total) || 0);

  const linhas = [
    `🛵 *${state.rest.nome}* · Pedido #${codigo(pedido)}`,
    '',
    `*Cliente:* ${pedido.cliente_nome || '—'}`
  ];

  if (fone) linhas.push(`*Telefone:* ${fone}`);
  linhas.push(`*Endereço:* ${bairro ? `${bairro} — ` : ''}${pedido.endereco_completo || '—'}`);
  if (pedido.observacao) linhas.push(`*Obs:* ${pedido.observacao}`);

  linhas.push(
    pagaNaEntrega(pedido)
      ? `*Receber:* ${total} (${rotuloPagamento(pedido)})`
      : `*Pagamento:* ${rotuloPagamento(pedido)}`
  );

  linhas.push(
    '',
    exata
      ? `📍 Localização do cliente (GPS): ${url}`
      : `📍 Mapa pelo endereço digitado (aproximado): ${url}`
  );

  return linhas.join('\n');
}

async function copiarLocalizacao(pedido) {
  const { url, exata } = linkLocalizacao(pedido);

  try {
    await navigator.clipboard.writeText(url);
    aviso(exata
      ? 'Link da localização copiado'
      : 'Link copiado. Como o cliente não usou o GPS, ele é aproximado (pelo endereço digitado).');
  } catch (erro) {
    window.prompt('Copie o link da localização:', url);
  }
}

function abrirZapEntregador(pedido, entregador) {
  window.open(
    `https://wa.me/${entregador.whatsapp}?text=${encodeURIComponent(textoEntregador(pedido))}`,
    '_blank',
    'noopener,noreferrer'
  );
}

// Com 2 ou mais entregadores ativos, pergunta qual
function escolherEntregador(pedido, entregadores) {
  const antigo = document.getElementById('modal-entregador');
  if (antigo) antigo.remove();

  const fundo = document.createElement('div');
  fundo.id = 'modal-entregador';
  fundo.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.5);'
    + 'display:flex;align-items:center;justify-content:center;padding:16px;';

  const caixa = document.createElement('div');
  caixa.style.cssText = 'background:#ffffff;color:#111827;border-radius:14px;padding:16px;'
    + 'width:100%;max-width:340px;display:flex;flex-direction:column;gap:8px;';

  const titulo = document.createElement('p');
  titulo.textContent = 'Enviar para qual entregador?';
  titulo.style.cssText = 'font-weight:800;font-size:16px;margin:0 0 4px;color:#111827;';
  caixa.appendChild(titulo);

  const fechar = () => fundo.remove();

  entregadores.forEach((entregador) => {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.textContent = `🛵 ${entregador.nome}`;
    botao.style.cssText = 'padding:12px;border-radius:10px;border:1px solid #d1d5db;'
      + 'background:#f9fafb;color:#111827;font-size:15px;font-weight:700;text-align:left;cursor:pointer;';
    botao.addEventListener('click', () => {
      fechar();
      abrirZapEntregador(pedido, entregador);
    });
    caixa.appendChild(botao);
  });

  const cancelar = document.createElement('button');
  cancelar.type = 'button';
  cancelar.textContent = 'Cancelar';
  cancelar.style.cssText = 'padding:10px;border-radius:10px;border:1px solid #e5e7eb;'
    + 'background:#ffffff;color:#6b7280;font-size:14px;font-weight:700;cursor:pointer;';
  cancelar.addEventListener('click', fechar);
  caixa.appendChild(cancelar);

  fundo.addEventListener('click', (evento) => {
    if (evento.target === fundo) fechar();
  });

  fundo.appendChild(caixa);
  document.body.appendChild(fundo);
}

function enviarAoEntregador(pedido) {
  const ativos = (state.entregadores || []).filter((entregador) => entregador.ativo);

  if (!ativos.length) {
    return aviso('Cadastre um entregador na aba Entrega para usar este botão.');
  }

  // Só um entregador: manda direto
  if (ativos.length === 1) return abrirZapEntregador(pedido, ativos[0]);

  escolherEntregador(pedido, ativos);
}

function textoZap(pedido) {
  const nome = String(pedido.cliente_nome || '').split(' ')[0];
  const valor = brl.format(Number(pedido.total) || 0);

  const mensagens = {
    pendente_pagamento: pagaNaEntrega(pedido)
      ? `Recebemos seu pedido de ${valor}! Já vamos confirmar e começar o preparo. O pagamento é na entrega (${rotuloPagamento(pedido)}).`
      : `Recebemos seu pedido de ${valor}! Falta só o pagamento via Pix para confirmarmos.`,
    pago: 'Pagamento confirmado ✅ Já vamos preparar seu pedido!',
    preparando: 'Seu pedido está em preparo 👨‍🍳',
    pronto_retirada: 'Seu pedido está pronto, pode vir buscar 🛍️',
    saiu_entrega: 'Seu pedido saiu para entrega 🛵',
    entregue: 'Obrigado pela preferência! 🙏',
    cancelado: 'Seu pedido foi cancelado. Qualquer dúvida, é só responder aqui.'
  };

  // Cancelado: mensagem amigável com o motivo (se houver), sem link
  if (pedido.status === 'cancelado') {
    return montarMensagemCancelamento(pedido, {
      nome,
      loja: state.rest.nome,
      motivo: pedido.cancelamento_motivo,
    });
  }

  // Link para o cliente voltar à tela de acompanhamento do pedido
  const slug = state.rest && state.rest.slug;
  const link = (slug && pedido.id)
    ? `${window.location.origin}/?r=${encodeURIComponent(slug)}&p=${encodeURIComponent(pedido.id)}`
    : '';
  const sufixo = link ? `\n\nAcompanhe seu pedido: ${link}` : '';

  // Retirada: avisa que está pronto (o pedido fica em preparo até a retirada)
  if (ehRetirada(pedido) && pedido.status === 'preparando') {
    return `Olá ${nome}! ${state.rest.nome}: Seu pedido de ${valor} está pronto, pode retirar no balcão! 🙌${sufixo}`;
  }

  return `Olá ${nome}! ${state.rest.nome}: ${mensagens[pedido.status] || 'Sobre o seu pedido:'}${sufixo}`;
}

// Nomes dos adicionais gravados no item (pedidos antigos ou sem adicional devolvem lista vazia)
function adicionaisDoItem(item) {
  return Array.isArray(item?.adicionais)
    ? item.adicionais.map((a) => String(a?.nome || '').trim()).filter(Boolean)
    : [];
}

// Impressão da comanda 58mm idêntica à versão validada
function imprimirComanda(pedido) {
  const linhas = itensDe(pedido).map((item) => {
    const quantidade = quantidadeDoItem(item);
    const preco = Number(item.preco ?? item.preco_unitario) || 0;
    const subtotalItem = Number(item.subtotal) || preco * quantidade;

    return `
      <div class="item">
        <span>${quantidade}x ${esc(item.nome)}</span>
        <span>${brl.format(subtotalItem)}</span>
      </div>
      ${adicionaisDoItem(item).length ? `<div class="obs">+ ${adicionaisDoItem(item).map((n) => esc(n)).join(', ')}</div>` : ''}
      ${item.observacao ? `<div class="obs">Obs.: ${esc(item.observacao)}</div>` : ''}
    `;
  }).join('');

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font: 13px monospace; width: 58mm; margin: 0; padding: 4px; }
          h1 { font-size: 15px; margin: 0 0 4px; }
          hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
          .item { display: flex; justify-content: space-between; gap: 5px; padding: 2px 0; }
          .obs { font-size: 11px; padding-bottom: 3px; }
          .total { font-weight: bold; font-size: 15px; }
        </style>
      </head>
      <body>
        <h1>${esc(state.rest.nome)}</h1>
        <div>Pedido #${esc(codigo(pedido))} · ${esc(hora(dataDoPedido(pedido)))}${ehManual(pedido) ? ' · Manual' : ''}${pedido.registro_retroativo ? ' · Registro retroativo' : ''}</div>
        <hr>
        <div><b>Cliente:</b> ${esc(pedido.cliente_nome)}</div>
        <div><b>WhatsApp:</b> ${esc(telefoneDoPedido(pedido) || 'Não informado')}</div>
        ${
          ehRetirada(pedido)
            ? '<div><b>RETIRADA NO BALCÃO</b></div>'
            : `<div><b>Bairro:</b> ${esc(nomeBairroPedido(pedido))}</div>
               <div><b>Endereço:</b> ${esc(pedido.endereco_completo)}</div>`
        }
        <hr>
        <b>ITENS DO PEDIDO</b>
        ${linhas}
        <hr>
        <div class="item"><span>Subtotal:</span><span>${brl.format(Number(pedido.subtotal) || 0)}</span></div>
        ${
          ehRetirada(pedido)
            ? ''
            : `<div class="item"><span>Entrega${pedido.distancia_km ? ' (' + Number(pedido.distancia_km).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km)' : ''}${/estimad/i.test(pedido.frete_tipo || '') ? ' - CONFIRMAR' : ''}:</span><span>${brl.format(Number(pedido.taxa_entrega) || 0)}</span></div>`
        }
        ${
          descontoDe(pedido) > 0
            ? `<div class="item"><span>Desconto:</span><span>-${brl.format(descontoDe(pedido))}</span></div>
               ${pedido.desconto_motivo ? `<div class="obs">${esc(pedido.desconto_motivo)}</div>` : ''}`
            : ''
        }
        <hr>
        <div class="item total"><span>TOTAL:</span><span>${brl.format(Number(pedido.total) || 0)}</span></div>
        <div>Pagamento: ${esc(rotuloPagamento(pedido) || 'Não informado')}</div>
        <div>Status: ${esc(statusDe(pedido)?.rotulo || pedido.status || '')}</div>
        ${pedido.observacao ? `<hr><b>Observação:</b><div>${esc(pedido.observacao)}</div>` : ''}
      </body>
    </html>
  `;

  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(iframe);

  iframe.onload = () => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (error) {
      console.error('Erro ao imprimir comanda:', error);
      aviso('Não foi possível abrir a impressão.');
    } finally {
      setTimeout(() => iframe.remove(), 2000);
    }
  };

  iframe.srcdoc = html;
}

// Mudança de status com proteção contra clique duplo
async function mudarStatus(pedido, novoStatus, mensagem) {
  if (state.processandoPedidoId) return;

  state.processandoPedidoId = pedido.id;
  renderPedidos();

  try {
    const dados = { status: novoStatus };
    // Qualquer avanço de status também conta como "aceito"
    if (!pedido.aceito_em) dados.aceito_em = new Date().toISOString();

    const resultado = await atualizar('pedidos', pedido.id, dados, mensagem);

    if (resultado) {
      pedido.status = resultado.status;
      pedido.aceito_em = resultado.aceito_em || dados.aceito_em || pedido.aceito_em;
    }
  } finally {
    state.processandoPedidoId = null;
    atualizarAlarme();
    renderPedidos();
  }
}

// Aceitar sem mudar o status (usado no Pix novo): só para o alarme
async function aceitarPedido(pedido) {
  if (state.processandoPedidoId) return;

  state.processandoPedidoId = pedido.id;
  renderPedidos();

  try {
    const aceitoEm = new Date().toISOString();
    const resultado = await atualizar('pedidos', pedido.id, { aceito_em: aceitoEm }, 'Pedido aceito');

    if (resultado) {
      pedido.aceito_em = resultado.aceito_em || aceitoEm;
    }
  } finally {
    state.processandoPedidoId = null;
    atualizarAlarme();
    renderPedidos();
  }
}
function configurarEventos() {
    // Cada toque tenta liberar o áudio de novo (o navegador pode pausá-lo sozinho)
  document.addEventListener('click', desbloquearAudio);

  // Fecha os menus de opções ao clicar fora deles.
  document.addEventListener('click', (evento) => {
    if (!(evento.target instanceof Element)) return;

    document.querySelectorAll('.menu-acoes-pedido[open]').forEach((menu) => {
      if (!menu.contains(evento.target)) {
        menu.open = false;
      }
    });
  });

  document.addEventListener('touchstart', desbloquearAudio);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (state.audioCtx) desbloquearAudio();
    atualizarTelaAcesa();
  });

  const listaEl = $('lista-pedidos');
  if (listaEl) {
    listaEl.addEventListener('click', async (evento) => {
      const encontrarPedido = (atributo) => {
        const botao = evento.target.closest(`[${atributo}]`);
        return botao
          ? achar(state.pedidos, botao.getAttribute(atributo))
          : null;
      };

      let pedido;

      const menuAberto = evento.target.closest('.menu-acoes-pedido');
      if (
        menuAberto &&
        evento.target.closest('[data-zap], [data-entregador], [data-copiar-local], [data-imprimir], [data-cancelar]')
      ) {
        menuAberto.open = false;
      }

      if ((pedido = encontrarPedido('data-avancar'))) {
        const status = statusDe(pedido);
                if (status?.soAceitar) {
          await aceitarPedido(pedido);
          irParaAbaDoStatus('preparando');
          return;
        }
        if (status?.prox) {
          await mudarStatus(
            pedido,
            status.prox,
            STATUS[status.prox]?.rotulo || 'Status atualizado'
          );
          irParaAbaDoStatus(status.prox);
        }
        return;
      }

      if ((pedido = encontrarPedido('data-cancelar'))) {
        const nomeCli = pedido.cliente_nome ? `de ${pedido.cliente_nome}` : '';
        const codPed = codigo(pedido);
        if (confirm(`Tem certeza que deseja cancelar o pedido #${codPed} ${nomeCli}?\n\nEsta ação não poderá ser desfeita.`)) {
          await mudarStatus(pedido, 'cancelado', 'Pedido cancelado');
        }
        return;
      }

      if ((pedido = encontrarPedido('data-zap'))) {
        const numero = foneZap(pedido);
        if (!numero) return aviso('Pedido sem telefone cadastrado.');

        window.open(
          `https://wa.me/${numero}?text=${encodeURIComponent(textoZap(pedido))}`,
          '_blank',
          'noopener,noreferrer'
        );
        return;
      }

      if ((pedido = encontrarPedido('data-copiar-local'))) {
      copiarLocalizacao(pedido);
      return;
    }

    if ((pedido = encontrarPedido('data-entregador'))) {
      enviarAoEntregador(pedido);
      return;
    }

    if ((pedido = encontrarPedido('data-imprimir'))) {
        imprimirComanda(pedido);
      }
    });
  }

  const abaPedidos = $('aba-pedidos');
  if (abaPedidos) {
    abaPedidos.addEventListener('click', (evento) => {
      const filtro = evento.target.closest('[data-status-filtro]');
      if (filtro) {
        state.filtroStatus = filtro.dataset.statusFiltro;
        renderPedidos();
        return;
      }

  if (evento.target.closest('#btn-som')) {
        state.somLigado = !state.somLigado;
        desbloquearAudio();
        atualizarAlarme();
        renderPedidos();
        if (state.somLigado) beep();
      }
    });
  }
}

function irParaAbaDoStatus(novoStatus) {
  const mapa = {
    pendente_pagamento: 'acao',
    pago: 'acao',
    preparando: 'preparando',
    saiu_entrega: 'saiu_entrega',
    pronto_retirada: 'saiu_entrega',
    entregue: 'encerrados'
  };
  const aba = mapa[novoStatus];
  if (!aba) return;
  if (aba === 'encerrados' && state.diaEncerrados) {
    state.diaEncerrados = null;
    state.idsVistos = null;
    carregarPedidos();
  }
  state.filtroStatus = aba;
  renderPedidos();
}

let eventosConfigurados = false;

export function inicializarPedidos() {
  if (eventosConfigurados) return;
  configurarEventos();
  eventosConfigurados = true;
}
