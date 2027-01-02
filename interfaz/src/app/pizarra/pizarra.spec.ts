import { destinoDeFlecha, mover, ordenarPaginas, quitar, separar, ajustarGrupo } from './mover';
import { anchoCercano, anchoPara, nombreDeGrupo, numerar, paginaDeLaSesion } from './pizarra';
import { Contenido, Grupo, Panel, Pizarra } from './tipos';

/** `s` es la sesión; `c`, el calendario; `h`, las cifras de hoy; y un número, un objetivo. */
function contenidoDe(letra: string): Contenido {
  if (letra === 's') return { tipo: 'sesion' };
  if (letra === 'c') return { tipo: 'calendario' };
  if (letra === 'h') return { tipo: 'cifras_hoy' };
  return { tipo: 'objetivo', objetivo: Number(letra) };
}

function letraDe(panel: Panel): string {
  if (panel.tipo === 'objetivo') return String(panel.objetivo);
  return { sesion: 's', calendario: 'c', cifras_hoy: 'h' }[panel.tipo as 'sesion'];
}

/**
 * Las pestañas se escriben `12 c|s`: las columnas van separadas por `|` y sus grupos, por un
 * espacio. Un grupo en fila lleva delante `-`.
 */
function pizarra(ancho: number, ...paginas: string[]): Pizarra {
  const grupo = (texto: string) => ({
    nombre: null,
    en_fila: texto.startsWith('-'),
    paneles: [...texto.replace('-', '')].map((letra) => ({
      ...contenidoDe(letra),
      oculto: false,
    })),
  });
  const columnas = (texto: string) =>
    texto ? texto.split('|').map((columna) => columna.split(' ').map(grupo)) : [];
  const nueva = {
    ancho,
    paginas: paginas.map((texto, i) => ({ nombre: `P${i + 1}`, columnas: columnas(texto) })),
  };
  return numerar(nueva as unknown as Pizarra, null);
}

function escribir({ paginas }: Pizarra): string[] {
  const grupo = ({ en_fila, paneles }: Grupo) =>
    (en_fila ? '-' : '') + paneles.map(letraDe).join('');
  return paginas.map(({ columnas }) =>
    columnas.map((columna) => columna.map(grupo).join(' ')).join('|'),
  );
}

const grupos = (una: Pizarra) => una.paginas.flatMap(({ columnas }) => columnas.flat());
/** El grupo en el que está un panel. */
const g = (una: Pizarra, letra: string) =>
  grupos(una).find(({ paneles }) => paneles.some((panel) => letraDe(panel) === letra))!.id;
const p = (una: Pizarra, letra: string) =>
  grupos(una)
    .flatMap(({ paneles }) => paneles)
    .find((panel) => letraDe(panel) === letra)!.id;

describe('La pizarra', () => {
  it('el ancho es el primer paso en el que cabe todo de lado', () => {
    expect([0, 1, 2, 3, 4, 5].map(anchoPara)).toEqual([280, 280, 440, 600, 840, 840]);
    expect([100, 350, 370, 530, 5000].map(anchoCercano)).toEqual([280, 280, 440, 600, 840]);
  });

  it('al releer la misma conserva los números, y solo estrena los de lo nuevo', () => {
    const antes = pizarra(280, '1 2', 's');
    expect(numerar(structuredClone(antes), antes)).toEqual(antes);
    const conMas = numerar(pizarra(280, '1 2 3', 's'), antes);
    expect(g(conMas, '2')).toBe(g(antes, '2'));
    expect(grupos(antes).map(({ id }) => id)).not.toContain(g(conMas, '3'));
  });

  it('un grupo sin nombre se llama según lo que lleva', () => {
    const nombre = (texto: string) => nombreDeGrupo(grupos(pizarra(280, texto))[0]);
    expect(nombre('12c')).toBe('Objetivos');
    expect(nombre('hh')).toBe('Estadísticas');
    expect(nombre('1h')).toBe('Grupo');
    expect(nombre('s1')).toBe('Grupo');
    const una = pizarra(280, '12');
    const suyo = ajustarGrupo(una, g(una, '1'), { nombre: 'Este mes' });
    expect(nombreDeGrupo(grupos(suyo)[0])).toBe('Este mes');
  });

  it('sabe en qué pestaña está la sesión, si está', () => {
    expect(paginaDeLaSesion(pizarra(280, '1', '2s'))?.nombre).toBe('P2');
    expect(paginaDeLaSesion(pizarra(280, '1'))).toBeUndefined();
  });
});

