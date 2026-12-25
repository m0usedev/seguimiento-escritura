/** Los tamaños que se pueden elegir, en tanto por ciento. */
export const ZOOMS = [80, 90, 100, 110, 125, 150] as const;

/**
 * El zoom que pide una combinación de teclas, como en un navegador: Ctrl con +, - o 0.
 * `null` si no pide ninguno o ya no hay más.
 */
export function zoomDeTeclas(suceso: KeyboardEvent, actual: number): number | null {
  if (!suceso.ctrlKey || suceso.altKey) return null;
  switch (suceso.key) {
    case '+':
      return ZOOMS.find((zoom) => zoom > actual) ?? null;
    case '-':
      return [...ZOOMS].reverse().find((zoom) => zoom < actual) ?? null;
    case '0':
      return 100;
    default:
      return null;
  }
}
