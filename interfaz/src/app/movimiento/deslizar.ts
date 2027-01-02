import { animar } from './animar';

/**
 * Hace un cambio en una cuadrícula y desliza cada elemento desde donde estaba hasta su sitio
 * nuevo. El cambio tiene que dejar la página ya pintada. `salvo` es el que se lleva en la mano.
 */
export function deslizar(cuadricula: Element, cambio: () => void, salvo?: Element): void {
  const antes = new Map(
    [...cuadricula.children].map((uno) => [uno, uno.getBoundingClientRect()] as const),
  );
  cambio();
  for (const uno of cuadricula.children) {
    const estaba = antes.get(uno);
    if (!estaba || uno === salvo) continue;
    const esta = uno.getBoundingClientRect();
    const [x, y] = [estaba.left - esta.left, estaba.top - esta.top];
    if (!x && !y) continue;
    void animar(uno, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], 280);
  }
}
