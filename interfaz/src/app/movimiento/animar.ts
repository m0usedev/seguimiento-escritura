import { FIRME } from './muelles';

/** Si no hay que mover nada. La clase la pone `ventana.ts`, según Windows y los ajustes. */
export function quieto(): boolean {
  return document.documentElement.classList.contains('quieto');
}

/**
 * Anima un elemento y avisa al terminar. Con el movimiento reducido no hace nada.
 *
 * La interfaz no debe esperar a que termine para funcionar: solo sirve para lo que viene
 * después del movimiento, como quitar un adorno.
 */
export async function animar(
  elemento: Element,
  pasos: Keyframe[],
  duracion: number,
  curva = FIRME,
): Promise<void> {
  if (quieto()) return;
  const animacion = elemento.animate(pasos, { duration: duracion, easing: curva });
  // Si algo la interrumpe, para quien espera es lo mismo que si hubiera terminado.
  await animacion.finished.catch(() => undefined);
}

/** Un bote en el sitio. `fuerza` es cuánto crece: 1.12 en un hito, más en un premio. */
export function bote(elemento: Element, fuerza = 1.12): Promise<void> {
  return animar(
    elemento,
    [
      { transform: 'scale(1)' },
      { transform: `scale(${fuerza}) rotate(-1.5deg)`, offset: 0.3 },
      { transform: 'scale(1)' },
    ],
    260,
    'ease-out',
  );
}

const PAPELITOS = 18;
const COLORES = ['var(--primary)', 'var(--prize)', 'var(--heat-2)'];

/** Lanza papelitos desde un elemento. Cada uno se quita solo al caer. */
export function papelitos(desde: Element): void {
  if (quieto()) return;
  const { left, top, width, height } = desde.getBoundingClientRect();
  for (let i = 0; i < PAPELITOS; i++) {
    const papel = document.createElement('span');
    papel.className = 'papelito';
    papel.style.left = `${left + width / 2}px`;
    papel.style.top = `${top + height / 2}px`;
    papel.style.background = COLORES[i % COLORES.length];
    document.body.append(papel);

    // Sube hacia un lado al azar y después cae girando.
    const x = (Math.random() - 0.5) * 340;
    const y = -30 - Math.random() * 60;
    const vuelo = animar(
      papel,
      [
        { transform: 'scale(0.3)' },
        {
          transform: `translate(${x * 0.8}px, ${y}px) rotate(${x}deg)`,
          offset: 0.4,
          easing: 'ease-in',
        },
        { transform: `translate(${x}px, ${y + 190}px) rotate(${x * 2}deg)`, opacity: 0 },
      ],
      850,
      'cubic-bezier(0.1, 0.8, 0.3, 1)',
    );
    void vuelo.then(() => papel.remove());
  }
}
