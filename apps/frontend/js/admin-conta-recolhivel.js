// Transforma um cartão da aba Conta já montado em um bloco recolhível (details/summary).
// Mantém o id, a classe e a posição do cartão; só troca o título por um <summary>.
export function tornarRecolhivel(cartao) {
  if (!cartao || cartao.querySelector(':scope > details.conta-acordeao')) return;
  const rotulo = cartao.querySelector(':scope > .bloco-label');
  if (!rotulo) return;

  const titulo = rotulo.textContent.trim();
  const alvo = rotulo.tagName === 'LABEL' && rotulo.htmlFor ? rotulo.htmlFor : '';

  const detalhes = document.createElement('details');
  detalhes.className = 'conta-acordeao';
  const resumo = document.createElement('summary');
  resumo.className = 'secao-titulo';
  resumo.textContent = titulo;
  const corpo = document.createElement('div');
  corpo.className = 'conta-corpo';

  rotulo.remove();
  while (cartao.firstChild) corpo.appendChild(cartao.firstChild);
  detalhes.append(resumo, corpo);
  cartao.appendChild(detalhes);

  if (alvo) {
    const campo = corpo.querySelector('#' + CSS.escape(alvo));
    if (campo) campo.setAttribute('aria-label', titulo);
  }
}
