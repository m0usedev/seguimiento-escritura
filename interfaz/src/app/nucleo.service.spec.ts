import { TestBed } from '@angular/core/testing';
import { emit } from '@tauri-apps/api/event';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { NucleoService, SIN_SESION, VistaSesion } from './nucleo.service';

describe('NucleoService', () => {
  const ordenes: string[] = [];
  const inicial: VistaSesion = { ...SIN_SESION, situacion: 'activa', escritas: 7, avance: 7 };

  beforeEach(() => {
    ordenes.length = 0;
    mockIPC(
      (orden) => {
        ordenes.push(orden);
        return orden === 'consultar_sesion' ? inicial : undefined;
      },
      { shouldMockEvents: true },
    );
  });

  afterEach(() => clearMocks());

  it('pide el estado al conectar y sigue los avisos del núcleo', async () => {
    const nucleo = TestBed.inject(NucleoService);
    await nucleo.conectar();
    expect(nucleo.sesion()).toEqual(inicial);

    const siguiente = { ...inicial, contando: true, escritas: 8, avance: 8 };
    await emit('sesion', siguiente);
    expect(nucleo.sesion()).toEqual(siguiente);
  });

  it('traduce cada petición a su orden de Rust', async () => {
    const nucleo = TestBed.inject(NucleoService);
    await nucleo.iniciar();
    await nucleo.pausar();
    await nucleo.seguir();
    await nucleo.abrirResumen();
    await nucleo.pasarPlantilla(true);
    await nucleo.abrirPrincipal();
    expect(ordenes).toEqual([
      'iniciar_sesion',
      'pausar_sesion',
      'seguir_sesion',
      'abrir_resumen',
      'pasar_plantilla',
      'abrir_principal',
    ]);
  });
});
