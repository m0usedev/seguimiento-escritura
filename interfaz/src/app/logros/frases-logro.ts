import { Unidad, arriba, cantidad } from '../objetivos/frases';
import { TEXTOS } from '../textos';
import { Logro } from './tipos';

const textos = TEXTOS.logros;

/** Cuánto es un logro: «500 palabras», «45 min» o «3 capítulos». */
export function cuanto({ tipo, valor, objetivo }: Logro): string {
  let unidad: Unidad = { medida: tipo === 'meta_tiempo' ? 'tiempo' : 'avance' };
  if (objetivo) unidad = { medida: objetivo.medida, campo: objetivo.nombre_campo ?? undefined };
  return cantidad(arriba(valor), unidad);
}

/** Qué se ha logrado, en dos líneas. Sin cifras, para no decir lo que se ha pedido no ver. */
export function contar(logro: Logro, sinCifras = false): { titulo: string; detalle: string } {
  const { tipo, objetivo, proyecto } = logro;
  const nombre = objetivo?.nombre ?? proyecto;
  if (tipo === 'hito') {
    return { titulo: sinCifras ? textos.titulos.hito : cuanto(logro), detalle: nombre };
  }
  return {
    titulo: textos.titulos[tipo],
    detalle: sinCifras ? nombre : `${cuanto(logro)} · ${nombre}`,
  };
}
