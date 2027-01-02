import { bordeEn } from './arrastre';

describe('bordeEn', () => {
  const caja = { left: 100, top: 100, right: 400, bottom: 200, width: 300, height: 100 } as DOMRect;

  it('en medio no es de ningún lado: se junta', () => {
    expect(bordeEn(caja, 250, 150)).toBeNull();
    // A lo ancho, el borde mide 32 px como mucho; a lo alto, el 22 % de 100
    expect(bordeEn(caja, 133, 150)).toBeNull();
    expect(bordeEn(caja, 250, 123)).toBeNull();
  });

  it('en el borde, y fuera, queda al lado', () => {
    expect(bordeEn(caja, 131, 150)).toBe('izquierda');
    expect(bordeEn(caja, 390, 150)).toBe('derecha');
    expect(bordeEn(caja, 250, 121)).toBe('arriba');
    expect(bordeEn(caja, 250, 300)).toBe('abajo');
  });
});
