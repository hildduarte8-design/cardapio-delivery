const CHAVE = 'tema-admin-v2';
const ADMIN = 'html[data-theme="dark"]:has(#tela-admin:not(.hidden))';

function lerTema() {
  try { return localStorage.getItem(CHAVE) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; }
}

function injetarCss() {
  if (document.getElementById('tema-css')) return;
  const s = document.createElement('style');
  s.id = 'tema-css';
  s.textContent = `
    ${ADMIN} { filter: invert(1) hue-rotate(180deg); background: #fff; }
    ${ADMIN} :is(img, video, canvas, picture, iframe, #tema-btn, [style*="background-image"]) {
      filter: invert(1) hue-rotate(180deg);
    }
    #tema-btn { position:relative; flex:none; width:44px; height:44px; display:flex; align-items:center; justify-content:center;
      border-radius:12px; color:inherit; font-size:20px; line-height:1; cursor:pointer; background:none; border:0; }
  `;
  document.head.appendChild(s);
}

function rotulos(t) {
  const hdr = document.getElementById('tema-btn');
  if (hdr) {
    hdr.textContent = t === 'dark' ? '☀️' : '🌙';
    hdr.setAttribute('aria-label', t === 'dark' ? 'Mudar para o modo claro' : 'Mudar para o modo escuro');
    hdr.title = hdr.getAttribute('aria-label');
  }
  const conta = document.getElementById('tema-btn-conta');
  if (conta) conta.textContent = t === 'dark' ? '☀️ Mudar para o modo claro' : '🌙 Mudar para o modo escuro';
}

function aplicar(t, salvar) {
  document.documentElement.setAttribute('data-theme', t);
  if (salvar) { try { localStorage.setItem(CHAVE, t); } catch (e) {} }
  rotulos(t);
}

function montar() {
  const cab = document.querySelector('.admin-header');
  if (cab && !document.getElementById('tema-btn')) {
    const b = document.createElement('button');
    b.id = 'tema-btn';
    b.type = 'button';
    b.setAttribute('data-tema-alternar', '');
    cab.appendChild(b);
  }
  rotulos(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-tema-alternar]')) {
    const atual = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    aplicar(atual === 'dark' ? 'light' : 'dark', true);
    return;
  }
  if (e.target.closest('[data-sair-conta]')) {
    if (!confirm('Sair da conta?')) return;
    const sair = document.getElementById('btn-sair');
    if (sair) sair.click();
  }
});

injetarCss();
aplicar(lerTema(), false);
montar();
setInterval(montar, 1000);
