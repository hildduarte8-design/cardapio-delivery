const CHAVE = 'tema-admin';

function lerTema() {
  try { return localStorage.getItem(CHAVE) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; }
}

function injetarCss() {
  if (document.getElementById('tema-css')) return;
  const s = document.createElement('style');
  s.id = 'tema-css';
  s.textContent = `
    :root[data-theme="light"] {
      color-scheme: light;
      --bg: #F5F3EE;
      --card: #FFFFFF;
      --card-hover: #F0EDE6;
      --card-alt: #F7F5F0;
      --borda: #E2DED5;
      --borda-suave: #D6D1C6;
      --texto: #1F2024;
      --suave: #6B6870;
      --dourado: #A8832F;
      --dourado-hover: #8F6F26;
    }
    :root[data-theme="light"] [style*="background:#1f1f1f"],
    :root[data-theme="light"] [style*="background:#2a2a2a"] {
      background: var(--card) !important;
      color: var(--texto) !important;
      border-color: var(--borda-suave) !important;
    }
    #tema-btn { position:relative; flex:none; width:44px; height:44px; display:flex; align-items:center; justify-content:center;
      border-radius:12px; color:inherit; font-size:20px; line-height:1; cursor:pointer; background:none; border:0; }
  `;
  document.head.appendChild(s);
}

function rotulos(t) {
  const hdr = document.getElementById('tema-btn');
  if (hdr) {
    hdr.textContent = t === 'light' ? '🌙' : '☀️';
    hdr.setAttribute('aria-label', t === 'light' ? 'Mudar para o modo escuro' : 'Mudar para o modo claro');
    hdr.title = hdr.getAttribute('aria-label');
  }
  const conta = document.getElementById('tema-btn-conta');
  if (conta) conta.textContent = t === 'light' ? '🌙 Mudar para o modo escuro' : '☀️ Mudar para o modo claro';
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
  rotulos(document.documentElement.getAttribute('data-theme') || 'dark');
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-tema-alternar]')) {
    const atual = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    aplicar(atual === 'light' ? 'dark' : 'light', true);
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
