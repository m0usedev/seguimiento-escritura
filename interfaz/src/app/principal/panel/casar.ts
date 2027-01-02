import { Etiqueta, Plantilla } from '../datos.service';
import { FichaCalendario, Filtros } from './tipos';

/** Lo que hace falta saber para comparar dos juegos de filtros. */
export interface Conocido {
  plantillas: readonly Plantilla[];
  etiquetas: readonly Etiqueta[];
  /** Los filtros de cada objetivo. */
  objetivos: ReadonlyMap<number, Filtros>;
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
