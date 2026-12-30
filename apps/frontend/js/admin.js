import { sb, configurado } from './admin-supabase.js';
import { state } from './admin-state.js';
import { $, aviso, tratarErro } from './admin-utils.js';
import { carregarPedidos, iniciarPedidos, pararPedidos, inicializarPedidos } from './admin-pedidos.js';
import { inicializarPedidoManual } from './admin-pedido-manual.js';
import { carregarProdutos, inicializarProdutos } from './admin-produtos.js';
import { inicializarAdicionais } from './admin-adicionais.js';
import { inicializarVinculoAdicionais } from './admin-adicionais-vinculo.js';
import { inicializarEdicaoProduto } from './admin-editar-produto.js';
import { abrirAbaPainel, fecharAbaPainel, inicializarAbaPainel } from './admin-painel.js';
import { inicializarCardapioPdf } from './admin-cardapio-pdf.js';
import { carregarBairros, preencherRestaurante, inicializarEntrega } from './admin-entrega.js';
import { preencherIdentidade, inicializarIdentidade } from './admin-identidade.js';
import { abrirAbaCustos, inicializarCustos } from './admin-custos.js';
import './admin-fases.js';
import './admin-editar.js';
import './admin-produtos-ordem.js';
import './admin-destaque.js';
import './admin-clientes.js';
import './admin-selos-relatorio.js';

let inicializacaoEmAndamento = false;

// Telas que ficam dentro da Gestão: na barra, o destaque vai para o botão Gestão
const TELAS_DA_GESTAO = ['custos', 'entrega', 'config'];
const TODAS_AS_ABAS = ['painel', 'pedidos', 'produtos', 'clientes', 'gestao', 'custos', 'entrega', 'config'];

function mostrarAba(nome) {
  const destaque = TELAS_DA_GESTAO.includes(nome) ? 'gestao' : nome;

  TODAS_AS_ABAS.forEach((aba) => {
    $(`aba-${aba}`).classList.toggle('hidden', aba !== nome);
  });

  // Só os botões da barra (os atalhos dentro da Gestão não entram aqui)
  document.querySelectorAll('#abas [data-aba]').forEach((botao) => {
    const ativo = botao.dataset.aba === destaque;
    botao.classList.toggle('ativa', ativo);
    if (ativo) botao.setAttribute('aria-current', 'page');
    else botao.removeAttribute('aria-current');
  });

  document.querySelectorAll('#atalhos-gestao [data-conta-atalho], #atalhos-gestao [data-gestao-atalho]').forEach((botao) => {
    botao.classList.remove('ativa');
    botao.removeAttribute('aria-current');
  });

  document.querySelectorAll('#atalhos-gestao [data-aba]').forEach((botao) => {
    const ativo = botao.dataset.aba === nome;
    botao.classList.toggle('ativa', ativo);
    if (ativo) botao.setAttribute('aria-current', 'page');
    else botao.removeAttribute('aria-current');
  });
  const atalhosGestao = document.getElementById('atalhos-gestao');
  if (atalhosGestao && TELAS_DA_GESTAO.includes(nome)) atalhosGestao.open = true;

  // O painel só busca números enquanto está aberto
  if (nome === 'painel') abrirAbaPainel();
  else fecharAbaPainel();

  if (nome === 'custos') abrirAbaCustos();
}

