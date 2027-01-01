import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NucleoService, Recompensa, SIN_SESION, VistaSesion } from '../nucleo.service';
import { ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { Objetivo } from '../objetivos/tipos';
import { EN_SILENCIO, PreferenciasService } from '../preferencias.service';
import { SonidoService } from '../sonido.service';
import { Widget } from './widget';

describe('Widget', () => {
  const sesion = signal<VistaSesion>(SIN_SESION);
  const nucleo = {
    sesion,
    conectar: vi.fn(),
    alPremiar: vi.fn<(celebrar: (recompensa: Recompensa) => void) => Promise<void>>(),
    iniciar: vi.fn(),
    pausar: vi.fn(),
    seguir: vi.fn(),
    abrirResumen: vi.fn(),
    ofuscar: vi.fn(),
    mostrarLogros: vi.fn(),
    elegirProyecto: vi.fn(),
    elegirPlantilla: vi.fn(),
    abrirPrincipal: vi.fn(),
    abrirInicio: vi.fn(),
    quitarWidget: vi.fn(),
    usarWidget: vi.fn<() => Promise<void>>(),
    fijado: vi.fn(),
    fijar: vi.fn(),
    conWidget: signal<boolean | null>(null),
    seguirWidget: vi.fn(),
    editar: vi.fn(),
    medirWidget: vi.fn<(alto: number) => Promise<void>>(),
  };
  const objetivos = {
    objetivos: signal<Objetivo[]>([]),
    calendario: signal<number | null>(null),
    leer: vi.fn<() => Promise<void>>(),
    paraElegir: vi.fn(),
    alCambiar: vi.fn(),
    alGuardar: vi.fn(),
  };
  let alMedir: () => void;
  const sonido = { tocar: vi.fn() };
  const preferencias = { actuales: signal(EN_SILENCIO), cambiar: vi.fn() };
  let pantalla: ComponentFixture<Widget>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const boton = (texto: string) =>
    [...elemento().querySelectorAll('button')].find((b) => b.textContent!.trim() === texto)!;
  const pulsar = async (texto: string) => {
    boton(texto).click();
    await pantalla.whenStable();
  };
  const pestana = (nombre: string) =>
    [...elemento().querySelectorAll<HTMLElement>('nav button')].find((b) =>
      b.textContent!.includes(nombre),
    )!;
  const elegida = () => texto('nav [aria-current=page]');
  const verSesion = async () => {
    pestana('Sesión').click();
    await pantalla.whenStable();
  };
  const esperar = async () => {
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
  };
  const texto = (selector: string) =>
    elemento().querySelector(selector)!.textContent!.replace(/\s+/g, ' ').trim();

  beforeEach(async () => {
    vi.resetAllMocks();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
        constructor(accion: () => void) {
          // El del widget es el último: las pestañas también ponen uno.
          alMedir = accion;
        }
      },
    );
    nucleo.conectar.mockResolvedValue(undefined);
    nucleo.medirWidget.mockResolvedValue(undefined);
    objetivos.leer.mockResolvedValue(undefined);
    objetivos.paraElegir.mockResolvedValue([]);
    objetivos.alCambiar.mockResolvedValue(vi.fn());
    objetivos.alGuardar.mockResolvedValue(vi.fn());
    sesion.set(SIN_SESION);
    document.documentElement.classList.add('quieto');
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: nucleo },
        { provide: ObjetivosDelWidget, useValue: objetivos },
        { provide: SonidoService, useValue: sonido },
        { provide: PreferenciasService, useValue: preferencias },
      ],
    });
    pantalla = TestBed.createComponent(Widget);
    // Deja terminar las peticiones encadenadas de la carga
    await esperar();
  });

  it('se abre en los objetivos y pasa a la sesión al empezarla', async () => {
    expect(elegida()).toBe('Objetivos');
    expect(elemento().querySelector('app-vista-sesion')).toBeNull();
    sesion.set({ ...SIN_SESION, situacion: 'activa', contando: true });
    await pantalla.whenStable();
    expect(elegida()).toContain('Sesión');
    // Mientras dura manda la pestaña, y cambiar no toca la sesión.
    pestana('Objetivos').click();
    await pantalla.whenStable();
    sesion.set({ ...SIN_SESION, situacion: 'en_pausa', pausa: 'salida' });
    await pantalla.whenStable();
    expect(elegida()).toBe('Objetivos');
    expect(nucleo.pausar).not.toHaveBeenCalled();
    // La noticia de la meta sí lo lleva a la sesión, y al cerrar el resumen vuelve.
    sesion.set({ ...SIN_SESION, situacion: 'en_pausa', cumplida: true });
    await pantalla.whenStable();
    expect(elegida()).toContain('Sesión');
    sesion.set(SIN_SESION);
    await pantalla.whenStable();
    expect(elegida()).toBe('Objetivos');
  });

  it('la pestaña de la sesión dice cuánto se lleva, salvo ofuscada', async () => {
    const abierta = { ...SIN_SESION, trabajado_s: 2560, meta_minutos: 30 };
    sesion.set({ ...abierta, situacion: 'en_pausa' });
    await pantalla.whenStable();
    expect(texto('.lleva')).toBe('42:40');
    expect(pestana('Sesión').textContent).toContain('En pausa');
    sesion.set({ ...abierta, situacion: 'en_pausa', ofuscada: true });
    await pantalla.whenStable();
    expect(elemento().querySelector('.lleva')).toBeNull();
  });

  it('el lápiz deja elegir los objetivos, y se acaba al cambiar de vista', async () => {
    const lapiz = () => elemento().querySelector<HTMLElement>('.editar-objetivos')!;
    lapiz().click();
    await pantalla.whenStable();
    expect(elemento().querySelector('app-elegir-objetivos')).not.toBeNull();
    await verSesion();
    pestana('Objetivos').click();
    await pantalla.whenStable();
    expect(lapiz().getAttribute('aria-pressed')).toBe('false');
    // Sin ninguno, lo ofrece también en medio.
    await pulsar('Elegir objetivos');
    expect(lapiz().getAttribute('aria-pressed')).toBe('true');
  });

  it('el candado está siempre, y bloquea y desbloquea', async () => {
    const candado = () => elemento().querySelector<HTMLElement>('.candado')!;
    expect(candado().getAttribute('aria-pressed')).toBe('false');
    candado().click();
    await pantalla.whenStable();
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ bloquear_widget: true });
    preferencias.actuales.set({ ...EN_SILENCIO, bloquear_widget: true });
    await pantalla.whenStable();
    expect(candado().getAttribute('aria-pressed')).toBe('true');
    candado().click();
    await pantalla.whenStable();
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ bloquear_widget: false });
    preferencias.actuales.set(EN_SILENCIO);
  });

  it('dice cuánto ocupa', () => {
    alMedir();
    expect(nucleo.medirWidget).toHaveBeenCalledOnce();
  });

  it('sin sesión pone «No contando» y ofrece iniciar', async () => {
    await verSesion();
    expect(texto('.estado')).toBe('No contando');
    await pulsar('Iniciar');
    expect(nucleo.iniciar).toHaveBeenCalledOnce();
    expect(boton('Finalizar')).toBeUndefined();
  });

  it('deja cambiar de proyecto, salvo durante una sesión', async () => {
    await verSesion();
    const proyectos = [
      { id: 1, nombre: 'Novela', color: '#1f6f5c' },
      { id: 2, nombre: 'Relatos', color: '#ea580c' },
    ];
    sesion.set({ ...SIN_SESION, proyectos, proyecto: proyectos[0] });
    await pantalla.whenStable();
    const campo = elemento().querySelector<HTMLSelectElement>('select.proyecto')!;
    expect(campo.value).toBe('1');
    expect(texto('.proyecto .elegido')).toBe('Novela');
    campo.value = '2';
    campo.dispatchEvent(new Event('change', { bubbles: true }));
    await pantalla.whenStable();
    expect(nucleo.elegirProyecto).toHaveBeenCalledWith(2);
    sesion.set({ ...SIN_SESION, situacion: 'activa', proyecto: proyectos[1] });
    await pantalla.whenStable();
    expect(elemento().querySelector('select.proyecto')).toBeNull();
    expect(texto('button.proyecto')).toBe('Relatos');
  });

  it('se monta al aparecer, y otra vez si se pide mientras se iba', async () => {
    const montando = () => elemento().querySelector('main')!.classList.contains('montando');
    expect(montando()).toBe(false);
    document.documentElement.classList.remove('quieto');
    let encajar = () => {};
    const finished = new Promise<void>((listo) => (encajar = listo));
    elemento().getAnimations = () => [{ finished } as unknown as Animation];
    nucleo.conWidget.set(false);
    await pantalla.whenStable();
    nucleo.conWidget.set(true);
    await pantalla.whenStable();
    expect(montando()).toBe(true);
    encajar();
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
    expect(montando()).toBe(false);
  });

  it('la bandera calla los logros de la sesión, si no lo están ya en los ajustes', async () => {
    await verSesion();
    const bandera = () => elemento().querySelector<HTMLButtonElement>('footer .logros')!;
    sesion.set({ ...SIN_SESION, situacion: 'activa' });
    await pantalla.whenStable();
    bandera().click();
    expect(nucleo.mostrarLogros).toHaveBeenCalledExactlyOnceWith(false);

    preferencias.actuales.set({ ...EN_SILENCIO, logros: false });
    await pantalla.whenStable();
    expect(bandera().title).toBe('Los logros están apagados en los ajustes');
    bandera().click();
    expect(nucleo.mostrarLogros).toHaveBeenCalledOnce();
  });

  it('el ojo esconde las cifras, pero no si se está contando', async () => {
    await verSesion();
    const ojo = () => elemento().querySelector<HTMLButtonElement>('.ojo');
    expect(ojo()).toBeNull();
    sesion.set({
      ...SIN_SESION,
      situacion: 'activa',
      contando: true,
      ofuscada: true,
      avance: 250,
      meta_palabras: 500,
    });
    await pantalla.whenStable();
    expect(elemento().querySelector('.cifras')!.classList.contains('ofuscado')).toBe(true);
    expect(elemento().querySelector<HTMLElement>('.progreso')!.style.getPropertyValue('--p')).toBe(
      '0',
    );
    expect(texto('.estado')).toBe('Contando');
    expect(elemento().querySelector('.estado')!.closest('.ofuscado')).toBeNull();
    ojo()!.click();
    await pantalla.whenStable();
    expect(nucleo.ofuscar).toHaveBeenCalledWith(false);
  });

  it('deja elegir la plantilla, y editar el proyecto y la plantilla elegidos', async () => {
    await verSesion();
    expect(elemento().querySelector('.plantilla')).toBeNull();
    const plantillas = [
      { id: 7, nombre: 'Mañanas' },
      { id: 8, nombre: 'Tardes' },
    ];
    const proyecto = { id: 1, nombre: 'Novela', color: '#1f6f5c' };
    sesion.set({ ...SIN_SESION, proyecto, plantillas, plantilla: plantillas[0] });
    await pantalla.whenStable();
    const campo = elemento().querySelector<HTMLSelectElement>('select.plantilla')!;
    expect(campo.value).toBe('7');
    for (const valor of ['8', '']) {
      campo.value = valor;
      campo.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await pantalla.whenStable();
    expect(nucleo.elegirPlantilla.mock.calls).toEqual([[8], [null]]);
    expect(sonido.tocar).toHaveBeenLastCalledWith('elegir');
    await pulsar('Editar plantilla');
    await pulsar('Editar proyecto');
    expect(nucleo.editar.mock.calls).toEqual([
      [{ tipo: 'plantilla', id: 7 }],
      [{ tipo: 'proyecto', id: 1 }],
    ]);
    // Sin plantilla solo queda el proyecto, y durante una sesión, ninguno.
    sesion.set({ ...SIN_SESION, proyecto, plantillas });
    await pantalla.whenStable();
    expect(boton('Editar plantilla')).toBeUndefined();
    expect(boton('Editar proyecto')).toBeDefined();
    sesion.set({ ...SIN_SESION, situacion: 'activa', proyecto });
    await pantalla.whenStable();
    expect(boton('Editar proyecto')).toBeUndefined();
  });

  it('en sesión enseña el tiempo, el avance y lo que falta', async () => {
    sesion.set({
      ...SIN_SESION,
      situacion: 'activa',
      contando: true,
      corre_desde: Math.floor(Date.now() / 1000) - 600,
      escritas: 1002,
      borradas: 2,
      avance: 1000,
      meta_minutos: 30,
      meta_palabras: 1500,
      proyecto: { id: 1, nombre: 'Novela', color: '#1f6f5c' },
    });
    await pantalla.whenStable();
    expect(texto('.tiempo')).toMatch(/^10:0\d ?faltan (19:5\d|20:00)$/);
    expect(texto('.palabras')).toBe('1.000 palabras faltan 500');
    expect(texto('.detalle')).toBe('1.002 escritas · 2 borradas');
    expect(texto('.estado')).toBe('Contando');
    expect(texto('.proyecto')).toBe('Novela');
    await pulsar('Pausar');
    await pulsar('Finalizar');
    expect(nucleo.pausar).toHaveBeenCalledOnce();
    expect(nucleo.abrirResumen).toHaveBeenCalledOnce();
  });

  it('pasada la meta enseña el tiempo de más', async () => {
    sesion.set({
      ...SIN_SESION,
      situacion: 'en_pausa',
      pausa: 'salida',
      salido_a: 'WhatsApp',
      trabajado_s: 2560,
      meta_minutos: 30,
      avance: 520,
      meta_palabras: 500,
    });
    await pantalla.whenStable();
    expect(texto('.tiempo')).toBe('30:00 + 12:40');
    expect(texto('.palabras')).toBe('520 palabras meta cumplida');
    expect(texto('.estado')).toBe('En pausa: estás en WhatsApp');
    await pulsar('Reanudar');
    expect(nucleo.seguir).toHaveBeenCalledOnce();
  });

  it('ofrece continuar o finalizar una sesión interrumpida', async () => {
    await verSesion();
    sesion.set({ ...SIN_SESION, situacion: 'interrumpida', trabajado_s: 65 });
    await pantalla.whenStable();
    expect(texto('.estado')).toBe('Sesión interrumpida');
    expect(texto('.tiempo')).toBe('1:05');
    await pulsar('Continuar');
    expect(nucleo.seguir).toHaveBeenCalledOnce();
    expect(boton('Finalizar')).toBeDefined();
  });

  it('la chincheta se pone y se quita', async () => {
    const chincheta = () => elemento().querySelector<HTMLButtonElement>('.chincheta')!;
    for (const puesta of ['true', 'false']) {
      chincheta().click();
      await pantalla.whenStable();
      expect(chincheta().getAttribute('aria-pressed')).toBe(puesta);
    }
    expect(nucleo.fijar.mock.calls).toEqual([[true], [false]]);
  });

  it('sin proyecto ofrece elegirlo en la ventana principal', async () => {
    await verSesion();
    expect(texto('.proyecto')).toBe('Elegir proyecto');
    elemento().querySelector<HTMLButtonElement>('button.proyecto')!.click();
    await pantalla.whenStable();
    expect(nucleo.abrirPrincipal).toHaveBeenCalledOnce();
  });

  it('se abre la aplicación por el inicio y se quita con sus botones', async () => {
    const porNombre = (nombre: string) =>
      elemento().querySelector<HTMLButtonElement>(`[aria-label='${nombre}']`)!;
    porNombre('Abrir la aplicación por el inicio').click();
    await pantalla.whenStable();
    expect(nucleo.abrirInicio).toHaveBeenCalledOnce();
    expect(sonido.tocar).toHaveBeenLastCalledWith('abrir', 0);
    porNombre('Quitar el widget').click();
    await pantalla.whenStable();
    expect(nucleo.quitarWidget).toHaveBeenCalledOnce();
    expect(sonido.tocar).toHaveBeenLastCalledWith('cerrar', 0);
  });

  it('desaparece cuando lo están quitando y vuelve si se pide otra vez', async () => {
    const fuera = () => elemento().querySelector('main')!.classList.contains('fuera');
    expect(fuera()).toBe(false);
    nucleo.conWidget.set(false);
    await pantalla.whenStable();
    expect(fuera()).toBe(true);
    nucleo.conWidget.set(true);
    await pantalla.whenStable();
    expect(fuera()).toBe(false);
  });

  it('silencia todo de una vez, desde la cabecera de las dos vistas', async () => {
    const enCabecera = () =>
      elemento().querySelectorAll('header [aria-label="Silenciar la aplicación y el widget"]')
        .length;
    expect(enCabecera()).toBe(1);
    await verSesion();
    expect(enCabecera()).toBe(1);
    const boton = (nombre: string) =>
      elemento().querySelector<HTMLElement>(`[aria-label="${nombre}"]`)!;
    boton('Silenciar la aplicación y el widget').click();
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ silencio: true });
    preferencias.actuales.set({ ...EN_SILENCIO, silencio: true });
    await pantalla.whenStable();
    boton('Quitar el silencio').click();
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ silencio: false });
    preferencias.actuales.set(EN_SILENCIO);
  });

  it('cambia de tamaño con Ctrl y +', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '+', ctrlKey: true }));
    await pantalla.whenStable();
    expect(preferencias.cambiar).toHaveBeenCalledWith({ zoom_widget: 110 });
  });

  it('avisa al núcleo de que se ha pulsado, para que la sesión se pause', () => {
    nucleo.usarWidget.mockResolvedValue();
    elemento().dispatchEvent(new Event('pointerdown'));
    expect(nucleo.usarWidget).toHaveBeenCalledOnce();
  });

  it('al cumplir la meta deja elegir y no hace caso a las teclas que venían', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    sesion.set({ ...SIN_SESION, situacion: 'en_pausa', pausa: 'manual', cumplida: true });
    await pantalla.whenStable();
    expect(texto('[role=alert]')).toContain('Meta cumplida');
    const tecla = () => {
      const suceso = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
      document.dispatchEvent(suceso);
      return suceso.defaultPrevented;
    };
    vi.advanceTimersByTime(1_400);
    expect(tecla()).toBe(true);
    // Mientras se siga tecleando, sigue sin hacer caso.
    vi.advanceTimersByTime(700);
    expect(tecla()).toBe(true);
    vi.advanceTimersByTime(900);
    expect(tecla()).toBe(false);
    vi.useRealTimers();
    await pulsar('Seguir');
    expect(nucleo.seguir).toHaveBeenCalledOnce();
  });

  it('avisa si el núcleo falla y deja volver a intentarlo', async () => {
    await verSesion();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    nucleo.iniciar.mockRejectedValueOnce('No se puede escuchar');
    await pulsar('Iniciar');
    expect(texto('[role=alert]')).toBe('No se puede escuchar');
    expect(boton('Iniciar').disabled).toBe(false);
  });

  it('avisa si no se han podido guardar las palabras', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'activa', fallo_al_guardar: true });
    await pantalla.whenStable();
    expect(texto('[role=alert]')).toContain('No se ha podido guardar');
  });

  it('hace sonar la meta cumplida, salvo si ya ha sonado una alarma', async () => {
    const [celebrar] = nucleo.alPremiar.mock.calls[0];
    celebrar({ en_silencio: true, ventana: 'widget' });
    celebrar({ en_silencio: false, ventana: 'widget' });
    await pantalla.whenStable();
    expect(sonido.tocar.mock.calls).toEqual([['premio']]);
  });

  it('bloqueado no se puede arrastrar, y con opacidad deja ver lo de detrás', async () => {
    const arrastre = vi.fn();
    document.addEventListener('mousedown', arrastre);
    const placa = elemento().querySelector('main')!;
    const empezar = () => placa.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    empezar();
    expect(arrastre).toHaveBeenCalledOnce();
    const opacidades = () =>
      ['--opacidad', '--opacidad-encima'].map((cual) => placa.style.getPropertyValue(cual));
    expect(opacidades()).toEqual(['1', '1']);

    preferencias.actuales.set({ ...EN_SILENCIO, bloquear_widget: true, opacidad_widget: 60 });
    await pantalla.whenStable();
    empezar();
    expect(arrastre).toHaveBeenCalledOnce();
    // Con el ratón encima no cambia hasta que se pide.
    expect(opacidades()).toEqual(['0.6', '0.6']);
    preferencias.actuales.set({
      ...EN_SILENCIO,
      opacidad_widget: 60,
      cambiar_opacidad_encima: true,
      opacidad_widget_encima: 95,
    });
    await pantalla.whenStable();
    expect(opacidades()).toEqual(['0.6', '0.95']);

    document.removeEventListener('mousedown', arrastre);
    preferencias.actuales.set(EN_SILENCIO);
  });
});
