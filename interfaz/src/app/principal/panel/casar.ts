import { Campo, Etiqueta, Plantilla, Proyecto } from '../datos.service';
import { FichaGrafica } from './graficas/tipos';
import { FichaCalendario, Filtros } from './tipos';

/** Lo que hay en la aplicación: hace falta para comparar y para nombrar unos filtros. */
export interface Conocido {
  proyectos: readonly Proyecto[];
  plantillas: readonly Plantilla[];
  etiquetas: readonly Etiqueta[];
  /** Los filtros de cada objetivo. */
  objetivos: ReadonlyMap<number, Filtros>;
  campos: readonly Campo[];
}

/**
 * Si algo se ve con los filtros de la barra. Lo que no está casado con nada se ve siempre, y
 * cuenta solo lo filtrado. Lo que está casado con otra cosa no tendría nada que contar.
 */
export function seVe(
  { filtros, medidas }: FichaCalendario,
  barra: Filtros,
  conocido: Conocido,
): boolean {
  if (choca(filtros, barra, conocido)) return false;
  // Uno que solo mide un objetivo es de lo que sea ese objetivo.
  const [primera, ...otras] = medidas;
  const suyo = otras.length ? null : (primera?.objetivo ?? null);
  const delObjetivo = suyo === null ? undefined : conocido.objetivos.get(suyo);
  return !delObjetivo || !choca(delObjetivo, barra, conocido);
}

/** Lo mismo con una gráfica. La desvinculada no hace caso de la barra. */
export function seVeGrafica(
  { filtros, desvinculada, medidas }: FichaGrafica,
  barra: Filtros,
  conocido: Conocido,
): boolean {
  if (desvinculada) return true;
  // Un campo propio es de un proyecto. Basta con que una de las medidas tenga algo que contar.
  const proyectoDe = (campo: number | null) =>
    conocido.campos.find(({ id }) => id === campo)?.proyecto_id ?? null;
  return medidas.some(({ campo }) => {
    const proyecto = filtros.proyecto ?? proyectoDe(campo);
    return !choca({ ...filtros, proyecto }, barra, conocido);
  });
}

function choca(suyos: Filtros, barra: Filtros, { plantillas, etiquetas }: Conocido): boolean {
  const plantilla = (id: number | null) => plantillas.find((una) => una.id === id);
  // Una plantilla y una etiqueta pueden ser de un solo proyecto.
  const proyecto = suyos.proyecto ?? plantilla(suyos.plantilla)?.proyecto_id ?? null;
  if (barra.proyecto !== null) {
    if (proyecto !== null && proyecto !== barra.proyecto) return true;
    const deOtro = (id: number) => {
      const suyo = etiquetas.find((una) => una.id === id)?.proyecto_id ?? null;
      return suyo !== null && suyo !== barra.proyecto;
    };
    if (suyos.etiquetas.length && suyos.etiquetas.every(deOtro)) return true;
  }
  if (barra.plantilla !== null && suyos.plantilla !== null) {
    // La copia de un proyecto es la misma que la general de la que salió.
    const general = (id: number) => plantilla(id)?.origen_id ?? id;
    if (general(barra.plantilla) !== general(suyos.plantilla)) return true;
  }
  const comparten = suyos.etiquetas.some((id) => barra.etiquetas.includes(id));
  return barra.etiquetas.length > 0 && suyos.etiquetas.length > 0 && !comparten;
}
