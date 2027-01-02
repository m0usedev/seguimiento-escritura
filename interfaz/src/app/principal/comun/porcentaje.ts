import { TEXTOS } from '../../textos';

/** Qué parte es de un total: «42 %». De lo que no llega a uno lo dice, para que no parezca nada. */
export function enPorcentaje(parte: number, total: number): string {
  const porcentaje = total ? Math.round((parte * 100) / total) : 0;
  return porcentaje ? `${porcentaje} %` : TEXTOS.reparto.menosDeUno;
}
