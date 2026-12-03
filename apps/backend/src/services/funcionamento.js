const FUSO_HORARIO = 'America/Sao_Paulo';
const DIAS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function obterMinutos(hora) {
  if (typeof hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) {
    return null;
  }

  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

function obterDiaEHora(data) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: FUSO_HORARIO,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(data);

  const valores = Object.fromEntries(partes.map(p => [p.type, p.value]));
  return {
    dia: DIAS[valores.weekday],
    minutos: Number(valores.hour) * 60 + Number(valores.minute)
  };
}

function obterFaixa(horarios, dia) {
  const faixa = horarios[dia];

  if (faixa === undefined || faixa === null) {
    return { configurado: false };
  }

  if (typeof faixa !== 'object' || faixa.aberto !== true) {
    return { configurado: true, valido: false };
  }

  const inicio = obterMinutos(faixa.abre);
  const fim = obterMinutos(faixa.fecha);

  if (inicio === null || fim === null || inicio === fim) {
    return { configurado: true, valido: false };
  }

  return { configurado: true, valido: true, inicio, fim };
}

export function verificarLojaAberta(horarios, agora = new Date()) {
  if (
    !horarios ||
    typeof horarios !== 'object' ||
    Array.isArray(horarios) ||
    Object.keys(horarios).length === 0
  ) {
    return true;
  }

  const { dia, minutos } = obterDiaEHora(agora);
  const diaAnterior = (dia + 6) % 7;

  const ontem = obterFaixa(horarios, diaAnterior);
  if (
    ontem.configurado &&
    ontem.valido &&
    ontem.fim < ontem.inicio &&
    minutos < ontem.fim
  ) {
    return true;
  }

  const hoje = obterFaixa(horarios, dia);

  if (!hoje.configurado) return true;
  if (!hoje.valido) return false;

  if (hoje.fim > hoje.inicio) {
    return minutos >= hoje.inicio && minutos < hoje.fim;
  }

  return minutos >= hoje.inicio;
}
