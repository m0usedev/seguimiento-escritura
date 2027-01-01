// Los datos que puede enseñar el widget debajo de la barra de un objetivo, y cómo se escriben.

import { conMillares, diaConNombre, diasEntre, fechaCorta } from '../formato';
import { TEXTOS } from '../textos';
import {
  Unidad,
  arriba,
  cantidad,
  conPalabra,
  decir,
  gastado,
  laPrevision,
  loQueQueda,
  paraHoy,
  progreso,
} from './frases';
import { DatoElegido, Formato, Objetivo, RepartoDelPlan } from './tipos';

const textos = TEXTOS.datosDelWidget.frases;
const { unidades, frases } = TEXTOS.objetivos;

/**
 * Los datos y sus formas, en el orden en el que se ofrecen. La primera es la que sale al
 * marcarlo. Son los mismos que en `crates/datos/src/datos_widget.rs`, que no guarda otros.
 */
export const FORMAS = {
  progreso: ['como_el_objetivo', 'ambos', 'cantidad', 'porcentaje'],
  hoy: ['frase', 'cantidad', 'porcentaje'],
  falta: ['cantidad', 'porcentaje'],
  fin: ['corta', 'larga'],
  tiempo: ['dias', 'semanas', 'escritura'],
  gastado: ['cantidad', 'porcentaje'],
  prevision: ['diferencia', 'fecha'],
  ventaja: ['cantidad', 'porcentaje'],
  necesario: ['por_dia', 'por_semana', 'por_mes', 'por_sesion', 'por_hora'],
  habitual: ['por_hora', 'por_dia'],
} as const;

export type Dato = keyof typeof FORMAS;

/** Escribe un dato de un objetivo. Vacío si ahora no hay nada que decir. */
export function escribirDato(
  elegido: DatoElegido,
  objetivo: Objetivo,
  unidad: Unidad,
  hoy: string,
): string | null {
  // Cada dato va en su línea: las frases que también se usan en la tarjeta pierden su punto.
  return buscarTexto(elegido, objetivo, unidad, hoy)?.replace(/\.$/, '') ?? null;
}

function buscarTexto(
  { dato, formato }: DatoElegido,
  objetivo: Objetivo,
  unidad: Unidad,
  hoy: string,
): string | null {
  const { situacion } = objetivo;
  const enMarcha = !['cumplido', 'agotado', 'por_empezar'].includes(situacion.estado);
  switch (dato as Dato) {
    case 'progreso': {
      const forma = formato === 'como_el_objetivo' ? objetivo.formato : (formato as Formato);
      return progreso(situacion, forma, unidad);
    }
    case 'hoy':
      return deHoy(objetivo, formato, unidad);
    case 'falta':
      return loQueFalta(objetivo, formato, unidad);
    case 'fin':
      return elFin(objetivo, formato, hoy);
    case 'tiempo':
      return elTiempo(objetivo, formato, hoy);
    case 'gastado':
      return delPlazo(objetivo, formato);
    case 'prevision':
      if (!enMarcha || !situacion.prevision) return null;
      return formato === 'fecha'
        ? decir(frases.previsto, { dia: fechaCorta(situacion.prevision) })
        : laPrevision(situacion);
    case 'ventaja':
      return enMarcha ? laVentaja(objetivo, formato, unidad) : null;
    case 'necesario':
      return enMarcha ? loNecesario(objetivo, formato as keyof RepartoDelPlan, unidad) : null;
    case 'habitual':
      return loHabitual(objetivo, formato, unidad);
  }
}

/** Lo que toca hoy. Las cifras solo valen si hay una cuota: si no, se dice con la frase. */
function deHoy(objetivo: Objetivo, formato: string, unidad: Unidad): string | null {
  const { cuota, hoy_toca, estado } = objetivo.situacion;
  const conCuota =
    cuota &&
    cuota.cantidad > 0 &&
    hoy_toca &&
    !['cumplido', 'agotado', 'por_empezar'].includes(estado);
  if (formato === 'frase' || !conCuota) return paraHoy(objetivo.situacion, objetivo, unidad);
  const situacion = { hecho: cuota.hecho, meta: arriba(cuota.cantidad) };
  return decir(textos.hoy, { cuanto: progreso(situacion, formato as Formato, unidad) });
}

function loQueFalta({ situacion }: Objetivo, formato: string, unidad: Unidad): string | null {
  const falta = arriba(situacion.meta - situacion.hecho);
  if (falta <= 0) return null;
  if (formato === 'cantidad') return decir(textos.falta, { cuanto: cantidad(falta, unidad) });
  // Con lo que se lleva, que se redondea hacia abajo, tiene que sumar 100.
  const parte = arriba(((situacion.meta - situacion.hecho) / situacion.meta) * 100);
  return decir(textos.faltaParte, { parte: enPorcentaje(parte) });
}

