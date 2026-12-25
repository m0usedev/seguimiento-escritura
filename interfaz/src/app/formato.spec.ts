import {
  conMillares,
  desdeCampo,
  duracion,
  fechaCorta,
  hoy,
  paraCampo,
  tiempoConExtra,
} from './formato';

describe('formato', () => {
  it('separa los millares también con cuatro cifras', () => {
    expect(conMillares(1002)).toBe('1.002');
  });

  it('escribe las fechas a la española y en hora local', () => {
    expect(fechaCorta('2026-12-24')).toBe('24/12/2026');
    expect(hoy(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('escribe las duraciones con horas solo si hacen falta', () => {
    expect([0, 65, 1800, 3909].map(duracion)).toEqual(['0:00', '1:05', '30:00', '1:05:09']);
  });

  it('separa el tiempo que pasa de la meta', () => {
    expect(tiempoConExtra(1800 + 760, 30)).toBe('30:00 + 12:40');
    expect(tiempoConExtra(1800, 30)).toBe('30:00');
    expect(tiempoConExtra(2560, null)).toBe('42:40');
  });

  it('pasa una hora a un campo y la recupera', () => {
    const momento = Math.floor(new Date(2026, 11, 24, 9, 5, 7).getTime() / 1000);
    expect(paraCampo(momento)).toBe('2026-12-24T09:05:07');
    expect(desdeCampo('2026-12-24T09:05:07')).toBe(momento);
  });
});
