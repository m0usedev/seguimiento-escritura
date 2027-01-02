import { Situacion } from '../nucleo.service';
import { trasSesion } from './vistas';

describe('trasSesion', () => {
  const en = (situacion: Situacion, cumplida = false) => ({ situacion, cumplida });

  it('se abre en la primera pestaña, salvo con una sesión a medias', () => {
    expect(trasSesion(null, en('ninguna'))).toBeNull();
    for (const situacion of ['activa', 'en_pausa', 'interrumpida', 'resumen'] as const) {
      expect(trasSesion(null, en(situacion))).toBe('abrir');
    }
  });

  it('pasa a la sesión al empezarla o continuarla, y vuelve al cerrar el resumen', () => {
    for (const antes of ['ninguna', 'interrumpida', 'resumen'] as const) {
      expect(trasSesion(en(antes), en('activa'))).toBe('abrir');
    }
    expect(trasSesion(en('resumen'), en('ninguna'))).toBe('volver');
  });

  it('con la sesión en marcha solo cambia si se para al cumplir la meta', () => {
    expect(trasSesion(en('activa'), en('en_pausa'))).toBeNull();
    expect(trasSesion(en('en_pausa'), en('activa'))).toBeNull();
    expect(trasSesion(en('activa'), en('resumen'))).toBeNull();
    expect(trasSesion(en('activa'), en('en_pausa', true))).toBe('abrir');
    expect(trasSesion(en('en_pausa', true), en('en_pausa', true))).toBeNull();
  });
});
