document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-sair-conta]')) return;
  if (!confirm('Sair da conta?')) return;
  const sair = document.getElementById('btn-sair');
  if (sair) sair.click();
});