/** El último día: el de la fecha límite, el que sale de un ritmo fijo o el de su periodo. */
function ultimoDia({ situacion: { plazos, periodo } }: Objetivo): string | null {
  return plazos.find(({ acaba }) => acaba)?.acaba ?? periodo?.[1] ?? null;
}

function elFin(objetivo: Objetivo, formato: string, hoy: string): string | null {
  const fin = ultimoDia(objetivo);
  if (!fin) return null;
  const dia = formato === 'larga' ? conAno(fin) : fechaCorta(fin);
  return decir(fin < hoy ? textos.acabo : textos.acaba, { dia });
}

/** «miércoles, 30 de junio de 2027». */
function conAno(dia: string): string {
  const texto = diaConNombre(dia);
  return `${texto[0].toLowerCase()}${texto.slice(1)} ${TEXTOS.objetivos.de} ${dia.slice(0, 4)}`;
}

/** Lo que queda hasta el último día, en días, en semanas o solo con los días de escritura. */
function elTiempo(objetivo: Objetivo, formato: string, hoy: string): string | null {
  const fin = ultimoDia(objetivo);
  if (!fin || fin < hoy) return null;
  if (formato === 'escritura') {
    const plazo = objetivo.situacion.plazos.find(({ acaba }) => acaba);
    return plazo ? decir(textos.queda, { cuanto: gastado(plazo.plazo, plazo.queda) }) : null;
  }
  const dias = diasEntre(hoy, fin);
  if (!dias) return textos.acabaHoy;
  const semanas = Math.floor(dias / 7);
  if (formato === 'dias' || !semanas) {
    return decir(textos.queda, { cuanto: conPalabra(dias, unidades.dias) });
  }
  const resto = dias % 7;
  const enteras = conPalabra(semanas, textos.semanas);
  const cuanto = resto ? `${enteras} ${textos.y} ${conPalabra(resto, unidades.dias)}` : enteras;
  return decir(textos.queda, { cuanto });
}

/** Lo que queda de los máximos de horas, sesiones o días escritos. Puede haber varios. */
function delPlazo({ situacion }: Objetivo, formato: string): string | null {
  const maximos = situacion.plazos.filter(({ plazo }) =>
    ['horas', 'sesiones', 'dias_escritura'].includes(plazo.tipo),
  );
  if (!maximos.length) return null;
  const partes = maximos.map((plazo) => {
    if (formato === 'cantidad') return loQueQueda(plazo);
    const parte = Math.floor(((plazo.total - plazo.queda) / plazo.total) * 100 + 1e-9);
    const maximo = gastado(plazo.plazo, plazo.total);
    return decir(textos.gastado, { parte: enPorcentaje(parte), maximo });
  });
  return partes.join(' · ');
}

/** Lo que se lleva de ventaja o de retraso con el plazo que manda. */
function laVentaja({ situacion }: Objetivo, formato: string, unidad: Unidad): string | null {
  const manda = situacion.plazos.at(0);
  if (!manda) return null;
  const { diferencia } = manda;
  const entero = diferencia < 0 ? arriba(-diferencia) : Math.floor(diferencia);
  if (!entero) return textos.justo;
  const cuanto =
    formato === 'cantidad'
      ? cantidad(entero, unidad)
      : `${conMillares(Math.round((Math.abs(diferencia) / situacion.meta) * 1000) / 10)}\u00a0%`;
  return decir(diferencia < 0 ? frases.retraso : frases.ventaja, { diferencia: cuanto });
}

/** Lo que hay que hacer para llegar. Lo dice el primer plazo que se puede contar así. */
function loNecesario(
  { situacion: { plazos } }: Objetivo,
  forma: keyof RepartoDelPlan,
  unidad: Unidad,
): string | null {
  const numero = plazos.map(({ reparto }) => reparto[forma]).find((uno) => uno !== null);
  if (numero === undefined) return null;
  return decir(textos.necesario, { cuanto: cada(arriba(numero), forma, unidad) });
}

function loHabitual({ situacion }: Objetivo, forma: string, unidad: Unidad): string | null {
  const { por_hora, por_dia } = situacion.habitual;
  const numero = forma === 'por_hora' ? por_hora : por_dia;
  // Lo que se hace de tiempo en una hora siempre es una hora.
  if (numero === null || (forma === 'por_hora' && unidad.medida === 'tiempo')) return null;
  return decir(textos.habitual, { cuanto: cada(Math.floor(numero), forma, unidad) });
}

/** «428 palabras al día». */
function cada(numero: number, forma: string, unidad: Unidad): string {
  return `${cantidad(numero, unidad)} ${textos.cada[forma as keyof typeof textos.cada]}`;
}

function enPorcentaje(numero: number): string {
  return `${conMillares(numero)}\u00a0%`;
}
