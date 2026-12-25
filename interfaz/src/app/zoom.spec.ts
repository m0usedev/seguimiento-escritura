import { zoomDeTeclas } from './zoom';

describe('zoomDeTeclas', () => {
  const con = (key: string, actual: number, ctrlKey = true) =>
    zoomDeTeclas(new KeyboardEvent('keydown', { key, ctrlKey }), actual);

  it('sube, baja y vuelve al tamaño normal', () => {
    expect(con('+', 100)).toBe(110);
    expect(con('-', 100)).toBe(90);
    expect(con('0', 150)).toBe(100);
  });

  it('no pasa de los extremos ni molesta al escribir', () => {
    expect(con('+', 150)).toBeNull();
    expect(con('-', 80)).toBeNull();
    expect(con('+', 100, false)).toBeNull();
    expect(con('a', 100)).toBeNull();
  });
});
