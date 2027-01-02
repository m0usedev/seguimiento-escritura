import { conMillares, diaConNombre, diaYMes, diasEntre, duracion, rellenar } from '../../formato';
import { conPalabra } from '../../objetivos/frases';
import { TEXTOS } from '../../textos';
import { Conocido } from './casar';
import { DiaDeCalendario, Filtros, MedidaDeDia, MedidaElegida } from './tipos';

const textos = TEXTOS.panel;

/** Las que ya se dicen de todos los días, mida lo que mida el calendario. */
const DE_SIEMPRE: readonly MedidaDeDia[] = ['escritas', 'tiempo', 'sesiones'];

/**
 * Todo lo que se sabe de un día: «Jueves, 10 de diciembre: 600 palabras · 42:10 · 1 sesión ·
 * Nivel 3 de 4». `nombre` da el de un objetivo.
 */
export function describir(
  dia: DiaDeCalendario,
  medidas: readonly MedidaElegida[],
  nombre: (objetivo: number) => string,
): string {
  const partes = [
    conPalabra(dia.escritas, textos.palabras),
    duracion(dia.segundos),
    conPalabra(dia.sesiones, textos.sesiones),
  ];
  medidas.forEach(({ medida, objetivo }, lugar) => {
    const valor = dia.valores[lugar] ?? null;
    if (DE_SIEMPRE.includes(medida) || valor === null) return;
    if (medida === 'avance') partes.push(rellenar(textos.deAvance, { valor: conMillares(valor) }));
    if (medida === 'metas') partes.push(conPalabra(valor, textos.metas));
    if (medida === 'objetivo' && objetivo !== null) {
      const datos = { valor: conMillares(Math.round(valor)), nombre: nombre(objetivo) };
      partes.push(rellenar(textos.deObjetivo, datos));
    }
  });
  partes.push(rellenar(textos.nivelDe, { nivel: dia.nivel }));
  return `${diaConNombre(dia.dia)}: ${partes.join(' · ')}`;
}

/** Cómo se llaman los días elegidos: uno, un rango o varios sueltos. */
export function nombrarDias(dias: readonly string[]): string {
  const [primero, ultimo] = [dias[0], dias[dias.length - 1]];
  if (dias.length === 1) return `${diaConNombre(primero)} de ${primero.slice(0, 4)}`;
  const cuantos = rellenar(textos.cuantosDias, { dias: conMillares(dias.length) });
  const seguidos = diasEntre(primero, ultimo) === dias.length - 1;
  return seguidos ? `${diaYMes(primero)} – ${diaYMes(ultimo)} · ${cuantos}` : cuantos;
}

/** El fondo de un nivel. Con color propio, se mezcla con el de la tarjeta. */
export function fondoDe(nivel: number, color: string | null): string {
  if (!color || nivel === 0) return `var(--heat-${nivel})`;
  return `color-mix(in srgb, ${color} ${nivel * 25}%, var(--card))`;
}

/** Los filtros propios de una tarjeta, para que se sepa que no cuenta todo. */
export function decirFiltros(
  { proyecto, plantilla, etiquetas }: Filtros,
  conocido: Pick<Conocido, 'proyectos' | 'plantillas' | 'etiquetas'>,
): string | null {
  const suyo = conocido.proyectos.find(({ id }) => id === proyecto);
  if (proyecto !== null && !suyo) return textos.proyectoPerdido;
  const partes = [
    suyo?.nombre,
    conocido.plantillas.find(({ id }) => id === plantilla)?.nombre,
    ...conocido.etiquetas.filter(({ id }) => etiquetas.includes(id)).map(({ nombre }) => nombre),
  ].filter(Boolean);
  return partes.length ? rellenar(textos.solo, { filtros: partes.join(' · ') }) : null;
}