describe('Mover en la pizarra', () => {
  it('junta con un grupo, delante del que se diga o al final', () => {
    const una = pizarra(280, '12 3');
    const junto = g(una, '1');
    expect(escribir(mover(una, { grupo: g(una, '3') }, { junto }))).toEqual(['123']);
    const delante = { junto, antesDe: p(una, '2') };
    expect(escribir(mover(una, { grupo: g(una, '3') }, delante))).toEqual(['132']);
    // Dentro del mismo grupo es cambiar de orden
    expect(escribir(mover(una, { panel: p(una, '1') }, { junto }))).toEqual(['21 3']);
  });

  it('al lado estrena columna y el widget crece; al volver encoge', () => {
    const una = pizarra(280, '1 2');
    const deLado = mover(
      una,
      { grupo: g(una, '2') },
      {
        lado: 'derecha',
        de: g(una, '1'),
      },
    );
    expect(escribir(deLado)).toEqual(['1|2']);
    expect(deLado.ancho).toBe(440);
    const debajo = { lado: 'abajo', de: g(deLado, '1') } as const;
    const vuelta = mover(deLado, { grupo: g(deLado, '2') }, debajo);
    expect(escribir(vuelta)).toEqual(['1 2']);
    expect(vuelta.ancho).toBe(280);
    // La de antes no cambia
    expect(escribir(una)).toEqual(['1 2']);
  });

  it('no encoge si solo se cambia de orden con el widget más ancho de lo necesario', () => {
    const una = pizarra(600, '1 2');
    const destino = { lado: 'arriba', de: g(una, '1') } as const;
    expect(mover(una, { grupo: g(una, '2') }, destino).ancho).toBe(600);
  });

  it('un grupo en fila cuenta entero para el ancho', () => {
    const una = pizarra(280, '1 2');
    const destino = { junto: g(una, '1'), enFila: true };
    const enFila = mover(una, { grupo: g(una, '2') }, destino);
    expect(escribir(enFila)).toEqual(['-12']);
    expect(enFila.ancho).toBe(440);
    expect(ajustarGrupo(enFila, g(enFila, '1'), { en_fila: false }).ancho).toBe(280);
  });

  it('saca un panel de su grupo, y el que se queda solo deja de ser un grupo', () => {
    const una = pizarra(280, '-12');
    grupos(una)[0].nombre = 'Los dos';
    const destino = { lado: 'abajo', de: g(una, '1') } as const;
    const suelto = mover(una, { panel: p(una, '2') }, destino);
    expect(escribir(suelto)).toEqual(['1 2']);
    expect(grupos(suelto).map(({ nombre }) => nombre)).toEqual([null, null]);
  });

  it('la pestaña que se queda vacía al llevarse lo suyo desaparece', () => {
    const una = pizarra(280, '1', 's');
    const dentro = una.paginas[0].id;
    expect(escribir(mover(una, { grupo: g(una, 's') }, { dentro }))).toEqual(['1 s']);
    // Pero si se quita, se queda en blanco
    expect(escribir(quitar(una, p(una, 's')))).toEqual(['1', '']);
  });

  it('pone algo nuevo, también en una pestaña en blanco o en una nueva', () => {
    const una = pizarra(280, '');
    const nuevo = contenidoDe('1');
    expect(escribir(mover(una, { nuevo }, { dentro: una.paginas[0].id }))).toEqual(['1']);
    const otra = mover(una, { nuevo }, { paginaNueva: 'Mía' });
    expect(escribir(otra)).toEqual(['', '1']);
    expect(otra.paginas[1].nombre).toBe('Mía');
  });

  it('lo que no lleva a ninguna parte deja la misma pizarra', () => {
    const una = pizarra(280, '1 2');
    const suyo = g(una, '1');
    expect(mover(una, { grupo: suyo }, { junto: suyo })).toBe(una);
    expect(mover(una, { panel: p(una, '1') }, { lado: 'abajo', de: suyo })).toBe(una);
    expect(mover(una, { grupo: suyo }, { dentro: -1 })).toBe(una);
    expect(mover(una, { grupo: -1 }, { junto: suyo })).toBe(una);
  });

  it('separa un grupo y cambia el orden de las pestañas', () => {
    const una = pizarra(280, '-12 3', 's', '4');
    expect(escribir(separar(una, g(una, '1')))[0]).toBe('1 2 3');
    const [primera, , tercera] = una.paginas;
    expect(escribir(ordenarPaginas(una, tercera.id, primera.id))).toEqual(['4', '-12 3', 's']);
    expect(escribir(ordenarPaginas(una, primera.id))).toEqual(['s', '4', '-12 3']);
  });

  it('lo oculto no ocupa, pero no se pierde', () => {
    const una = pizarra(280, '1|2');
    grupos(una)[1].paneles[0].oculto = true;
    const nueva = mover(una, { nuevo: contenidoDe('3') }, { lado: 'abajo', de: g(una, '1') });
    expect(escribir(nueva)).toEqual(['1 3|2']);
    expect(nueva.ancho).toBe(280);
  });
});

