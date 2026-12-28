import { state } from './admin-state.js';

const CHAVE = 'cardapio-admin-theme';

function lerTema() {
  try { return localStorage.getItem(CHAVE) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; }
}

function rotulo(t) {
  const b = document.getElementById('tema-btn-conta');
  if (b) b.textContent = t === 'dark' ? '☀️ Mudar para o modo claro' : '🌙 Mudar para o modo escuro';
  document.querySelectorAll('.sidebar-theme').forEach((botao) => {
    botao.textContent = t === 'dark' ? '☀️ Modo claro' : '🌙 Modo escuro';
  });
}

function aplicar(t, salvar) {
  if (t === 'dark') document.documentElement.setAttribute('data-admin-theme', 'dark');
  else document.documentElement.removeAttribute('data-admin-theme');
  if (salvar) { try { localStorage.setItem(CHAVE, t); } catch (e) {} }
  rotulo(t);
}

function injetarCss() {
  if (document.getElementById('avatar-conta-css')) return;
  const s = document.createElement('style');
  s.id = 'avatar-conta-css';
  s.textContent =
    '.admin-header #sino-btn { margin-left:auto; }' +
    '#conta-avatar { flex:none; width:44px; height:44px; padding:0; overflow:hidden; display:flex; align-items:center; justify-content:center;' +
    ' border-radius:50%; border:2px solid rgba(201,162,75,.7); background:rgba(127,127,127,.15); color:inherit; font:800 18px/1 Fraunces, Georgia, serif; cursor:pointer; }';
  document.head.appendChild(s);
}

function inicial() {
  const el = document.querySelector('.admin-rest-nome');
  const n = (state.rest && state.rest.nome) || (el ? el.textContent : '') || '';
  return (n.trim().charAt(0) || '•').toUpperCase();
}

function desenharAvatar(av) {
  const logo = (state.rest && state.rest.logo_url) ? state.rest.logo_url : '';
  const chave = logo + '|' + inicial();
  if (av.dataset.chave === chave) return;
  av.dataset.chave = chave;
  av.textContent = '';
  if (logo) {
    const img = document.createElement('img');
    img.src = logo;
    img.alt = '';
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
    img.onerror = () => { av.textContent = inicial(); };
    av.appendChild(img);
  } else {
    av.textContent = inicial();
  }
}

function montar() {
  const cab = document.querySelector('.admin-header');
  if (!cab) return;
  let av = document.getElementById('conta-avatar');
  if (!av) {
    av = document.createElement('button');
    av.id = 'conta-avatar';
    av.type = 'button';
    av.setAttribute('data-aba', 'config');
    av.setAttribute('aria-label', 'Conta e configurações');
    av.title = 'Conta e configurações';
    cab.appendChild(av);
  }
  const sino = document.getElementById('sino-btn');
  if (sino && sino.parentNode === cab && av.previousElementSibling !== sino) cab.appendChild(av);
  desenharAvatar(av);
  rotulo(lerTema());
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-tema-alternar]')) return;
  aplicar(lerTema() === 'dark' ? 'light' : 'dark', true);
});

injetarCss();
aplicar(lerTema(), false);
montar();
setInterval(montar, 1000);
