/**
 * Los dos muelles de toda la aplicación. FIRME llega sin rebote visible y sirve para
 * desplazar; MUELLE rebota y sirve para botones, interruptores y premios.
 */
export const FIRME = muelle(0.86);
export const MUELLE = muelle(0.48);

/**
 * Calcula cómo se mueve un muelle y lo escribe como una curva de CSS: `linear(0, 0.1, ...)`.
 *
 * Es la fórmula de un muelle con freno. Cuanto más se acerca `freno` a 1, menos rebota.
 */
function muelle(freno: number): string {
  const PUNTOS = 40;
  const fuerza = 6.6 / freno;
  const vaiven = fuerza * Math.sqrt(1 - freno * freno);
  const curva = Array.from({ length: PUNTOS }, (_, i) => {
    const t = i / PUNTOS;
    const caida = Math.exp(-freno * fuerza * t);
    const onda = Math.cos(vaiven * t) + ((freno * fuerza) / vaiven) * Math.sin(vaiven * t);
    return (1 - caida * onda).toFixed(4);
  });
  // El último punto es la llegada exacta.
  return `linear(${curva.join(',')},1)`;
}
