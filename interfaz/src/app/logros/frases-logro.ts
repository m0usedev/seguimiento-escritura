import { rellenar } from '../formato';
import { Unidad, arriba, cantidad, conPalabra } from '../objetivos/frases';
import { TEXTOS } from '../textos';
import { DeSerie, Logro, TipoLogro, esDeSerie } from './tipos';

const textos = TEXTOS.logros;

/** En qué se cuentan los de serie que no van en palabras. */
const UNIDADES: Partial<Record<DeSerie, (valor: number) => string>> = {
  racha_objetivos: (dias) => conPalabra(dias, textos.dias),
  racha_escritura: (dias) => conPalabra(dias, textos.dias),
  semana_redonda: (semanas) => conPalabra(semanas, textos.semanas),
  concentracion: (minutos) => cantidad(minutos, { medida: 'tiempo' }),
  record_duracion: (minutos) => cantidad(minutos, { medida: 'tiempo' }),
  de_vuelta: (dias) => conPalabra(dias, textos.dias),
};

/** Los que son del día o de la semana, y no de un proyecto. */
const SIN_PROYECTO: readonly TipoLogro[] = [
  'racha_objetivos',
  'racha_escritura',
  'semana_redonda',
  'record_dia',
  'dia_grande',
  'semana_en_alza',
  'de_vuelta',
];

/** De qué es: el objetivo, el proyecto o nada. */
export function deQuien({ tipo, objetivo, proyecto }: Logro): string | null {
  return objetivo?.nombre ?? (SIN_PROYECTO.includes(tipo) ? null : proyecto);
}

/** Cuánto es un logro: «500 palabras», «45 min», «3 capítulos» o «10 días seguidos». */
export function cuanto({ tipo, valor, objetivo }: Logro): string {
  if (esDeSerie(tipo)) {
    const contado = UNIDADES[tipo]?.(valor) ?? cantidad(valor, { medida: 'avance' });
    return rellenar(textos.deSerie[tipo], { cuanto: contado });
  }
  let unidad: Unidad = { medida: tipo === 'meta_tiempo' ? 'tiempo' : 'avance' };
  if (objetivo) unidad = { medida: objetivo.medida, campo: objetivo.nombre_campo ?? undefined };
  return cantidad(arriba(valor), unidad);
}

/** Qué se ha logrado, en dos líneas. Sin cifras, para no decir lo que se ha pedido no ver. */
export function contar(logro: Logro, sinCifras = false): { titulo: string; detalle: string } {
  const { tipo } = logro;
  const nombre = deQuien(logro) ?? '';
  if (tipo === 'hito') {
    return { titulo: sinCifras ? textos.titulos.hito : cuanto(logro), detalle: nombre };
  }
  const detalle = sinCifras ? [nombre] : [cuanto(logro), nombre];
  const texto = detalle.filter(Boolean).join(' · ');
  return { titulo: textos.titulos[tipo], detalle: texto.charAt(0).toUpperCase() + texto.slice(1) };
}
