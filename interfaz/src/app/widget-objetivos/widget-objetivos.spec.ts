import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NucleoService, SIN_SESION, VistaSesion } from '../nucleo.service';
import { Objetivo } from '../objetivos/tipos';
import { EN_SILENCIO, PreferenciasService } from '../preferencias.service';
import { SonidoService } from '../sonido.service';
import { NOMBRE_VENTANA } from '../ventana';
import { WidgetObjetivos } from './widget-objetivos';
import { WidgetObjetivosService } from './widget-objetivos.service';

describe('WidgetObjetivos', () => {
  const novela = {
    id: 4,
    nombre: 'Novela',
    color: null,
    color_proyecto: '#1f6f5c',
    medida: 'avance',
    nombre_campo: null,
    formato: 'cantidad',
    desde: '2026-12-01',
    en_la_sesion: true,
    situacion: {
      estado: 'al_dia',
      hecho: 1_200,
      meta: 5_000,
      hoy_toca: true,
      cuota: { cantidad: 428, hecho: 120 },
      plazos: [],
    },
  } as unknown as Objetivo;
  const paginas = {
    ...novela,
    id: 5,
    nombre: 'Páginas',
    medida: 'campo',
    nombre_campo: 'Páginas',
    en_la_sesion: false,
    situacion: { ...novela.situacion, estado: 'sin_plazo', cuota: null },
  } as unknown as Objetivo;

  const sesion = signal<VistaSesion>(SIN_SESION);
  const nucleo = {
    sesion,
    conectar: vi.fn(),
    conWidget: signal<boolean | null>(null),
    seguirWidget: vi.fn(),
    quitarWidget: vi.fn(),
    usarWidget: vi.fn<() => Promise<void>>(),
    fijado: vi.fn(),
    fijar: vi.fn(),
    editar: vi.fn(),
  };
  const servicio = {
    objetivos: vi.fn<() => Promise<Objetivo[]>>(),
    iniciar: vi.fn(),
    medir: vi.fn<(alto: number) => Promise<void>>(),
    alCambiar: vi.fn<(accion: () => void) => Promise<void>>(),
  };
  let alMedir: () => void;
  let pantalla: ComponentFixture<WidgetObjetivos>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const boton = (nombre: string) =>
    [...elemento().querySelectorAll('button')].find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === nombre,
    )!;
  const esperar = async () => {
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
        constructor(accion: () => void) {
          alMedir = accion;
        }
      },
    );
    sesion.set(SIN_SESION);
    nucleo.conectar.mockResolvedValue(undefined);
    servicio.objetivos.mockResolvedValue([novela, paginas]);
    servicio.medir.mockResolvedValue(undefined);
    document.documentElement.classList.add('quieto');
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: nucleo },
        { provide: WidgetObjetivosService, useValue: servicio },
        { provide: SonidoService, useValue: { tocar: vi.fn() } },
        {
          provide: PreferenciasService,
          useValue: { actuales: signal(EN_SILENCIO), cambiar: vi.fn() },
        },
        { provide: NOMBRE_VENTANA, useValue: 'widget-3' },
      ],
    });
    pantalla = TestBed.createComponent(WidgetObjetivos);
    await esperar();
  });

  it('enseña cada objetivo con su estado y lo que queda hoy', () => {
    const [uno, otro] = elemento().querySelectorAll('.objetivo');
    expect(uno.textContent).toContain('Al día');
    expect(uno.textContent).toContain('1.200 de 5.000 palabras');
    expect(uno.textContent).toContain('Hoy te quedan 308 palabras.');
    // Sin plazo no hay estado ni cuota.
    expect(otro.querySelector('.como-va, .hoy')).toBeNull();
    expect(otro.textContent).toContain('1.200 de 5.000 páginas');
  });

  it('se pone al día con lo guardado y cuando empieza una sesión', async () => {
    const leidas = servicio.objetivos.mock.calls.length;
    servicio.alCambiar.mock.calls[0][0]();
    await esperar();
    expect(servicio.objetivos).toHaveBeenCalledTimes(leidas + 1);
    sesion.set({ ...SIN_SESION, situacion: 'activa' });
    await esperar();
    expect(servicio.objetivos).toHaveBeenCalledTimes(leidas + 2);
    // Un segundo más de la misma sesión no cambia nada.
    sesion.set({ ...SIN_SESION, situacion: 'activa', trabajado_s: 1 });
    await esperar();
    expect(servicio.objetivos).toHaveBeenCalledTimes(leidas + 2);
  });

  it('abre un objetivo y empieza con él, salvo con una sesión abierta', async () => {
    boton('Abrir «Novela» en la aplicación').click();
    await esperar();
    expect(nucleo.editar).toHaveBeenCalledWith({ tipo: 'objetivo', id: 4 });
    const empezar = boton('Empezar «Novela» con lo que queda para hoy');
    empezar.click();
    await esperar();
    expect(servicio.iniciar).toHaveBeenCalledWith(4);
    sesion.set({ ...SIN_SESION, situacion: 'en_pausa' });
    await esperar();
    expect(empezar.disabled).toBe(true);
  });

  it('ofuscada, tapa solo los objetivos en los que cuenta la sesión', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'activa', ofuscada: true });
    await esperar();
    const [uno, otro] = elemento().querySelectorAll('.objetivo');
    expect(uno.querySelectorAll('.tapada, .ofuscado').length).toBe(2);
    expect(uno.querySelector('.como-va')!.closest('.ofuscado')).toBeNull();
    expect(otro.querySelector('.tapada, .ofuscado')).toBeNull();
  });

  it('sin objetivos lleva a sus ajustes', async () => {
    servicio.objetivos.mockResolvedValue([]);
    servicio.alCambiar.mock.calls[0][0]();
    await esperar();
    boton('Elegir objetivos').click();
    await esperar();
    expect(nucleo.editar).toHaveBeenCalledWith({ tipo: 'widget', id: 3 });
  });

  it('dice cuánto ocupa y se quita con su botón', async () => {
    alMedir();
    expect(servicio.medir).toHaveBeenCalledOnce();
    boton('Quitar el widget').click();
    await esperar();
    expect(nucleo.quitarWidget).toHaveBeenCalledOnce();
  });
});
