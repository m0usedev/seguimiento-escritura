import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SIN_SESION, VistaSesion } from './nucleo.service';
import { relojDe } from './reloj';

const sesion = signal<VistaSesion>(SIN_SESION);

@Component({ template: '{{ reloj() }}' })
class Prueba {
  readonly reloj = relojDe(sesion);
}

describe('relojDe', () => {
  // Solo lo que usa el reloj: Angular y el navegador simulado tienen sus propios temporizadores, y
  // al contar los que quedan en marcha alguna vez salía uno de ellos.
  beforeEach(() =>
    vi.useFakeTimers({ now: 1_000_000, toFake: ['setInterval', 'clearInterval', 'Date'] }),
  );
  afterEach(() => vi.useRealTimers());

  it('avanza solo con el tiempo corriendo y no deja nada en marcha al parar', () => {
    const { reloj } = TestBed.createComponent(Prueba).componentInstance;
    TestBed.tick();
    expect(vi.getTimerCount()).toBe(0);

    sesion.set({ ...SIN_SESION, situacion: 'activa', corre_desde: 990 });
    TestBed.tick();
    expect(reloj()).toBe(10);
    vi.advanceTimersByTime(3000);
    expect(reloj()).toBe(13);

    // Las palabras cambian a menudo: no deben crear otro temporizador
    sesion.update((vista) => ({ ...vista, escritas: 5 }));
    TestBed.tick();
    expect(vi.getTimerCount()).toBe(1);

    sesion.set({ ...SIN_SESION, situacion: 'en_pausa', trabajado_s: 13 });
    TestBed.tick();
    vi.advanceTimersByTime(5000);
    expect(reloj()).toBe(13);
    expect(vi.getTimerCount()).toBe(0);
  });
});
