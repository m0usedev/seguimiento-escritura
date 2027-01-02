import {
  anchoPara,
  columnasALaVista,
  gruposDe,
  numero,
  panelesDe,
  pesoTotal,
  visiblesDe,
} from './pizarra';
import { Contenido, Grupo, Pagina, Panel, Pizarra } from './tipos';

/** Por dónde se pone algo junto a un grupo. */
export type Lado = 'izquierda' | 'derecha' | 'arriba' | 'abajo';

/** Lo que se lleva: un grupo entero, un panel, o algo que aún no está puesto. */
export type Carga = { grupo: number } | { panel: number } | { nuevo: Contenido };

/** A dónde. Cada número es el `id` de la interfaz. */
export type Destino =
  /** Dentro de un grupo, delante de uno de sus paneles o el último. */
  | { junto: number; antesDe?: number; enFila?: boolean }
  /** Al lado de un grupo, sin juntarse. */
  | { lado: Lado; de: number }
  /** Al final de una pestaña. */
  | { dentro: number }
  /** En una pestaña nueva, con este nombre. */
  | { paginaNueva: string };

/**
 * Cambia una copia de la pizarra, quita lo que se haya quedado vacío y ajusta el ancho: crece si
 * hace falta más sitio de lado que antes, y encoge si hace falta menos.
 */
export function cambiar(pizarra: Pizarra, cambio: (nueva: Pizarra) => void): Pizarra {
  const nueva = structuredClone(pizarra);
  cambio(nueva);
  nueva.paginas.forEach(limpiar);
  const antes = pesoTotal(pizarra);
  const ahora = pesoTotal(nueva);
  if (ahora > antes) nueva.ancho = Math.max(nueva.ancho, anchoPara(ahora));
  if (ahora < antes) nueva.ancho = Math.min(nueva.ancho, anchoPara(ahora));
  return nueva;
}

/** Quita los grupos y las columnas vacíos. Un panel solo no es un grupo: pierde su nombre. */
function limpiar(pagina: Pagina): void {
  pagina.columnas = pagina.columnas
    .map((columna) => columna.filter(({ paneles }) => paneles.length))
    .filter((columna) => columna.length);
  for (const grupo of gruposDe(pagina)) {
    if (grupo.paneles.length > 1) continue;
    grupo.nombre = null;
    grupo.en_fila = false;
  }
}

/**
 * Lleva algo a su sitio. Si no hay nada que mover, devuelve la misma pizarra.
 *
 * Una pestaña que se queda vacía porque se llevan lo suyo desaparece.
 */
export function mover(pizarra: Pizarra, carga: Carga, destino: Destino): Pizarra {
  if (!tieneSentido(pizarra, carga, destino)) return pizarra;
  return cambiar(pizarra, (nueva) => {
    const origen = paginaDe(nueva, carga);
    const grupo = sacar(nueva, carga);
    poner(nueva, grupo, destino);
    if (origen && !panelesDe(origen).length) {
      nueva.paginas = nueva.paginas.filter((pagina) => pagina !== origen);
    }
  });
}

/** Un grupo no se puede poner junto a sí mismo, y el destino tiene que existir todavía. */
function tieneSentido(pizarra: Pizarra, carga: Carga, destino: Destino): boolean {
  const suyo = grupoDe(pizarra, carga);
  if (!suyo && !('nuevo' in carga)) return false;
  if ('paginaNueva' in destino) return true;
  if ('dentro' in destino) return pizarra.paginas.some(({ id }) => id === destino.dentro);
  const junto = 'junto' in destino ? destino.junto : destino.de;
  if (!grupos(pizarra).some(({ id }) => id === junto)) return false;
  return suyo?.id !== junto || ('panel' in carga && suyo.paneles.length > 1);
}

/** `tieneSentido` ya ha comprobado que está. Si no, es un fallo del programa. */
function exigir<T>(encontrado: T | undefined): T {
  if (encontrado === undefined) throw new Error('No se encuentra en la pizarra.');
  return encontrado;
}

function grupos({ paginas }: Pizarra): Grupo[] {
  return paginas.flatMap(gruposDe);
}

/** El grupo que se lleva o en el que está el panel que se lleva. */
export function grupoDe(pizarra: Pizarra, carga: Carga): Grupo | undefined {
  if ('nuevo' in carga) return undefined;
  if ('grupo' in carga) return grupos(pizarra).find(({ id }) => id === carga.grupo);
  return grupos(pizarra).find(({ paneles }) => paneles.some(({ id }) => id === carga.panel));
}

function paginaDe(pizarra: Pizarra, carga: Carga): Pagina | undefined {
  const grupo = grupoDe(pizarra, carga);
  return pizarra.paginas.find((pagina) => gruposDe(pagina).some((uno) => uno === grupo));
}

/** Quita lo que se lleva de donde estaba y lo devuelve como un grupo. */
function sacar(pizarra: Pizarra, carga: Carga): Grupo {
  const suelto = (paneles: Panel[]): Grupo => ({
    id: numero(),
    nombre: null,
    en_fila: false,
    paneles,
  });
  if ('nuevo' in carga) return suelto([{ ...carga.nuevo, id: numero(), oculto: false }]);
  const grupo = exigir(grupoDe(pizarra, carga));
  if ('grupo' in carga) {
    // Se queda su hueco, que se limpia al final
    const copia = { ...grupo };
    grupo.id = numero();
    grupo.paneles = [];
    return copia;
  }
  const panel = exigir(grupo.paneles.find(({ id }) => id === carga.panel));
  grupo.paneles = grupo.paneles.filter((uno) => uno !== panel);
  return suelto([panel]);
}

