import { TestBed } from '@angular/core/testing';
import { emit } from '@tauri-apps/api/event';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { NucleoService } from './nucleo.service';

describe('NucleoService', () => {
  const ordenes: string[] = [];

  beforeEach(() => {
    ordenes.length = 0;
    mockIPC(
      (orden) => {
        ordenes.push(orden);
        return orden === 'consultar_sesion'
          ? { activa: true, contando: false, palabras: 7 }
          : undefined;
      },
      { shouldMockEvents: true },
    );
  });

  afterEach(() => clearMocks());

  it('pide el estado al conectar y sigue los avisos del núcleo', async () => {
    const nucleo = TestBed.inject(NucleoService);
    await nucleo.conectar();
    expect(nucleo.sesion().palabras).toBe(7);

    await emit('sesion', { activa: true, contando: true, palabras: 8 });
    expect(nucleo.sesion()).toEqual({ activa: true, contando: true, palabras: 8 });
  });

  it('traduce iniciar y finalizar a las órdenes de Rust', async () => {
    const nucleo = TestBed.inject(NucleoService);
    await nucleo.iniciar();
    await nucleo.finalizar();
    expect(ordenes).toEqual(['iniciar_sesion', 'finalizar_sesion']);
  });
});