describe('Mover con las flechas', () => {
  const pulsar = (
    una: Pizarra,
    letra: string,
    ...flecha: [Parameters<typeof destinoDeFlecha>[2], boolean?]
  ) => {
    const suyo = grupos(una).find(({ id }) => id === g(una, letra))!;
    const carga = suyo.paneles.length > 1 ? { panel: p(una, letra) } : { grupo: suyo.id };
    const destino = destinoDeFlecha(una, carga, flecha[0], flecha[1] ?? false);
    return destino && escribir(mover(una, carga, destino))[0];
  };

  it('lo suelto pasa al otro lado de su vecino', () => {
    const una = pizarra(600, '1 2|3');
    expect(pulsar(una, '2', 'arriba')).toBe('2 1|3');
    expect(pulsar(una, '1', 'abajo')).toBe('2 1|3');
    expect(pulsar(una, '1', 'arriba')).toBeNull();
    // De lado, si tiene compañía estrena columna; si no, entra en la de al lado
    expect(pulsar(una, '2', 'derecha')).toBe('1|2|3');
    expect(pulsar(una, '3', 'izquierda')).toBe('1 2 3');
    expect(pulsar(una, '3', 'derecha')).toBeNull();
  });

  it('con las mayúsculas se junta', () => {
    const una = pizarra(600, '1 2|3');
    expect(pulsar(una, '2', 'arriba', true)).toBe('12|3');
    expect(pulsar(una, '3', 'izquierda', true)).toBe('13 2');
    expect(pulsar(una, '3', 'derecha', true)).toBeNull();
  });

  it('un panel cambia de orden en su grupo y al final sale', () => {
    const una = pizarra(600, '123');
    expect(pulsar(una, '1', 'abajo')).toBe('213');
    expect(pulsar(una, '2', 'abajo')).toBe('132');
    expect(pulsar(una, '3', 'arriba')).toBe('132');
    expect(pulsar(una, '3', 'abajo')).toBe('12 3');
    expect(pulsar(una, '1', 'izquierda')).toBe('1|23');
    expect(pulsar(pizarra(600, '-12'), '1', 'derecha')).toBe('-21');
  });
});
