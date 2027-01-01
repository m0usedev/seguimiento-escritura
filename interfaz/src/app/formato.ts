const NUMEROS = new Intl.NumberFormat('es-ES', { useGrouping: true });

/** Escribe un número con punto de millares, también en los de cuatro cifras: 1.002. */
export function conMillares(numero: number): string {
  return NUMEROS.format(numero);
}

/** Pasa «2026-12-24» a «24/12/2026». */
export function fechaCorta(dia: string): string {
  return dia.split('-').reverse().join('/');
}

const DIA_Y_MES = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const CON_NOMBRE = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

const NOMBRE_DEL_MES = new Intl.DateTimeFormat('es-ES', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Pasa «2026-12-24» a «24 de diciembre». */
export function diaYMes(dia: string): string {
  return DIA_Y_MES.format(Date.parse(dia));
}

/** Pasa «2026-12-24» a «Jueves, 24 de diciembre». */
export function diaConNombre(dia: string): string {
  const texto = CON_NOMBRE.format(Date.parse(dia));
  return texto[0].toUpperCase() + texto.slice(1);
}

/** Cuántos días van de uno a otro, los dos como «2026-12-24». */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);
}

/** El día que está a tantos de otro. */
export function masDias(dia: string, dias: number): string {
  return new Date(Date.parse(dia) + dias * 86_400_000).toISOString().slice(0, 10);
}

/** El primer día del mes de una fecha. */
export function primeroDe(dia: string): string {
  return `${dia.slice(0, 7)}-01`;
}

/** Todos los días del mes de una fecha. */
export function diasDelMes(dia: string): string[] {
  const primero = primeroDe(dia);
  const dias: string[] = [];
  for (let otro = primero; primeroDe(otro) === primero; otro = masDias(otro, 1)) dias.push(otro);
  return dias;
}

/** Qué día de la semana es: 0 si es lunes. */
export function diaDeLaSemana(dia: string): number {
  return (new Date(Date.parse(dia)).getUTCDay() + 6) % 7;
}

/** El mes de una fecha: «diciembre de 2026». */
export function nombreDelMes(dia: string): string {
  return NOMBRE_DEL_MES.format(Date.parse(dia));
}

/** Pone cada dato en su hueco: «Quedan {dias}» con `{ dias: 3 }` es «Quedan 3». */
export function rellenar(texto: string, datos: Record<string, string | number>): string {
  return texto.replace(/\{(\w+)\}/g, (hueco, nombre: string) => String(datos[nombre] ?? hueco));
}

/** El día de hoy en hora local, como «2026-12-24». */
export function hoy(ahora = new Date()): string {
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

/** Escribe una duración en segundos: 30:00, o 1:05:09 a partir de una hora. */
export function duracion(segundos: number): string {
  const horas = Math.floor(segundos / 3600);
  const minutos = Math.floor((segundos % 3600) / 60);
  const resto = String(segundos % 60).padStart(2, '0');
  return horas ? `${horas}:${String(minutos).padStart(2, '0')}:${resto}` : `${minutos}:${resto}`;
}

/** Tiempo trabajado. Pasada la meta, separa el extra: «30:00 + 12:40». */
export function tiempoConExtra(segundos: number, metaMinutos: number | null): string {
  const meta = (metaMinutos ?? 0) * 60;
  if (!meta || segundos <= meta) return duracion(segundos);
  return `${duracion(meta)} + ${duracion(segundos - meta)}`;
}

/** La hora de un momento en segundos desde 1970: 9:05. */
export function hora(momento: number): string {
  const fecha = new Date(momento * 1000);
  return `${fecha.getHours()}:${String(fecha.getMinutes()).padStart(2, '0')}`;
}

/** Día y hora de un momento: 24/12/2026, 9:05. */
export function fechaYHora(momento: number): string {
  return `${fechaCorta(hoy(new Date(momento * 1000)))}, ${hora(momento)}`;
}

/** Un momento en hora local, como lo pide un campo de fecha: 2026-12-24T09:05:00. */
export function paraCampo(momento: number): string {
  const fecha = new Date(momento * 1000);
  const dos = (numero: number) => String(numero).padStart(2, '0');
  const partes = [fecha.getHours(), fecha.getMinutes(), fecha.getSeconds()];
  return `${hoy(fecha)}T${partes.map(dos).join(':')}`;
}

/** Lo contrario de `paraCampo`. */
export function desdeCampo(valor: string): number {
  return Math.floor(new Date(valor).getTime() / 1000);
}

/** Un texto para buscar en él sin que importen las tildes ni las mayúsculas. */
export function sinTildes(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}
