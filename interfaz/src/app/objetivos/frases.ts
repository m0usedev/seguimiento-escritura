import { conMillares, diasEntre, fechaCorta, rellenar } from '../formato';
import { TEXTOS } from '../textos';
import { EstadoPlazo, Objetivo, FichaObjetivo, Medida, Plazo, Situacion } from './tipos';

const { frases, plan, unidades, horas: H, minutos: MIN, de } = TEXTOS.objetivos;

/** En qué se mide algo: si es un campo propio, con su nombre. */
export interface Unidad {
  medida: Medida;
  campo?: string;
}

/** En qué se mide un objetivo. */
export function unidadDe({ medida, nombre_campo }: Objetivo): Unidad {
  return { medida, campo: nombre_campo ?? undefined };
}

/** Rellena una frase y la pone en singular si solo queda uno: «Queda 1 sesión». */
export function decir(texto: string, datos: Record<string, string>): string {
  return rellenar(texto, datos).replace(/\b(queda|falta|toca)n (?=1 )/gi, '$1 ');
}

/**
 * Redondea lo que hay que hacer hacia arriba, para llegar. Los decimales de un ordenador no
 * son exactos: sin el margen, un 3 que vale 3,0000000001 pasaría a 4.
 */
export function arriba(numero: number): number {
  return Math.ceil(numero - 1e-9);
}

/** Escribe unos minutos: «45 min», «2 h» o «1 h 30 min». */
export function conHoras(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (!horas) return `${resto} ${MIN}`;
  return `${conMillares(horas)} ${H}${resto ? ` ${resto} ${MIN}` : ''}`;
}

/** Un número con su palabra en singular o en plural. */
export function conPalabra(numero: number, [una, varias]: readonly [string, string]): string {
  return `${conMillares(numero)} ${Math.abs(numero) === 1 ? una : varias}`;
}

/** Escribe un número entero en la unidad de una medida: «428 palabras» o «1 h 30 min». */
export function cantidad(numero: number, { medida, campo }: Unidad): string {
  if (medida === 'tiempo') return conHoras(numero);
  if (medida === 'campo') return `${conMillares(numero)} ${(campo ?? '').toLowerCase()}`.trim();
  if (medida === 'sesiones' || medida === 'dias') return conPalabra(numero, unidades[medida]);
  return conPalabra(numero, unidades.palabras);
}

/** El número sin su unidad, para cuando ya la lleva otro. El tiempo la necesita siempre. */
export function conNumero(numero: number, { medida }: Unidad): string {
  return medida === 'tiempo' ? conHoras(numero) : conMillares(numero);
}

/** Solo el número, para lo que tiene poco sitio. El tiempo, como 1:30. */
export function cifraCorta(numero: number, medida: Medida): string {
  const entero = Math.floor(numero);
  if (medida !== 'tiempo') return conMillares(entero);
  return `${Math.floor(entero / 60)}:${String(entero % 60).padStart(2, '0')}`;
}

/** Lo que se lleva, de la forma elegida: «42.300 de 100.000 palabras · 42 %». */
export function progreso(
  { hecho, meta }: Pick<Situacion, 'hecho' | 'meta'>,
  formato: FichaObjetivo['formato'],
  unidad: Unidad,
): string {
  // Hacia abajo: el 100 % solo sale cuando se ha llegado.
  const porcentaje = `${conMillares(Math.floor((hecho / meta) * 100 + 1e-9))}\u00a0%`;
  const llevado = Math.floor(hecho);
  const cantidades = `${conNumero(llevado, unidad)} ${de} ${cantidad(meta, unidad)}`;
  if (formato === 'porcentaje') return porcentaje;
  return formato === 'cantidad' ? cantidades : `${cantidades} · ${porcentaje}`;
}

/** Cómo va un objetivo, en frases: qué pasa, qué toca hoy y cuándo se acabaría. */
export function explicar(
  situacion: Situacion,
  ficha: Pick<FichaObjetivo, 'periodo' | 'desde'>,
  unidad: Unidad,
): string[] {
  const { estado } = situacion;
  const lineas = [delEstado(situacion, ficha.desde, unidad)];
  if (!['cumplido', 'agotado', 'por_empezar'].includes(estado)) {
    lineas.push(deHoy(situacion, ficha.periodo === 'diario', unidad));
    if (ficha.periodo === 'unico') lineas.push(laPrevision(situacion));
  }
  return lineas.filter((linea) => linea !== null);
}

