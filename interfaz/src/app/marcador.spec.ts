import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { marcadorDe } from './marcador';
import { SIN_SESION, VistaSesion } from './nucleo.service';

describe('marcadorDe', () => {
  /** Una sesión en pausa con 10 de 20 minutos y 100 de 400 palabras. */
  const base: VistaSesion = {
    ...SIN_SESION,
    situacion: 'en_pausa',
    pausa: 'manual',
    trabajado_s: 600,
    avance: 100,
    meta_minutos: 20,
    meta_palabras: 400,
  };
  const marcador = (cambios: Partial<VistaSesion>) =>
    TestBed.runInInjectionContext(() => marcadorDe(signal({ ...base, ...cambios }))());

  it('la barra sigue la meta que manda', () => {
    expect(marcador({ meta_principal: 'palabras' }).progreso).toBe(0.25);
    expect(marcador({ meta_principal: 'tiempo' }).progreso).toBe(0.5);
  });

  it('si la que manda está sin rellenar, sigue la otra', () => {
    expect(marcador({ meta_principal: 'tiempo', meta_minutos: null }).progreso).toBe(0.25);
    expect(marcador({ meta_principal: 'palabras', meta_palabras: null }).progreso).toBe(0.5);
    expect(marcador({ meta_minutos: null, meta_palabras: null }).progreso).toBeNull();
  });

  it('sin una meta que mande no hay barra, pero se ve lo que falta', () => {
    const ninguna = marcador({ meta_principal: 'ninguna' });
    expect(ninguna.progreso).toBeNull();
    expect(ninguna.faltaPalabras).toContain('300');
  });

  it('dice que se ha cumplido cuando la sesión se para sola', () => {
    expect(marcador({ cumplida: true }).estado).toContain('Meta cumplida');
    expect(marcador({}).estado).toBe('En pausa');
  });
});
