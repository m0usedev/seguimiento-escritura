import { TEXTOS } from '../textos';
import { Contenido, Grupo, Pagina, Panel, Pizarra } from './tipos';

/** Lo ancho que puede ser el widget. */
export const ANCHOS = [280, 440, 600, 840];

/** Lo mínimo que mide un panel de ancho, el hueco entre dos y los márgenes del widget. */
const MINIMO = 180;
const HUECO = 12;
const MARGENES = 32;

let ultimo = 0;

/** Un número que no tiene nadie más. */
export function numero(): number {
  return ++ultimo;
}

/**
 * Pone número a todo lo que llega del núcleo. Lo que ya estaba en el mismo sitio conserva el
 * suyo: así, al volver a leer la misma pizarra, la página no se pinta otra vez.
 */
export function numerar(nueva: Pizarra, antes: Pizarra | null): Pizarra {
  const paginas = nueva.paginas.map((pagina, p) => {
    const suya = antes?.paginas[p];
    const columnas = pagina.columnas.map((columna, c) =>
      columna.map((grupo, g) => {
        const suyo = suya?.columnas[c]?.[g];
        const paneles = grupo.paneles.map((panel, i) => ({
          ...panel,
          id: suyo?.paneles[i]?.id ?? numero(),
        }));
        return { ...grupo, id: suyo?.id ?? numero(), paneles };
      }),
    );
    return { ...pagina, id: suya?.id ?? numero(), columnas };
  });
  return { ...nueva, paginas };
}

// --- Buscar ---

export function gruposDe(pagina: Pagina): Grupo[] {
  return pagina.columnas.flat();
}

export function panelesDe(pagina: Pagina): Panel[] {
  return gruposDe(pagina).flatMap(({ paneles }) => paneles);
}

/** Los que se pueden enseñar. */
export function visiblesDe({ paneles }: Grupo): Panel[] {
  return paneles.filter(({ oculto }) => !oculto);
}

/** Las columnas como se ven: sin lo oculto ni lo que se queda vacío por ello. */
export function columnasALaVista(pagina: Pagina): Grupo[][] {
  return pagina.columnas
    .map((columna) => columna.filter((grupo) => visiblesDe(grupo).length))
    .filter((columna) => columna.length);
}

/** La pestaña en la que está el panel de la sesión, si está en alguna. */
export function paginaDeLaSesion({ paginas }: Pizarra): Pagina | undefined {
  return paginas.find((pagina) => panelesDe(pagina).some(({ tipo }) => tipo === 'sesion'));
}

/** Distingue lo que enseña cada panel. Una gráfica es la misma aunque cambien sus fechas. */
export function claveDe(contenido: Contenido): string {
  switch (contenido.tipo) {
    case 'objetivo':
      return `objetivo ${contenido.objetivo}`;
    case 'grafica':
      return `grafica ${contenido.grafica}`;
    case 'calendario_panel':
      return `calendario_panel ${contenido.calendario}`;
    default:
      return contenido.tipo;
  }
}

// --- El ancho ---

/** Cuántos paneles caben de lado en una columna: los del grupo en fila que más tenga. */
export function pesoDe(columna: Grupo[]): number {
  return Math.max(1, ...columna.map((uno) => (uno.en_fila ? visiblesDe(uno).length : 1)));
}

/** Lo mismo, en la pestaña más ancha. */
export function pesoTotal({ paginas }: Pizarra): number {
  const pesos = paginas.map((pagina) =>
    columnasALaVista(pagina).reduce((suma, columna) => suma + pesoDe(columna), 0),
  );
  return Math.max(0, ...pesos);
}

/** El primer ancho en el que caben tantos paneles de lado. */
export function anchoPara(peso: number): number {
  const hace_falta = peso * MINIMO + (peso - 1) * HUECO + MARGENES;
  return ANCHOS.find((ancho) => ancho >= hace_falta) ?? ANCHOS[ANCHOS.length - 1];
}

/** El ancho más parecido a uno cualquiera. */
export function anchoCercano(pedido: number): number {
  return ANCHOS.reduce((mejor, ancho) =>
    Math.abs(ancho - pedido) < Math.abs(mejor - pedido) ? ancho : mejor,
  );
}

// --- Los nombres ---

const DE_OBJETIVOS = ['objetivo', 'calendario'];

/** El nombre de un grupo: el suyo o, si no tiene, uno según lo que lleve. */
export function nombreDeGrupo(grupo: Grupo): string {
  const textos = TEXTOS.pizarra.grupos;
  if (grupo.nombre) return grupo.nombre;
  const tipos = visiblesDe(grupo).map(({ tipo }) => tipo);
  if (tipos.every((tipo) => DE_OBJETIVOS.includes(tipo))) return textos.objetivos;
  const conOtros = tipos.some((tipo) => tipo === 'sesion' || DE_OBJETIVOS.includes(tipo));
  return conOtros ? textos.mezcla : textos.estadisticas;
}
