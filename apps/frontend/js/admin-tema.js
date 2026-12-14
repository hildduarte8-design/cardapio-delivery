const CHAVE = 'cardapio-admin-theme';

function lerTema() {
  try { return localStorage.getItem(CHAVE) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; }
}

function rotulo(t) {
  const b = document.getElementById('tema-btn');
  if (!b) return;
  b.textContent = t === 'dark' ? '☀️' : '🌙';
  b.setAttribute('aria-label', t === 'dark' ? 'Mudar para o modo claro' : 'Mudar para o modo escuro');
  b.title = b.getAttribute('aria-label');
}

function aplicar(t, salvar) {
  if (t === 'dark') document.documentElement.setAttribute('data-admin-theme', 'dark');
  else document.documentElement.removeAttribute('data-admin-theme');
  if (salvar) { try { localStorage.setItem(CHAVE, t); } catch (e) {} }
  rotulo(t);
}

function montar() {
  const cab = document.querySelector('.admin-header');
  if (!cab || document.getElementById('tema-btn')) return;
  const b = document.createElement('button');
  b.id = 'tema-btn';
  b.type = 'button';
  const sino = document.getElementById('sino-btn');
  if (sino && sino.parentNode === cab) cab.insertBefore(b, sino); else cab.appendChild(b);
  rotulo(lerTema());
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('#tema-btn')) return;
  aplicar(lerTema() === 'dark' ? 'light' : 'dark', true);
});

aplicar(lerTema(), false);
montar();
setInterval(montar, 1000);
