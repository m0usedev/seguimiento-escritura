const NUMEROS = new Intl.NumberFormat('es-ES', { useGrouping: true });

/** Escribe un número con punto de millares, también en los de cuatro cifras: 1.002. */
export function conMillares(numero: number): string {
  return NUMEROS.format(numero);
}

/** Pasa «2026-12-24» a «24/12/2026». */
export function fechaCorta(dia: string): string {
  return dia.split('-').reverse().join('/');
}

/** El día de hoy en hora local, como «2026-12-24». */
export function hoy(ahora = new Date()): string {
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}
