import { hoy } from '../../formato';
import { COLOR_INICIAL, numeroOpcional } from '../formularios';
import { FichaObjetivo, Formato, Medida, Periodo, Plazo } from '../../objetivos/tipos';

/** La ficha con la que empieza un objetivo nuevo. */
export function fichaNueva(proyecto: number | null): FichaObjetivo {
  return {
    nombre: '',
    color: null,
    medida: 'avance',
    campo: null,
    proyecto,
    plantilla: null,
    aplicacion: null,
    etiquetas: [],
    meta: 500,
    periodo: 'diario',
    desde: hoy(),
    plazos: [],
    semana: Array<boolean>(7).fill(true),
    minutos_sesion: 30,
    ritmo_a_mano: null,
    formato: 'ambos',
  };
}

/**
 * Lee lo rellenado en `<app-formulario-objetivo>`, aunque esté a medias.
 *
 * Lo que no se ve en el formulario se queda como en `antes`: el ritmo a mano, por ejemplo,
 * solo sale mientras hace falta.
 */
export function leerObjetivo(campos: FormData, antes: FichaObjetivo): FichaObjetivo {
  const texto = (nombre: string) => String(campos.get(nombre) ?? '');
  const numero = (nombre: string) => Number(campos.get(nombre));
  // Un campo propio llega con su número: «campo:12».
  const [medida, campo] = texto('medida').split(':') as [Medida, string?];
  const dias = campos.getAll('semana').map(Number);
  return {
    nombre: texto('nombre'),
    color: campos.has('con_color') ? texto('color') || (antes.color ?? COLOR_INICIAL) : null,
    medida,
    campo: campo ? Number(campo) : null,
    proyecto: numeroOpcional(campos, 'proyecto'),
    plantilla: numeroOpcional(campos, 'plantilla'),
    aplicacion: numeroOpcional(campos, 'aplicacion'),
    etiquetas: campos.getAll('etiquetas').map(Number),
    meta:
      medida === 'tiempo' && campos.has('meta_horas')
        ? numero('meta_horas') * 60 + numero('meta_minutos')
        : numero('meta'),
    periodo: texto('periodo') as Periodo,
    desde: texto('desde') || hoy(),
    plazos: texto('periodo') === 'unico' ? leerPlazos(campos) : [],
    semana: Array.from({ length: 7 }, (_, dia) => dias.includes(dia)),
    minutos_sesion: numero('minutos_sesion'),
    ritmo_a_mano: campos.has('ritmo') ? numeroOpcional(campos, 'ritmo') : antes.ritmo_a_mano,
    formato: texto('formato') as Formato,
  };
}

/** Los plazos marcados. Una fecha sin elegir todavía no es un plazo. */
function leerPlazos(campos: FormData): Plazo[] {
  const plazos: Plazo[] = [];
  const fecha = String(campos.get('fecha') ?? '');
  if (campos.has('con_fecha') && fecha) plazos.push({ tipo: 'fecha', valor: fecha });
  for (const tipo of ['horas', 'sesiones', 'dias_escritura'] as const) {
    if (campos.has(`con_${tipo}`)) plazos.push({ tipo, valor: Number(campos.get(tipo)) });
  }
  if (campos.has('con_ritmo')) {
    const tipo = campos.get('ritmo_cada') === 'semana' ? 'ritmo_semanal' : 'ritmo_diario';
    plazos.push({ tipo, valor: Number(campos.get('ritmo_cantidad')) });
  }
  return plazos;
}
