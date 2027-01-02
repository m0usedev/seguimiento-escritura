import {
  diaDeLaSemana,
  diaYMes,
  diasDelMes,
  masDias,
  nombreDelMes,
  primeroDe,
} from '../../formato';
import { FLECHAS } from '../../movimiento/flechas';
import { Vista } from './tipos';

/** Todos los días entre dos, en cualquier orden. */
export function diasEntreLosDos(uno: string, otro: string): string[] {
  const [desde, hasta] = uno < otro ? [uno, otro] : [otro, uno];
  const dias: string[] = [];
  for (let dia = desde; dia <= hasta; dia = masDias(dia, 1)) dias.push(dia);
  return dias;
}

/** Los días que se ven a la vez con ese dentro. */
export function diasDe(vista: Vista, dia: string): string[] {
  if (vista === 'mes') return diasDelMes(dia);
  if (vista === 'anio')
    return diasEntreLosDos(`${dia.slice(0, 4)}-01-01`, `${dia.slice(0, 4)}-12-31`);
  const lunes = masDias(dia, -diaDeLaSemana(dia));
  return diasEntreLosDos(lunes, masDias(lunes, 6));
}

/** Un día de la semana, el mes o el año de al lado. */
export function vecino(vista: Vista, dia: string, sentido: 1 | -1): string {
  const dias = diasDe(vista, dia);
  return masDias(sentido === 1 ? dias[dias.length - 1] : dias[0], sentido);
}

/** «28 de diciembre – 3 de enero de 2027», «diciembre de 2026» o «2026». */
export function tituloDe(vista: Vista, dia: string): string {
  if (vista === 'mes') return nombreDelMes(primeroDe(dia));
  if (vista === 'anio') return dia.slice(0, 4);
  const dias = diasDe(vista, dia);
  const ultimo = dias[dias.length - 1];
  return `${diaYMes(dias[0])} – ${diaYMes(ultimo)} de ${ultimo.slice(0, 4)}`;
}

/**
 * Cuántos días mueve una flecha del teclado. En el año cada columna es una semana, así que las
 * de los lados saltan siete días.
 */
export function pasosDe(vista: Vista, tecla: string): number | undefined {
  const pasos = FLECHAS[tecla] as number | undefined;
  if (!pasos || vista !== 'anio') return pasos;
  return Math.abs(pasos) === 1 ? pasos * 7 : pasos / 7;
}
