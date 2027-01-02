import { ElementRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NucleoService, SIN_SESION, VistaSesion } from '../nucleo.service';
import { ESPERA_DEL_CALENDARIO } from '../objetivos/lineas';
import { MesLeido, ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { Objetivo } from '../objetivos/tipos';
import { Peticion } from '../peticion';
import { PizarraService } from '../pizarra/pizarra.service';
import { Contenido, Pagina as Hoja } from '../pizarra/tipos';
import { SonidoService } from '../sonido.service';
import { Arrastre } from './arrastre';
import { Marco } from './marco';
import { Pagina } from './pagina';
import { Tablero } from './tablero';

describe('Pagina', () => {
  const novela = {
    id: 4,
    nombre: 'Novela',
    color: null,
    color_proyecto: '#1f6f5c',
    medida: 'avance',
    nombre_campo: null,
    formato: 'cantidad',
    desde: '2026-12-01',
    en_la_sesion: false,
    datos_widget: [
      { dato: 'progreso', formato: 'como_el_objetivo' },
      { dato: 'hoy', formato: 'frase' },
    ],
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
    situacion: { ...novela.situacion, estado: 'sin_plazo', cuota: null },
  } as unknown as Objetivo;

  const sesion = signal<VistaSesion>(SIN_SESION);
  const nucleo = { sesion, editar: vi.fn() };
  const objetivos = signal<Objetivo[]>([]);
  const servicio = {
    objetivos,
    leerMes: vi.fn<(primero: string) => Promise<MesLeido>>(),
    leer: vi.fn<() => Promise<void>>(),
    iniciar: vi.fn(),
    alCambiar: vi.fn<(accion: () => void) => Promise<() => void>>(),
    alGuardar: vi.fn<(accion: () => void) => Promise<() => void>>(),
  };
  const dejar = vi.fn();
  let pantalla: ComponentFixture<Pagina>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const boton = (nombre: string) =>
    [...elemento().querySelectorAll('button')].find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === nombre,
    )!;
  const esperar = async () => {
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
  };

  const CALENDARIO: Contenido = { tipo: 'calendario' };
  const objetivo = (id: number): Contenido => ({ tipo: 'objetivo', objetivo: id });
  /** Una columna con cada cosa suelta. */
  const poner = async (...contenidos: Contenido[]) => {
    const paneles = contenidos.map((uno, i) => ({ ...uno, id: i + 1, oculto: false }));
    const columna = paneles.map((panel) => ({
      id: 100 + panel.id,
      nombre: null,
      en_fila: false,
      paneles: [panel],
    }));
    const hoja: Hoja = { id: 1, nombre: 'Una', columnas: columna.length ? [columna] : [] };
    pantalla.componentRef.setInput('pagina', hoja);
    await esperar();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    sesion.set(SIN_SESION);
    objetivos.set([novela, paginas]);
    servicio.leerMes.mockImplementation((primero) =>
      Promise.resolve({ primero, objetivos: [], meses: [] }),
    );
    servicio.leer.mockResolvedValue(undefined);
    servicio.alCambiar.mockResolvedValue(dejar);
    servicio.alGuardar.mockResolvedValue(dejar);
    document.documentElement.classList.add('quieto');
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: nucleo },
        { provide: ObjetivosDelWidget, useValue: servicio },
        { provide: SonidoService, useValue: { tocar: vi.fn() } },
        Tablero,
        Arrastre,
        { provide: ElementRef, useValue: new ElementRef(document.body) },
        { provide: PizarraService, useValue: { actual: signal(null), opciones: signal([]) } },
        { provide: Marco, useValue: { peticion: new Peticion() } },
      ],
    });
    pantalla = TestBed.createComponent(Pagina);
    pantalla.componentRef.setInput('marcador', {});
    await poner(objetivo(4), objetivo(5));
  });

  it('enseña cada objetivo con su estado y lo que queda hoy', () => {
    const [uno, otro] = elemento().querySelectorAll('.objetivo');
    expect(uno.textContent).toContain('Al día');
    expect(uno.textContent).toContain('1.200 de 5.000 palabras');
    expect(uno.textContent).toContain('Hoy te quedan 308 palabras');
    // Sin plazo no hay estado ni cuota.
    expect(otro.querySelector('.como-va, .hoy')).toBeNull();
    expect(otro.textContent).toContain('1.200 de 5.000 páginas');
  });

  it('enseña los datos elegidos en su orden, y se salta los que no dicen nada', async () => {
    const datos_widget = [
      { dato: 'falta', formato: 'cantidad' },
      { dato: 'fin', formato: 'corta' },
      { dato: 'progreso', formato: 'porcentaje' },
    ];
    objetivos.set([
      { ...novela, datos_widget },
      { ...paginas, datos_widget: [] },
    ]);
    await esperar();
    const [uno, otro] = [...elemento().querySelectorAll('.datos')].map((datos) =>
      [...datos.children].map((p) => p.textContent),
    );
    // No tiene plazo: no hay fecha que enseñar.
    expect(uno).toEqual(['Faltan 3.800 palabras', '24\u00a0%']);
    expect(otro).toEqual([]);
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

  it('con la sesión ofuscada, los objetivos se siguen leyendo', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'activa', ofuscada: true });
    await esperar();
    expect(elemento().querySelector('.ofuscado')).toBeNull();
  });

  it('el de la sesión en marcha lleva a ella', async () => {
    const ver = vi.fn();
    pantalla.componentInstance.verSesion.subscribe(ver);
    objetivos.set([{ ...novela, en_la_sesion: true }, paginas]);
    sesion.set({ ...SIN_SESION, situacion: 'activa' });
    await esperar();
    expect(elemento().querySelectorAll('.empezar')).toHaveLength(1);
    boton('Ver la sesión').click();
    expect(ver).toHaveBeenCalledOnce();
  });

  it('el calendario solo se lee si está puesto, y los objetivos también', async () => {
    expect(servicio.leerMes).not.toHaveBeenCalled();
    await poner(objetivo(4), CALENDARIO);
    const puestos = [...elemento().querySelectorAll('.panel')].map(
      (panel) => panel.firstElementChild!.localName,
    );
    expect(puestos).toEqual(['app-panel-objetivo', 'app-calendario-pequeno']);
    expect(servicio.leerMes).toHaveBeenCalledOnce();
    await poner(CALENDARIO);
    servicio.leer.mockClear();
    servicio.alGuardar.mock.calls[0][0]();
    await esperar();
    expect(servicio.leer).not.toHaveBeenCalled();
  });

  it('un grupo lleva su nombre, y lo oculto no se enseña', async () => {
    const panel = (id: number, oculto = false) => ({
      tipo: 'objetivo' as const,
      objetivo: id,
      id,
      oculto,
    });
    const grupo = (id: number, ...paneles: ReturnType<typeof panel>[]) => ({
      id,
      nombre: null,
      en_fila: false,
      paneles,
    });
    const columnas = [[grupo(7, panel(4), panel(5))], [grupo(8, panel(6, true))]];
    pantalla.componentRef.setInput('pagina', { id: 1, nombre: 'Una', columnas });
    await esperar();
    expect(elemento().querySelectorAll('.columna')).toHaveLength(1);
    expect(elemento().querySelector('.junto h3')!.textContent).toBe('Objetivos');
  });

  it('al escribir, el calendario se lee como mucho cada 15 segundos', async () => {
    await poner(CALENDARIO, objetivo(4));
    vi.useFakeTimers();
    try {
      const guardar = servicio.alGuardar.mock.calls[0][0];
      guardar();
      guardar();
      await vi.advanceTimersByTimeAsync(ESPERA_DEL_CALENDARIO - 1);
      expect(servicio.leerMes).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);
      TestBed.tick();
      expect(servicio.leerMes).toHaveBeenCalledTimes(2);
      // Un cambio que no es de escribir no espera.
      servicio.alCambiar.mock.calls[0][0]();
      TestBed.tick();
      expect(servicio.leerMes).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('avisa si no se guarda lo que se escribe', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'activa', fallo_al_guardar: true });
    await esperar();
    expect(elemento().querySelector('[role=alert]')!.textContent).toContain('No se ha podido');
  });
});