function configurarNavegacao() {
  // Atalhos diretos para os ajustes dentro da aba Conta.
  $('tela-admin').addEventListener('click', (evento) => {
    const atalhoGestao = evento.target.closest('[data-gestao-atalho]');
    if (atalhoGestao) {
      const destinos = {
        'fin-vendas': ['custos', 'financeiro-vendas'],
        'fin-despesas': ['custos', 'custos-lista-titulo'],
        'fin-resultado': ['custos', 'custos-resumo'],
        'ent-dados': ['entrega', 'entrega-dados'],
        'ent-bairros': ['entrega', 'entrega-bairros'],
        'ent-entregadores': ['entrega', 'entrega-entregadores']
      };
      const [aba, destinoId] = destinos[atalhoGestao.dataset.gestaoAtalho];
      mostrarAba(aba);
      atalhoGestao.classList.add('ativa');
      atalhoGestao.setAttribute('aria-current', 'location');
      const destino = document.getElementById(destinoId);
      if (destino) requestAnimationFrame(() => destino.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      return;
    }

    const atalho = evento.target.closest('[data-conta-atalho]');
    if (atalho) {
      const destinos = {
        horarios: 'cartao-horarios',
        previsao: 'cartao-previsao',
        pix: 'cartao-chave-pix',
        whatsapp: 'cartao-whatsapp',
        imagens: 'atalho-imagens',
        cores: 'atalho-cores',
        seguranca: 'atalho-seguranca',
        avisos: 'cartao-avisos',
        aparencia: 'atalho-aparencia'
      };
      mostrarAba('config');
      document.querySelectorAll('#atalhos-gestao [data-conta-atalho], #atalhos-gestao [data-gestao-atalho]').forEach((item) => {
        const ativo = item === atalho;
        item.classList.toggle('ativa', ativo);
        if (ativo) item.setAttribute('aria-current', 'location');
        else item.removeAttribute('aria-current');
      });
      const destino = document.getElementById(destinos[atalho.dataset.contaAtalho]);
      const acordeao = destino?.querySelector('details.conta-acordeao');
      if (acordeao) acordeao.open = true;
      if (destino) {
        requestAnimationFrame(() => destino.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
      return;
    }

    const botao = evento.target.closest('[data-aba]');
    if (!botao) return;

    mostrarAba(botao.dataset.aba);
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
}

function mostrarSemAcesso() {
  $('sem-acesso').classList.remove('hidden');
  $('abas').classList.add('hidden');

  TODAS_AS_ABAS.forEach((aba) => {
    $(`aba-${aba}`).classList.add('hidden');
  });
}

function esconderSemAcesso() {
  $('sem-acesso').classList.add('hidden');
  $('abas').classList.remove('hidden');
}

async function iniciarPainel() {
  if (!sb || inicializacaoEmAndamento) return;

  inicializacaoEmAndamento = true;

  try {
    const { data, error } = await sb
      .from('restaurante_usuarios')
      .select('restaurantes(*)')
      .limit(1);

    if (error) {
      tratarErro(error, 'Não foi possível carregar seu restaurante.');
      return;
    }

    if (!data?.length || !data[0].restaurantes) {
      mostrarSemAcesso();
      return;
    }

    state.rest = data[0].restaurantes;
    esconderSemAcesso();

    $('rest-nome').innerText = state.rest.nome;
    $('sidebar-rest-nome').innerText = state.rest.nome;
    $('sidebar-rest-avatar').innerText = (state.rest.nome || 'L').trim().charAt(0).toUpperCase();
    const linkCardapio = `index.html?r=${encodeURIComponent(state.rest.slug)}`;
    const elLink = $('rest-link');
    elLink.href = linkCardapio;
    elLink.innerText = `Cardápio: index.html?r=${state.rest.slug}`;

    preencherRestaurante();
    preencherIdentidade();
    mostrarAba('pedidos');

    await Promise.all([
      carregarPedidos(),
      carregarProdutos(),
      carregarBairros()
    ]);

    iniciarPedidos();
  } finally {
    inicializacaoEmAndamento = false;
  }
}

async function checarSessao() {
  if (!configurado || !sb) {
    $('aviso-config').classList.remove('hidden');
    $('aviso-config').innerText =
      'Configuração do Supabase ausente ou biblioteca não carregada.';
    return;
  }

  const { data, error } = await sb.auth.getSession();

  if (error) {
    tratarErro(error, 'Erro ao verificar sessão.');
    return;
  }

  const sessao = data?.session;

  $('tela-login').classList.toggle('hidden', Boolean(sessao));
  $('tela-admin').classList.toggle('hidden', !sessao);

  if (sessao) {
    await iniciarPainel();
  } else {
    pararPedidos();
    fecharAbaPainel();
    state.rest = null;
  }
}

function configurarLogin() {
  $('form-login').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (!sb) return;

    const botao = $('btn-login');
    botao.disabled = true;
    botao.innerText = 'Entrando...';

    const { error } = await sb.auth.signInWithPassword({
      email: $('login-email').value.trim(),
      password: $('login-senha').value
    });

    botao.disabled = false;
    botao.innerText = 'Entrar';

    if (error) {
      alert('E-mail ou senha incorretos.');
      return;
    }

    $('login-senha').value = '';
    await checarSessao();
  });

  $('btn-sair').addEventListener('click', async () => {
    if (!sb) return;

    await sb.auth.signOut();
    pararPedidos();
    fecharAbaPainel();
    state.rest = null;
    await checarSessao();
  });
}

function configurarConta() {
  $('form-senha').addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const novaSenha = $('nova-senha').value;
    const confirmaSenha = $('confirma-senha').value;

    if (novaSenha.length < 6) {
      aviso('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }

    if (novaSenha !== confirmaSenha) {
      aviso('As senhas digitadas não coincidem.');
      return;
    }

    const botao = $('btn-alterar-senha');
    botao.disabled = true;
    botao.innerText = 'Alterando...';

    const { error } = await sb.auth.updateUser({ password: novaSenha });

    botao.disabled = false;
    botao.innerText = 'Alterar Senha';

    if (error) {
      tratarErro(error, 'Erro ao alterar a senha.');
      return;
    }

    $('form-senha').reset();
    aviso('Senha alterada com sucesso!');
  });
}

function inicializar() {
  inicializarPedidos();
  inicializarPedidoManual();
  inicializarProdutos();
  inicializarAdicionais();
  inicializarVinculoAdicionais();
  inicializarEdicaoProduto();
  inicializarEntrega();
  inicializarIdentidade();
  inicializarAbaPainel();
  inicializarCardapioPdf();
  inicializarCustos();
  configurarNavegacao();
  configurarLogin();
  configurarConta();

  window.addEventListener('admin:session-expired', async () => {
    if (sb) await sb.auth.signOut();
    pararPedidos();
    fecharAbaPainel();
    state.rest = null;
    await checarSessao();
  });

  checarSessao();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', inicializar, { once: true });
} else {
  inicializar();
}
