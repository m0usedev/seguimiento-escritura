import { conMillares, duracion, rellenar } from '../../formato';
import { conPalabra } from '../../objetivos/frases';
import { TEXTOS } from '../../textos';
import { Dato, DatoDeTramo, MedidaDeDia, Parte, Totales } from './tipos';

const textos = TEXTOS.panel;

/** Los datos que no son un campo propio, en el orden en el que se ofrecen y se enseñan. */
export const DATOS = Object.keys(textos.datos.nombres) as Exclude<Dato, 'campo'>[];

/** Las partes que se nombran de una lista. Las demás solo se cuentan. */
const A_LA_VISTA = 4;

/** Un dato ya escrito: una cifra o una lista de cosas con la suya. */
export interface Renglon {
  nombre: string;
  valor?: string;
  lista?: { nombre: string; valor: string }[];
  /** «y 3 más», si no salen todas. */
  resto?: string;
}

/** Escribe los datos elegidos. Los de algo que ya no está se saltan. */
export function resumir(totales: Totales, datos: readonly DatoDeTramo[]): Renglon[] {
  return datos.map((elegido) => escribir(totales, elegido)).filter((renglon) => renglon !== null);
}

function escribir(totales: Totales, { dato, campo }: DatoDeTramo): Renglon | null {
  const { total, medida, media, mejor, por_hora } = totales;
  if (dato === 'campo') {
    const suyo = totales.campos.find((uno) => uno.campo === campo);
    if (!suyo) return null;
    return { nombre: `${suyo.nombre} · ${suyo.proyecto}`, valor: conMillares(suyo.suma) };
  }
  const nombre = textos.datos.nombres[dato];
  const nada = textos.datos.nada;
  switch (dato) {
    case 'escritas':
      return { nombre, valor: conMillares(total.escritas) };
    case 'avance':
      return { nombre, valor: conMillares(total.avance) };
    case 'tiempo':
      return { nombre, valor: duracion(total.segundos) };
    case 'dias_escritos':
      return { nombre, valor: conMillares(totales.dias_escritos) };
    case 'media':
      return {
        nombre: nombreDeLaMedia(medida),
        valor: media === null ? nada : conUnidad(media, medida),
      };
    case 'mejor': {
      if (!mejor) return { nombre, valor: nada };
      const [, mes, dia] = mejor.dia.split('-').map(Number);
      return { nombre: `${nombre}: ${dia}/${mes}`, valor: conUnidad(mejor.valor, medida) };
    }
    case 'por_hora':
      return { nombre, valor: por_hora === null ? nada : conMillares(por_hora) };
    case 'sesiones':
      return { nombre, valor: conMillares(total.sesiones) };
    case 'metas':
      return { nombre, valor: conMillares(total.metas) };
    default:
      return enLista(nombre, totales[dato], medida);
  }
}

/** Se dice entre qué días se reparte: un día de revisar tiene tiempo, pero no palabras. */
function nombreDeLaMedia(medida: MedidaDeDia): string {
  return medida === 'tiempo' ? textos.datos.mediaTrabajada : textos.datos.mediaEscrita;
}

/** «307 palabras», «42:10» o «1,5 sesiones». */
function conUnidad(valor: number, medida: MedidaDeDia): string {
  if (medida === 'tiempo') return duracion(Math.round(valor * 60));
  if (medida === 'sesiones' || medida === 'metas') {
    return conPalabra(Math.round(valor * 10) / 10, textos[medida]);
  }
  return conPalabra(Math.round(valor), textos.palabras);
}

function enLista(nombre: string, partes: readonly Parte[], medida: MedidaDeDia): Renglon {
  if (!partes.length) return { nombre, valor: textos.datos.nada };
  const lista = partes.slice(0, A_LA_VISTA).map((parte) => ({
    nombre: parte.nombre,
    valor: medida === 'tiempo' ? duracion(parte.segundos) : conMillares(parte.escritas),
  }));
  const faltan = partes.length - lista.length;
  return {
    nombre,
    lista,
    resto: faltan ? rellenar(textos.datos.resto, { cuantos: faltan }) : undefined,
  };
}
