import { conMillares, fechaCorta, hoy } from './formato';

describe('formato', () => {
  it('pone punto de millares también con cuatro cifras', () => {
    expect(conMillares(1002)).toBe('1.002');
    expect(conMillares(-1500)).toBe('-1.500');
  });

  it('escribe las fechas a la española y usa el día local', () => {
    expect(fechaCorta('2026-12-04')).toBe('04/12/2026');
    expect(hoy(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