function delEstado(
  { estado, hecho, meta, habitual, plazos: [manda] }: Situacion,
  desde: string,
  unidad: Unidad,
): string | null {
  const en = (numero: number) => cantidad(numero, unidad);
  const exceso = Math.floor(hecho - meta);
  switch (estado) {
    case 'cumplido':
      return exceso > 0 ? decir(frases.exceso, { exceso: en(exceso) }) : frases.meta;
    case 'por_empezar':
      return decir(frases.empieza, { dia: fechaCorta(desde) });
    case 'agotado':
      return decir(frases.agotado, { falta: en(arriba(meta - hecho)) });
    case 'por_delante':
      return decir(frases.ventaja, { diferencia: en(Math.floor(manda.diferencia)) });
    case 'con_retraso':
      return conRetraso(manda, en);
    case 'en_riesgo':
      return enRiesgo(manda, habitual, unidad);
    default:
      return null;
  }
}

function conRetraso({ diferencia, reparto }: EstadoPlazo, en: (numero: number) => string): string {
  const retraso = decir(frases.retraso, { diferencia: en(arriba(-diferencia)) });
  if (reparto.por_dia !== null) {
    return `${retraso} ${decir(frases.recuperar, { cada: en(arriba(reparto.por_dia)) })}`;
  }
  if (reparto.por_sesion !== null) {
    const cada = en(arriba(reparto.por_sesion));
    return `${retraso} ${decir(frases.recuperarPorSesion, { cada })}`;
  }
  return retraso;
}

function enRiesgo(
  { plazo, reparto }: EstadoPlazo,
  habitual: Situacion['habitual'],
  unidad: Unidad,
): string {
  const en = (numero: number) => cantidad(numero, unidad);
  // Lo que se suele hacer, contado igual que el plazo.
  const alDia = plazo.tipo === 'dias_escritura' ? habitual.por_dia_escrito : habitual.por_dia;
  if (reparto.por_dia !== null) {
    return decir(frases.riesgoAlDia, {
      cada: en(arriba(reparto.por_dia)),
      habitual: conNumero(Math.floor(alDia ?? 0), unidad),
    });
  }
  if (reparto.por_sesion !== null) {
    return decir(frases.riesgoPorSesion, { cada: en(arriba(reparto.por_sesion)) });
  }
  return frases.sinDias;
}

/** Lo que toca hoy o, si el plazo no va por días, en cada sesión. */
function deHoy(
  { cuota, hoy_toca, plazos: [manda] }: Situacion,
  esDiario: boolean,
  unidad: Unidad,
): string | null {
  const en = (numero: number) => cantidad(numero, unidad);
  if (!cuota) {
    const cada = manda?.reparto.por_sesion;
    return cada ? decir(frases.cadaSesion, { cada: en(arriba(cada)) }) : null;
  }
  if (!hoy_toca) return frases.hoyNoToca;
  const total = arriba(cuota.cantidad);
  const hecho = Math.floor(cuota.hecho);
  if (hecho >= total) {
    return decir(frases.cuotaHecha, { hecho: conNumero(hecho, unidad), cuota: en(total) });
  }
  // En uno diario, la cuota es la meta y ya se ve en la barra.
  const texto = esDiario ? frases.quedanHoy : frases.quedanHoyDe;
  const quedan = total - hecho;
  return decir(texto, {
    quedan: esDiario ? en(quedan) : conNumero(quedan, unidad),
    cuota: en(total),
  });
}

/** Lo que toca hoy en una sola frase, para el widget. Vacía si no hay nada que decir. */
export function paraHoy(
  situacion: Situacion,
  { desde }: Pick<FichaObjetivo, 'desde'>,
  unidad: Unidad,
): string | null {
  // Ya no toca nada, o todavía no: se dice por qué.
  if (['cumplido', 'agotado', 'por_empezar'].includes(situacion.estado)) {
    return delEstado(situacion, desde, unidad);
  }
  return deHoy(situacion, true, unidad);
}

