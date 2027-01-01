import { Situacion } from '../nucleo.service';
import { vistaTras } from './vistas';

describe('vistaTras', () => {
  const en = (situacion: Situacion, cumplida = false) => ({ situacion, cumplida });

  it('se abre en los objetivos, salvo con una sesión a medias', () => {
    expect(vistaTras(null, en('ninguna'))).toBe('objetivos');
    for (const situacion of ['activa', 'en_pausa', 'interrumpida', 'resumen'] as const) {
      expect(vistaTras(null, en(situacion))).toBe('sesion');
    }
  });

  it('pasa a la sesión al empezarla o continuarla, y vuelve al cerrar el resumen', () => {
    for (const antes of ['ninguna', 'interrumpida', 'resumen'] as const) {
      expect(vistaTras(en(antes), en('activa'))).toBe('sesion');
    }
    expect(vistaTras(en('resumen'), en('ninguna'))).toBe('objetivos');
  });

  it('con la sesión en marcha solo cambia si se para al cumplir la meta', () => {
    expect(vistaTras(en('activa'), en('en_pausa'))).toBeNull();
    expect(vistaTras(en('en_pausa'), en('activa'))).toBeNull();
    expect(vistaTras(en('activa'), en('resumen'))).toBeNull();
    expect(vistaTras(en('activa'), en('en_pausa', true))).toBe('sesion');
    expect(vistaTras(en('en_pausa', true), en('en_pausa', true))).toBeNull();
  });
});
