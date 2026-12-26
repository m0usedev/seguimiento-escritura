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

/** Espera a que acaben las animaciones de CSS de un elemento y de todo lo que tiene dentro. */
export async function esperarAnimaciones(elemento: Element): Promise<void> {
  if (quieto()) return;
  const animaciones = elemento.getAnimations({ subtree: true });
  await Promise.allSettled(animaciones.map(({ finished }) => finished));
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

/** Con más, el widget se acerca demasiado a su límite de memoria. */
const PAPELITOS = 24;
const COLORES = ['var(--primary)', 'var(--prize)', 'var(--heat-2)', 'var(--warning)'];

/**
 * Lanza papelitos desde un elemento. Suben de golpe, se abren por toda la ventana y caen
 * despacio, sin salirse por los lados: en el widget hay poco sitio y tienen que verse.
 * Cada uno se quita solo al caer.
 *
 * Ni cambian de tamaño ni tienen las esquinas redondeadas: así gastan un tercio de memoria.
 */
export function papelitos(desde: Element): void {
  if (quieto()) return;
  const { left, top, width, height } = desde.getBoundingClientRect();
  const origen = { x: left + width / 2, y: top + height / 2 };
  const alAzar = (minimo: number, maximo: number) => minimo + Math.random() * (maximo - minimo);

  for (let i = 0; i < PAPELITOS; i++) {
    const papel = document.createElement('span');
    papel.className = 'papelito';
    papel.style.left = `${origen.x}px`;
    papel.style.top = `${origen.y}px`;
    papel.style.background = COLORES[i % COLORES.length];
    document.body.append(papel);

    const x = alAzar(8, innerWidth - 16) - origen.x;
    const arriba = alAzar(4, innerHeight * 0.45) - origen.y;
    const abajo = innerHeight + 16 - origen.y;
    const giro = alAzar(-540, 540);
    const vuelo = animar(
      papel,
      [
        { transform: 'none', easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' },
        {
          transform: `translate(${x}px, ${arriba}px) rotate(${giro / 2}deg)`,
          offset: 0.25,
          easing: 'cubic-bezier(0.4, 0, 0.8, 0.7)',
        },
        { transform: `translate(${x + alAzar(-20, 20)}px, ${abajo}px) rotate(${giro}deg)` },
      ],
      // No todos a la vez: los últimos papeles tardan un poco más en caer.
      alAzar(1_700, 2_300),
      'linear',
    );
    void vuelo.then(() => papel.remove());
  }
}