/** Lo que falta hoy de un objetivo, para el resumen de una sesión. Vacía si hoy no toca. */
export function enElResumen(
  { nombre, situacion: { cuota, hoy_toca } }: Pick<Objetivo, 'nombre' | 'situacion'>,
  unidad: Unidad,
): string | null {
  if (!cuota || !hoy_toca || cuota.cantidad <= 0) return null;
  const falta = arriba(cuota.cantidad) - Math.floor(cuota.hecho);
  if (falta <= 0) return rellenar(frases.resumenHecha, { nombre });
  // El nombre va aparte: `decir` podría cambiar algo dentro de él.
  return `${nombre}: ${decir(frases.resumenQuedan, { quedan: cantidad(falta, unidad) })}`;
}

/** Cuándo se acabaría al ritmo habitual y, si hay fecha límite, si se llega. */
export function laPrevision({ prevision, plazos }: Situacion): string | null {
  if (!prevision) return null;
  const dia = fechaCorta(prevision);
  const limite = plazos.find(({ plazo }) => plazo.tipo === 'fecha')?.acaba;
  const tarde = limite ? diasEntre(limite, prevision) : 0;
  if (!tarde) return decir(frases.previsto, { dia });
  const dias = conPalabra(Math.abs(tarde), unidades.dias);
  return decir(tarde > 0 ? frases.previstoTarde : frases.previstoPronto, { dia, dias });
}

/** Lo que toca un día del calendario: «Tocan 428 palabras». */
export function queToca(previsto: number, unidad: Unidad): string {
  return decir(TEXTOS.objetivos.libres.tocan, { cuanto: cantidad(arriba(previsto), unidad) });
}

/** «Tocaban 600 palabras», en un día que ya ha pasado. */
export function queTocaba(cuanto: number, unidad: Unidad): string {
  return decir(TEXTOS.objetivos.libres.tocaban, { cuanto: cantidad(arriba(cuanto), unidad) });
}

/** Si no se puede decir qué toca cada día: es de una vez y ningún plazo va por días. */
export function sinReparto({ periodo, plazos, situacion }: Objetivo): boolean {
  const porDias = plazos.some(({ tipo }) => tipo !== 'horas' && tipo !== 'sesiones');
  return periodo === 'unico' && !porDias && situacion.estado !== 'cumplido';
}

// --- El plan de cada plazo ---

/** Cómo se llama un plazo: «Antes del 30/06/2027». */
export function nombreDePlazo({ tipo, valor }: Plazo, unidad: Unidad): string {
  switch (tipo) {
    case 'fecha':
      return decir(plan.antesDel, { dia: fechaCorta(valor) });
    case 'horas':
      return decir(plan.en, { cuanto: enHoras(valor) });
    case 'sesiones':
      return decir(plan.en, { cuanto: conPalabra(valor, unidades.sesiones) });
    case 'dias_escritura':
      return decir(plan.en, { cuanto: conPalabra(valor, unidades.diasEscritura) });
    case 'ritmo_diario':
      return decir(plan.alDia, { cuanto: cantidad(valor, unidad) });
    case 'ritmo_semanal':
      return decir(plan.aLaSemana, { cuanto: cantidad(valor, unidad) });
  }
}

/** Lo que queda de un plazo: «Quedan 64 h de 100 h». */
export function loQueQueda({ plazo, queda, total, acaba }: EstadoPlazo): string {
  const enSuUnidad = (numero: number) => gastado(plazo, numero);
  if (plazo.tipo === 'fecha') return decir(plan.queda, { queda: enSuUnidad(queda) });
  if (plazo.tipo.startsWith('ritmo')) {
    if (!acaba) return decir(plan.queda, { queda: enSuUnidad(queda) });
    return decir(plan.acaba, { dia: fechaCorta(acaba), dias: enSuUnidad(queda) });
  }
  return decir(plan.quedaDe, { queda: enSuUnidad(queda), total: enSuUnidad(total) });
}

/** Una cantidad en la unidad de un plazo, que puede no ser la de la meta. */
export function gastado({ tipo }: Plazo, numero: number): string {
  if (tipo === 'horas') return enHoras(numero);
  const palabra = tipo === 'sesiones' ? unidades.sesiones : unidades.diasEscritura;
  return conPalabra(arriba(numero), palabra);
}

function enHoras(horas: number): string {
  return conHoras(Math.round(horas * 60));
}
