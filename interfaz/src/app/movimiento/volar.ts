import { animar, bote, quieto } from './animar';

/**
 * Lanza un texto en arco desde un sitio hasta un elemento, que da un bote al recibirlo. Así
 * se ve dónde ha ido a parar lo que se acaba de guardar.
 */
export async function volar(texto: string, desde: DOMRect, hasta: Element): Promise<void> {
  if (quieto()) return;
  const destino = hasta.getBoundingClientRect();
  const x = destino.left + destino.width / 2 - 24;
  const y = destino.top + destino.height / 2 - 14;

  const caja = document.createElement('div');
  caja.className = 'vuela';
  const cifra = document.createElement('b');
  cifra.textContent = texto;
  caja.append(cifra);
  document.body.append(caja);

  // Dos movimientos a la vez: la caja avanza de lado y la cifra sube y cae. Juntos, un arco.
  void animar(
    cifra,
    [
      { transform: `translateY(${desde.top}px) scale(1.3)` },
      {
        transform: `translateY(${Math.min(desde.top, y) - 8}px) scale(1.2)`,
        offset: 0.25,
        easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)',
      },
      { transform: `translateY(${y}px) scale(0.6)` },
    ],
    620,
    'linear',
  );
  await animar(
    caja,
    [{ transform: `translateX(${desde.left}px)` }, { transform: `translateX(${x}px)` }],
    620,
    'cubic-bezier(0.4, 0, 0.6, 1)',
  );
  caja.remove();
  await bote(hasta);
}
