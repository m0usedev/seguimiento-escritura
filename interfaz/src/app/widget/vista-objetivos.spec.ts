import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NucleoService, SIN_SESION, VistaSesion } from '../nucleo.service';
import { ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { Objetivo } from '../objetivos/tipos';
import { Peticion } from '../peticion';
import { Marco } from './marco';
import { VistaObjetivos } from './vista-objetivos';

describe('VistaObjetivos', () => {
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
  const nucleo = { sesion, editar: vi.fn() };
  const objetivos = signal<Objetivo[]>([]);
  const servicio = {
    objetivos,
    leer: vi.fn<() => Promise<void>>(),
    iniciar: vi.fn(),
    alCambiar: vi.fn<(accion: () => void) => Promise<() => void>>(),
    alGuardar: vi.fn<(accion: () => void) => Promise<() => void>>(),
  };
  const dejar = vi.fn();
  let pantalla: ComponentFixture<VistaObjetivos>;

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
    sesion.set(SIN_SESION);
    objetivos.set([novela, paginas]);
    servicio.leer.mockResolvedValue(undefined);
    servicio.alCambiar.mockResolvedValue(dejar);
    servicio.alGuardar.mockResolvedValue(dejar);
    document.documentElement.classList.add('quieto');
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: nucleo },
        { provide: ObjetivosDelWidget, useValue: servicio },
        { provide: Marco, useValue: { peticion: new Peticion() } },
      ],
    });
    pantalla = TestBed.createComponent(VistaObjetivos);
    pantalla.componentRef.setInput('editando', false);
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
    expect(servicio.leer).toHaveBeenCalledOnce();
    servicio.alCambiar.mock.calls[0][0]();
    servicio.alGuardar.mock.calls[0][0]();
    await esperar();
    expect(servicio.leer).toHaveBeenCalledTimes(3);
    sesion.set({ ...SIN_SESION, situacion: 'activa' });
    await esperar();
    expect(servicio.leer).toHaveBeenCalledTimes(4);
    // Un segundo más de la misma sesión no cambia nada.
    sesion.set({ ...SIN_SESION, situacion: 'activa', trabajado_s: 1 });
    await esperar();
    expect(servicio.leer).toHaveBeenCalledTimes(4);
  });

  it('deja de seguirlos cuando no se ven', async () => {
    pantalla.destroy();
    await new Promise((seguir) => setTimeout(seguir));
    expect(dejar).toHaveBeenCalledTimes(2);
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

  it('sin objetivos ofrece elegirlos', async () => {
    const elegir = vi.fn();
    pantalla.componentInstance.elegir.subscribe(elegir);
    objetivos.set([]);
    await esperar();
    boton('Elegir objetivos').click();
    expect(elegir).toHaveBeenCalledOnce();
  });

  it('avisa si no se guarda lo que se escribe', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'activa', fallo_al_guardar: true });
    await esperar();
    expect(elemento().querySelector('[role=alert]')!.textContent).toContain('No se ha podido');
  });
});