function poner(pizarra: Pizarra, lleva: Grupo, destino: Destino): void {
  if ('junto' in destino) {
    const grupo = exigir(grupos(pizarra).find(({ id }) => id === destino.junto));
    // Al juntarse con un panel suelto se decide cómo van
    if (grupo.paneles.length === 1) grupo.en_fila = destino.enFila ?? grupo.en_fila;
    const puesto = grupo.paneles.findIndex(({ id }) => id === destino.antesDe);
    grupo.paneles.splice(puesto < 0 ? grupo.paneles.length : puesto, 0, ...lleva.paneles);
    return;
  }
  if ('lado' in destino) return ponerAlLado(pizarra, lleva, destino);
  if ('paginaNueva' in destino) {
    pizarra.paginas.push({ id: numero(), nombre: destino.paginaNueva, columnas: [[lleva]] });
    return;
  }
  const { columnas } = exigir(pizarra.paginas.find(({ id }) => id === destino.dentro));
  if (columnas.length) columnas[columnas.length - 1].push(lleva);
  else columnas.push([lleva]);
}

/** Encima y debajo es en su columna. A los lados, en una columna nueva. */
function ponerAlLado(pizarra: Pizarra, lleva: Grupo, { lado, de }: { lado: Lado; de: number }) {
  for (const { columnas } of pizarra.paginas) {
    const c = columnas.findIndex((columna) => columna.some(({ id }) => id === de));
    if (c < 0) continue;
    const g = columnas[c].findIndex(({ id }) => id === de);
    if (lado === 'izquierda') columnas.splice(c, 0, [lleva]);
    else if (lado === 'derecha') columnas.splice(c + 1, 0, [lleva]);
    else columnas[c].splice(lado === 'arriba' ? g : g + 1, 0, lleva);
    return;
  }
}

/** Quita un panel de la pizarra. Su pestaña se queda, aunque sea en blanco. */
export function quitar(pizarra: Pizarra, panel: number): Pizarra {
  return cambiar(pizarra, (nueva) => void sacar(nueva, { panel }));
}

/** Deshace un grupo: cada panel queda suelto, uno debajo de otro. */
export function separar(pizarra: Pizarra, grupo: number): Pizarra {
  return cambiar(pizarra, ({ paginas }) => {
    for (const pagina of paginas) {
      pagina.columnas = pagina.columnas.map((columna) =>
        columna.flatMap((uno) =>
          uno.id === grupo
            ? uno.paneles.map((panel) => ({ ...uno, id: numero(), nombre: null, paneles: [panel] }))
            : [uno],
        ),
      );
    }
  });
}

/** Cambia el nombre de un grupo o si va en fila. */
export function ajustarGrupo(
  pizarra: Pizarra,
  grupo: number,
  ajuste: Partial<Pick<Grupo, 'nombre' | 'en_fila'>>,
): Pizarra {
  return cambiar(pizarra, (nueva) => {
    const suyo = grupos(nueva).find(({ id }) => id === grupo);
    if (suyo) Object.assign(suyo, ajuste);
  });
}

/** Lleva una pestaña delante de otra o, sin ella, al final. */
export function ordenarPaginas(pizarra: Pizarra, pagina: number, antesDe?: number): Pizarra {
  return cambiar(pizarra, (nueva) => {
    const suya = nueva.paginas.find(({ id }) => id === pagina);
    if (!suya || pagina === antesDe) return;
    const otras = nueva.paginas.filter((una) => una !== suya);
    const puesto = otras.findIndex(({ id }) => id === antesDe);
    otras.splice(puesto < 0 ? otras.length : puesto, 0, suya);
    nueva.paginas = otras;
  });
}

/**
 * A dónde lleva una flecha del teclado, o nada si ya está en el borde.
 *
 * Un panel cambia de orden dentro de su grupo y, al llegar al final, sale de él. Lo suelto pasa
 * al otro lado de su vecino. Con `juntar`, entra en el grupo del vecino.
 */
export function destinoDeFlecha(
  pizarra: Pizarra,
  carga: Carga,
  lado: Lado,
  juntar: boolean,
): Destino | null {
  const grupo = grupoDe(pizarra, carga);
  const pagina = paginaDe(pizarra, carga);
  if (!grupo || !pagina) return null;
  const atras = lado === 'izquierda' || lado === 'arriba';
  const paso = atras ? -1 : 1;
  const deLado = lado === 'izquierda' || lado === 'derecha';

  // Un panel dentro de su grupo
  const paneles = visiblesDe(grupo);
  if ('panel' in carga && paneles.length > 1) {
    const i = paneles.findIndex(({ id }) => id === carga.panel);
    const dentro = grupo.en_fila === deLado && paneles[i + paso];
    if (!dentro) return { lado, de: grupo.id };
    return { junto: grupo.id, antesDe: paneles[atras ? i - 1 : i + 2]?.id };
  }

  // Algo suelto, entre lo que se ve
  const columnas = columnasALaVista(pagina);
  const c = columnas.findIndex((columna) => columna.includes(grupo));
  const columna = columnas[c];
  const g = columna?.indexOf(grupo) ?? -1;
  if (g < 0) return null;
  const otra = columnas[c + paso];
  const vecino = deLado ? otra?.[Math.min(g, otra.length - 1)] : columna[g + paso];
  if (juntar) return vecino ? { junto: vecino.id } : null;
  if (!deLado) return vecino ? { lado, de: vecino.id } : null;
  // De lado: si no está solo, estrena columna; si lo está, pasa a la siguiente
  const companero = columna.find((uno) => uno !== grupo);
  if (companero) return { lado, de: companero.id };
  return otra ? { lado: 'abajo', de: otra[otra.length - 1].id } : null;
}
