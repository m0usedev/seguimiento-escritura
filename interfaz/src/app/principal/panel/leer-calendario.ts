import { Campo } from '../datos.service';
import { numeroOpcional } from '../formularios';
import { leerDatos } from './elegir-datos';
import { Combinacion, FichaCalendario, Filtros, MedidaDeDia, SIN_FILTROS, Umbrales } from './tipos';

/** Las medidas, en el orden en el que se ofrecen y se guardan. */
export const MEDIDAS: readonly MedidaDeDia[] = [
  'escritas',
  'avance',
  'tiempo',
  'sesiones',
  'metas',
  'objetivo',
];

/** Desde dónde empieza cada nivel si no se cambia. El tiempo, en minutos. */
export const DE_FABRICA: Record<MedidaDeDia, Umbrales> = {
  escritas: [1, 250, 500, 1000],
  avance: [1, 250, 500, 1000],
  tiempo: [1, 15, 30, 60],
  sesiones: [1, 2, 3, 4],
  metas: [1, 2, 3, 4],
  objetivo: [1, 50, 75, 100],
};

/** Lo que sale relleno al crear uno. */
export function calendarioNuevo(): FichaCalendario {
  return {
    nombre: '',
    color: null,
    vista: 'mes',
    medidas: [{ medida: 'escritas', objetivo: null, umbrales: DE_FABRICA.escritas }],
    combinacion: 'media',
    filtros: SIN_FILTROS,
    ancho: 2,
    alto: 1,
    datos: (['escritas', 'tiempo', 'dias_escritos', 'media', 'mejor'] as const).map((dato) => ({
      dato,
      campo: null,
    })),
  };
}

/** Lee lo rellenado. Lo que falta o no vale lo explica el núcleo. */
export function leerCalendario(
  campos: FormData,
  { vista, color, combinacion, ancho, alto, datos }: FichaCalendario,
  filtros: Filtros,
  propios: readonly Campo[],
  colorNuevo: string,
): FichaCalendario {
  const medidas = MEDIDAS.filter((medida) => campos.has(`mide_${medida}`)).map((medida) => ({
    medida,
    objetivo: medida === 'objetivo' ? numeroOpcional(campos, 'objetivo') : null,
    umbrales: DE_FABRICA[medida].map((fabrica, lugar) => {
      // Recién marcada, sus campos todavía no están pintados.
      const nombre = `${medida}_${lugar + 1}`;
      return campos.has(nombre) ? Number(campos.get(nombre)) : fabrica;
    }) as Umbrales,
  }));
  const elegido = campos.get('color') ?? color ?? colorNuevo;
  return {
    nombre: String(campos.get('nombre')),
    color: campos.has('con_color') ? String(elegido) : null,
    vista,
    medidas,
    combinacion: (campos.get('combinacion') ?? combinacion) as Combinacion,
    filtros,
    ancho,
    alto,
    datos: leerDatos(campos, propios, datos),
  };
}
