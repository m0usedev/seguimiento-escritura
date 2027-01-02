import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Edicion, NucleoService, Recompensa, SIN_SESION, VistaSesion } from '../nucleo.service';
import { EN_SILENCIO, PreferenciasService } from '../preferencias.service';
import { SonidoService } from '../sonido.service';
import type { Mocked } from 'vitest';
import {
  Aplicacion,
  Borrado,
  Campo,
  DatosService,
  DetalleSesion,
  FichaSesion,
  Plantilla,
  Proyecto,
} from './datos.service';
import { ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { Objetivo } from '../objetivos/tipos';
import { opcionesNormales } from './formularios';
import { PanelService } from './panel/panel.service';
import { SIN_FILTROS } from './panel/tipos';
import { Principal } from './principal';

describe('Principal', () => {
  const novela: Proyecto = {
    id: 1,
    nombre: 'Novela',
    color: '#1f6f5c',
    archivado: false,
    palabras_iniciales: 100,
    total: 1100,
    etiquetas: [3],
  };
  const obsidian: Aplicacion = {
    id: 5,
    nombre: 'Obsidian',
    ejecutable: 'Obsidian.exe',
    papel: 'escritura',
  };

  const mananas: Plantilla = {
    id: 7,
    nombre: 'Mañanas',
    proyecto_id: null,
    origen_id: null,
    ...opcionesNormales([5]),
    sonido: 'Alarm01',
    meta_minutos: 30,
    meta_palabras: 500,
  };
  /** La copia que tiene la novela. */
  const suya: Plantilla = { ...mananas, id: 8, proyecto_id: 1, origen_id: 7 };
  const ficha: FichaSesion = {
    id: 9,
    proyecto_id: 1,
    proyecto: 'Novela',
    color: '#1f6f5c',
    plantilla: 'Mañanas',
    inicio: 1_798_102_800,
    fin: 1_798_105_700,
    trabajado_s: 2560,
    pausa_s: 340,
    salidas: 1,
    escritas: 620,
    borradas: 20,
    modificadas: 0,
    pegadas: 0,
    ajuste: 0,
    avance: 600,
    meta_minutos: 30,
    meta_palabras: 1000,
    meta_principal: 'palabras',
    meta_tiempo_en: 1_798_104_600,
    meta_palabras_en: null,
    nota: 'Capítulo 3',
    etiquetas: [3],
    campos: [],
  };
  /** Un campo propio que solo sale con la etiqueta 4. */
  const paginas: Campo = {
    id: 12,
    proyecto_id: 1,
    nombre: 'Páginas',
    etiquetas: [4],
    total: 410,
    por_etiqueta: [
      { nombre: 'borrador-1', total: 200 },
      { nombre: 'borrador-2', total: 210 },
    ],
    resto: 0,
  };

  const detalle: DetalleSesion = {
    pausas: [
      { inicio: ficha.inicio, fin: ficha.inicio + 340, origen: 'salida', motivo: 'llamada' },
    ],
    salidas: [{ inicio: ficha.inicio, fin: ficha.inicio + 300, programa: 'WhatsApp' }],
    bloques: [
      { inicio: ficha.inicio, fin: ficha.inicio + 300, trabajando: false, nombre: 'WhatsApp' },
      {
        inicio: ficha.inicio + 300,
        fin: ficha.inicio + 340,
        trabajando: false,
        nombre: '@bloqueo',
      },
      {
        inicio: ficha.inicio + 340,
        fin: ficha.inicio + 2900,
        trabajando: true,
        nombre: 'Obsidian',
      },
    ],
    reparto: [
      { nombre: 'Obsidian', trabajando: true, segundos: 2560 },
      { nombre: 'WhatsApp', trabajando: false, segundos: 300 },
      { nombre: '@bloqueo', trabajando: false, segundos: 40 },
    ],
    aplicaciones: [{ aplicacion: null, avance: 600 }],
    total: 900,
  };

  /** Un objetivo con la cuota a medias. */
  const diario = {
    id: 4,
    nombre: 'Diario',
    archivado: false,
    medida: 'avance',
    campo: null,
    nombre_campo: null,
    situacion: { estado: 'al_dia', hoy_toca: true, cuota: { cantidad: 500, hecho: 380 } },
  } as unknown as Objetivo;

  const sesion = signal<VistaSesion>(SIN_SESION);
  const nucleo = {
    sesion,
    conectar: vi.fn(),
    alPremiar: vi.fn<(celebrar: (recompensa: Recompensa) => void) => Promise<void>>(),
    alPedirInicio: vi.fn<(ir: () => void) => Promise<void>>(),
    alPedirEdicion: vi.fn<(recoger: () => void) => Promise<void>>(),
    conWidget: signal(false),
    seguirWidget: vi.fn(),
    mostrarWidget: vi.fn(),
    quitarWidget: vi.fn(),
    elegirProyecto: vi.fn(),
    recogerEdicion: vi.fn<() => Promise<Edicion | null>>(),
    iniciar: vi.fn(),
    pausar: vi.fn(),
    seguir: vi.fn(),
    abrirResumen: vi.fn(),
    ofuscar: vi.fn(),
    mostrarLogros: vi.fn(),
  };
  const delWidget = { paraElegir: vi.fn(), elegir: vi.fn(), alCambiar: vi.fn() };
  const preferencias = { actuales: signal(EN_SILENCIO), cambiar: vi.fn() };
  const sonido = { tocar: vi.fn(), probar: vi.fn() };
  /** Un doble por cada función del servicio, para no repetir la lista. */
  const datos = Object.fromEntries(
    Object.getOwnPropertyNames(DatosService.prototype).map((nombre) => [nombre, vi.fn()]),
  ) as unknown as Mocked<DatosService>;
  const panel = Object.fromEntries(
    Object.getOwnPropertyNames(PanelService.prototype).map((nombre) => [nombre, vi.fn()]),
  ) as unknown as Mocked<PanelService>;
  let pantalla: ComponentFixture<Principal>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  /**
   * Un botón por su texto o por el nombre que lee el lector de pantalla. Los diálogos y los
   * avisos están fuera del componente, y la pestaña que no se ve sigue en la página.
   */
  const boton = (texto: string) =>
    [...document.querySelectorAll('button')].find(
      (b) =>
        !b.closest('[hidden]') &&
        (b.textContent!.trim() === texto || b.getAttribute('aria-label') === texto),
    )!;
  /** Espera a que terminen las peticiones encadenadas y se pinte el resultado. */
  const esperar = async () => {
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
  };
  const pulsar = async (texto: string) => {
    boton(texto).click();
    await esperar();
  };
  const rellenar = (nombre: string, valor: string) => {
    elemento().querySelector<HTMLInputElement>(`[name=${nombre}]`)!.value = valor;
  };

  /** El buscador de etiquetas que se ve. */
  const buscador = () => elemento().querySelector<HTMLInputElement>('[role=combobox]')!;
  const opciones = () =>
    [...elemento().querySelectorAll('[role=option]')].map((opcion) => opcion.textContent!.trim());
  const buscarEtiqueta = async (texto: string) => {
    buscador().focus();
    buscador().value = texto;
    buscador().dispatchEvent(new Event('input', { bubbles: true }));
    await esperar();
  };
  const teclaEnBuscador = async (key: string) => {
    buscador().dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
    await esperar();
  };
  const elegirEtiqueta = async (nombre: string) => {
    await buscarEtiqueta(nombre);
    await teclaEnBuscador('Enter');
  };

  /** Un botón de la barra lateral. */
  const irA = async (apartado: string) => {
    elemento().querySelector<HTMLElement>(`[data-apartado=${apartado}]`)!.click();
    await esperar();
  };
  const terminada: VistaSesion = {
    ...SIN_SESION,
    situacion: 'resumen',
    numero: 9,
    proyecto: { id: 1, nombre: 'Novela', color: '#1f6f5c' },
  };

  beforeAll(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  beforeEach(async () => {
    vi.resetAllMocks();
    document.documentElement.classList.add('quieto');
    sesion.set(SIN_SESION);
    datos.alGuardar.mockResolvedValue(vi.fn());
    panel.filtros.mockResolvedValue(SIN_FILTROS);
    panel.fechas.mockResolvedValue({ periodo: 'ultimos30', desde: null, hasta: null });
    panel.graficas.mockResolvedValue([]);
    panel.calendarios.mockResolvedValue([]);
    datos.logros.mockResolvedValue([]);
    datos.proyectos.mockResolvedValue([novela]);
    datos.aplicaciones.mockResolvedValue([obsidian]);
    datos.programasAbiertos.mockResolvedValue([
      { nombre: 'Obsidian', ejecutable: 'OBSIDIAN.EXE' },
      { nombre: 'Bloc de notas', ejecutable: 'Notepad.exe' },
    ]);
    datos.plantillas.mockResolvedValue([mananas]);
    datos.etiquetas.mockResolvedValue([{ id: 3, nombre: 'borrador', proyecto_id: null }]);
    datos.campos.mockResolvedValue([]);
    datos.sonidos.mockResolvedValue([
      { archivo: 'Alarm01', nombre: 'Alarma 1' },
      { archivo: 'tada', nombre: 'Fanfarria' },
    ]);
    datos.guardaProgramas.mockResolvedValue(true);
    datos.guardaWebs.mockResolvedValue(false);
    datos.lugarWidget.mockResolvedValue({
      cuadro: 'arriba_izquierda',
      monitor: null,
      monitores: [
        { id: 'A', principal: true, x: 0, y: 0, ancho: 2560, alto: 1440 },
        { id: 'B', principal: false, x: 2560, y: 300, ancho: 1920, alto: 1080 },
      ],
    });
    datos.alCambiarMonitores.mockResolvedValue(vi.fn());
    datos.arrancaConWindows.mockResolvedValue(false);
    datos.historial.mockResolvedValue([ficha]);
    datos.ficha.mockResolvedValue(ficha);
    datos.detalle.mockResolvedValue(detalle);
    datos.papelera.mockResolvedValue([]);
    datos.compartidas.mockResolvedValue([]);
    delWidget.paraElegir.mockResolvedValue([]);
    delWidget.alCambiar.mockResolvedValue(vi.fn());
    datos.objetivos.mockResolvedValue([]);
    datos.objetivosDeSesion.mockResolvedValue([]);
    nucleo.recogerEdicion.mockResolvedValue(null);
    datos.copias.mockResolvedValue({ carpeta: 'D:\\copias', ultima: '2026-12-24', fallo: null });
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: nucleo },
        { provide: DatosService, useValue: datos },
        { provide: PanelService, useValue: panel },
        { provide: ObjetivosDelWidget, useValue: delWidget },
        { provide: PreferenciasService, useValue: preferencias },
        { provide: SonidoService, useValue: sonido },
      ],
    });
    pantalla = TestBed.createComponent(Principal);
    await esperar();
    // Se abre por el panel, que tiene sus propias pruebas.
    expect(elemento().querySelector('app-panel')).not.toBeNull();
    await irA('sesiones');
  });

  it('enseña los proyectos con su total y sus etiquetas', async () => {
    await irA('proyectos');
    expect(elemento().textContent).toContain('Etiquetas: borrador');
    expect(elemento().textContent).toContain('Novela');
    expect(elemento().textContent).toContain('1.100');
  });

  it('crea un proyecto con lo que se ha rellenado', async () => {
    await irA('proyectos');
    await pulsar('Nuevo proyecto');
    rellenar('nombre', 'Cuentos');
    rellenar('iniciales', '250');
    await pulsar('Guardar proyecto');
    // Las plantillas se eligen: ninguna sale puesta.
    expect(datos.crearProyecto).toHaveBeenCalledWith(
      { nombre: 'Cuentos', color: '#0f766e', palabras_iniciales: 250, etiquetas: [] },
      [],
    );
    expect(elemento().querySelector('input[name=iniciales]')).toBeNull();
  });

  it('elige las plantillas de un proyecto nuevo con el buscador', async () => {
    datos.plantillas.mockResolvedValue([mananas, { ...mananas, id: 9, nombre: 'Tardes' }, suya]);
    await irA('proyectos');
    await pulsar('Nuevo proyecto');
    rellenar('nombre', 'Cuentos');
    const buscador = [...elemento().querySelectorAll<HTMLInputElement>('[role=combobox]')].at(-1)!;
    buscador.value = 'tard';
    buscador.dispatchEvent(new Event('input'));
    await esperar();
    // Solo las generales, y sin ofrecer crear una.
    const opciones = [...elemento().querySelectorAll('[role=option]')];
    expect(opciones.map((o) => o.textContent!.trim())).toEqual(['Tardes']);
    buscador.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await esperar();
    await pulsar('Guardar proyecto');
    expect(datos.crearProyecto.mock.calls[0][1]).toEqual([9]);
  });

  it('cambia de proyecto en la barra, pero no con una sesión abierta', async () => {
    const proyectos = [
      { id: 1, nombre: 'Novela', color: '#1f6f5c' },
      { id: 2, nombre: 'Relatos', color: '#ea580c' },
    ];
    sesion.set({ ...SIN_SESION, proyecto: proyectos[0], proyectos });
    await esperar();
    const campo = () =>
      elemento().querySelector<HTMLSelectElement>('app-barra-sesion select.proyecto');
    expect(campo()!.value).toBe('1');
    campo()!.value = '2';
    campo()!.dispatchEvent(new Event('change'));
    await esperar();
    expect(nucleo.elegirProyecto).toHaveBeenCalledWith(2);
    sesion.set({ ...SIN_SESION, situacion: 'activa', proyecto: proyectos[1], proyectos });
    await esperar();
    expect(campo()).toBeNull();
    expect(elemento().querySelector('app-barra-sesion')!.textContent).toContain('Relatos');
  });

  it('conserva el formulario y explica el fallo si no se puede guardar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    datos.crearProyecto.mockRejectedValueOnce('Ya existe');
    await irA('proyectos');
    await pulsar('Nuevo proyecto');
    rellenar('nombre', 'Novela');
    await pulsar('Guardar proyecto');
    expect(elemento().querySelector('[role=alert]')!.textContent).toContain('Ya existe');
    expect(elemento().querySelector('form')).not.toBeNull();
  });

  it('resta palabras a mano en un día', async () => {
    await irA('proyectos');
    await pulsar('Añadir a mano');
    rellenar('dia', '2026-12-20');
    rellenar('palabras', '-50');
    await pulsar('Guardar palabras');
    expect(datos.anadirAMano).toHaveBeenCalledWith(1, '2026-12-20', -50);
  });

  it('cambia el proyecto de las próximas sesiones', async () => {
    sesion.set({ ...SIN_SESION, proyecto: null });
    await irA('proyectos');
    await pulsar('Usar este');
    expect(nucleo.elegirProyecto).toHaveBeenCalledWith(1);
  });

  it('durante una sesión no deja cambiar de proyecto', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'en_pausa' });
    await irA('proyectos');
    expect(boton('Usar este').disabled).toBe(true);
    expect(boton('Archivar').disabled).toBe(true);
    expect(elemento().textContent).toContain('Hay una sesión sin finalizar');
  });

  it('ofrece los programas abiertos que aún no están y los añade', async () => {
    await irA('ajustes');
    expect(elemento().querySelectorAll('.programa').length).toBe(1);
    await pulsar('Añadir');
    expect(datos.anadirAplicacion).toHaveBeenCalledWith(
      { nombre: 'Bloc de notas', ejecutable: 'Notepad.exe' },
      'escritura',
    );
  });

  it('pide confirmación antes de quitar una aplicación', async () => {
    await irA('ajustes');
    await pulsar('Quitar');
    expect(datos.quitarAplicacion).not.toHaveBeenCalled();
    await pulsar('Quitar aplicación');
    expect(datos.quitarAplicacion).toHaveBeenCalledWith(5);
  });

  it('no cambia la carpeta de copias si se cancela', async () => {
    await irA('ajustes');
    expect(elemento().textContent).toContain('24/12/2026');

    datos.elegirCarpeta.mockResolvedValueOnce(null);
    await pulsar('Cambiar carpeta');
    expect(datos.cambiarCarpetaCopias).not.toHaveBeenCalled();

    datos.elegirCarpeta.mockResolvedValueOnce('E:\\otra');
    await pulsar('Cambiar carpeta');
    expect(datos.cambiarCarpetaCopias).toHaveBeenCalledWith('E:\\otra');
  });

  it('crea una plantilla con todo lo que se ha rellenado', async () => {
    await pulsar('Plantillas');
    expect(elemento().textContent).toContain('30 min · 500 palabras · En ningún proyecto');
    await pulsar('Nueva plantilla');
    rellenar('nombre', 'Tardes');
    rellenar('meta_palabras', '200');
    elemento().querySelector<HTMLInputElement>('[name=alarma_tiempo]')!.checked = false;
    await elegirEtiqueta('borrador');
    await pulsar('Guardar plantilla');
    const tardes = {
      nombre: 'Tardes',
      proyecto_id: null,
      ...opcionesNormales([5]),
      etiquetas: [3],
      meta_palabras: 200,
      alarma_tiempo: false,
      sonido: 'Alarm01',
      sonido_palabras: 'tada',
    };
    // No llega a ningún proyecto: se asigna en cada uno.
    expect(datos.guardarGeneral).toHaveBeenCalledWith(null, tardes, []);
  });

  it('deja oír por separado el sonido de cada meta', async () => {
    await pulsar('Plantillas');
    await pulsar('Nueva plantilla');
    for (const boton of elemento().querySelectorAll<HTMLButtonElement>('.sonido button')) {
      boton.click();
    }
    await esperar();
    expect(datos.probarSonido.mock.calls).toEqual([
      ['Alarm01', 70],
      ['tada', 70],
    ]);
  });

  it('duplica una plantilla sin tocar la original', async () => {
    await pulsar('Plantillas');
    await pulsar('Duplicar');
    await pulsar('Guardar plantilla');
    const [numero, copia] = datos.guardarGeneral.mock.calls[0];
    expect(numero).toBeNull();
    expect(copia.nombre).toBe('Copia de Mañanas');
    expect(copia.meta_minutos).toBe(30);
  });

  it('al guardar una general pregunta si llega a los proyectos que la tienen', async () => {
    datos.plantillas.mockResolvedValue([mananas, suya]);
    await pulsar('Plantillas');
    await pulsar('Editar');
    rellenar('meta_palabras', '600');
    await pulsar('Guardar plantilla');
    expect(datos.guardarGeneral).not.toHaveBeenCalled();
    const dialogo = () => document.querySelector('[role=alertdialog]');
    expect(dialogo()!.textContent).toContain(
      '«Mañanas» también está en Novela. Has cambiado: meta de palabras.',
    );
    // Al cancelar en el diálogo, lo rellenado sigue ahí.
    const cancelar = [...dialogo()!.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Cancelar'),
    )!;
    cancelar.click();
    await esperar();
    expect(dialogo()).toBeNull();
    expect(elemento().querySelector<HTMLInputElement>('[name=meta_palabras]')!.value).toBe('600');
    await pulsar('Guardar plantilla');
    await pulsar('Aplicar a los proyectos');
    const [id, ficha, proyectos] = datos.guardarGeneral.mock.calls[0];
    expect([id, ficha.meta_palabras, proyectos]).toEqual([7, 600, [1]]);

    await pulsar('Editar');
    rellenar('nombre', 'Tardes');
    await pulsar('Guardar plantilla');
    await pulsar('Solo en la general');
    expect(datos.guardarGeneral.mock.calls[1][2]).toEqual([]);
    // Sin cambios no hay nada que preguntar.
    await pulsar('Editar');
    await pulsar('Guardar plantilla');
    expect(datos.guardarGeneral).toHaveBeenCalledTimes(3);
  });

  it('un proyecto ajusta su plantilla, la quita y añade otra', async () => {
    const tardes = { ...mananas, id: 9, nombre: 'Tardes' };
    datos.plantillas.mockResolvedValue([mananas, suya, tardes]);
    await irA('proyectos');
    await pulsar('Plantillas');
    const lista = () => elemento().querySelector('app-plantillas-proyecto')!;
    expect(lista().textContent).toContain('30 min · 500 palabras · De una general');
    // Solo ofrece las que no tiene.
    expect([...lista().querySelectorAll('option')].map((o) => o.textContent!.trim())).toEqual([
      'Tardes',
    ]);
    await pulsar('Añadir plantilla');
    expect(datos.anadirPlantilla).toHaveBeenCalledWith(1, 9);

    lista().querySelector<HTMLButtonElement>('li [data-sonido=abrir]')!.click();
    await esperar();
    rellenar('meta_palabras', '800');
    await pulsar('Guardar plantilla');
    // Va directa a la suya, sin preguntar ni tocar la general.
    const [id, ficha] = datos.guardarPlantilla.mock.calls[0];
    expect([id, ficha.proyecto_id, ficha.meta_palabras]).toEqual([8, 1, 800]);
    expect(datos.guardarGeneral).not.toHaveBeenCalled();

    await pulsar('Quitar');
    expect(datos.borrar).toHaveBeenCalledWith('plantilla', 8);
  });

  it('crea una plantilla solo para un proyecto', async () => {
    await irA('proyectos');
    await pulsar('Plantillas');
    await pulsar('Crear solo para este proyecto');
    rellenar('nombre', 'Diálogos');
    await pulsar('Guardar plantilla');
    const [id, ficha] = datos.guardarPlantilla.mock.calls[0];
    expect([id, ficha.nombre, ficha.proyecto_id]).toEqual([null, 'Diálogos', 1]);
  });

  it('para empezar solo ofrece las plantillas del proyecto elegido', async () => {
    const plantillas = [{ id: 8, nombre: 'Mañanas' }];
    const proyecto = { id: 1, nombre: 'Novela', color: '#1f6f5c' };
    sesion.set({ ...SIN_SESION, proyecto, plantillas, plantilla: plantillas[0] });
    await esperar();
    const opciones = elemento().querySelectorAll('app-barra-sesion option');
    expect([...opciones].map((o) => o.textContent!.trim())).toEqual(['Sin plantilla', 'Mañanas']);
  });

  it('inicia a mano con el proyecto y las opciones elegidas', async () => {
    sesion.set({ ...SIN_SESION, proyecto: { id: 1, nombre: 'Novela', color: '#1f6f5c' } });
    await esperar();
    await pulsar('Configurar a mano');
    rellenar('meta_minutos', '25');
    rellenar('margen', '10');
    await pulsar('Iniciar sesión');
    const [proyecto, opciones] = datos.iniciarAMano.mock.calls[0];
    expect(proyecto).toBe(1);
    expect(opciones.meta_minutos).toBe(25);
    expect(opciones.margen_salida_s).toBe(10);
    expect(opciones.aplicaciones).toEqual([5]);
  });

  it('en pausa deja anotar el motivo', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'en_pausa', pausa: 'manual', trabajado_s: 65 });
    await esperar();
    expect(elemento().textContent).toContain('1:05');
    rellenar('motivo', 'café');
    await pulsar('Guardar motivo');
    expect(datos.anotarMotivo).toHaveBeenCalledWith('café');
    expect(elemento().textContent).toContain('Motivo guardado');
  });

  it('abre el resumen esté donde esté y añade la nota y el total', async () => {
    await irA('ajustes');
    sesion.set(terminada);
    await esperar();
    expect(elemento().textContent).toContain('30:00 + 12:40');
    expect(elemento().textContent).toContain('no alcanzada');
    expect(elemento().textContent).toMatch(/WhatsApp\s*5:00 · 10 %/);
    expect(elemento().textContent).toContain('el proyecto lleva 900');
    expect(elemento().querySelector('[name=fin]')).toBeNull();
    rellenar('nota', 'Fin del capítulo');
    rellenar('total', '1120');
    await pulsar('Guardar y cerrar');
    expect(datos.cerrarResumen).toHaveBeenCalledWith({
      nota: 'Fin del capítulo',
      etiquetas: [3],
      total: 1120,
      campos: [],
    });
  });

  it('«Seguir escribiendo» guarda la nota antes de reabrir la sesión', async () => {
    sesion.set(terminada);
    await esperar();
    rellenar('nota', 'A medias');
    rellenar('total', '1120');
    await pulsar('Seguir escribiendo');
    expect(datos.editarSesion).toHaveBeenCalledWith(9, 1, {
      nota: 'A medias',
      etiquetas: [3],
      total: null,
      campos: [],
    });
    expect(nucleo.seguir).toHaveBeenCalledOnce();
    expect(datos.cerrarResumen).not.toHaveBeenCalled();
  });

  it('en una interrumpida pide primero la hora, con la última señal puesta', async () => {
    sesion.set({ ...terminada, fin: ficha.fin, fin_editable: true });
    await esperar();
    expect(elemento().querySelector('app-recuento')).toBeNull();
    await pulsar('Guardar sesión');
    expect(datos.confirmarFin).toHaveBeenCalledWith(ficha.fin);
    sesion.set(terminada);
    await esperar();
    expect(elemento().querySelector('app-recuento')).not.toBeNull();
  });

  it('una plantilla borrada va a la papelera y se puede deshacer', async () => {
    await pulsar('Plantillas');
    datos.plantillas.mockResolvedValue([]);
    await pulsar('Borrar');
    expect(datos.borrar).toHaveBeenCalledWith('plantilla', 7);
    expect(boton('Duplicar')).toBeUndefined();
    datos.plantillas.mockResolvedValue([mananas]);
    await pulsar('Deshacer');
    expect(datos.recuperar).toHaveBeenCalledWith('plantilla', 7);
    expect(boton('Duplicar')).toBeDefined();
  });

  it('una sesión y un proyecto se borran sin preguntar y con «Deshacer»', async () => {
    await pulsar('Borrar');
    expect(datos.borrar).toHaveBeenLastCalledWith('sesion', 9);
    expect(boton('Deshacer')).toBeDefined();
    await irA('proyectos');
    await pulsar('Borrar');
    expect(datos.borrar).toHaveBeenLastCalledWith('proyecto', 1);
    expect(document.body.textContent).toContain('Proyecto en la papelera');
  });

  it('si no se puede borrar lo explica y no ofrece deshacerlo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    datos.borrar.mockRejectedValueOnce('Hay una sesión');
    await irA('proyectos');
    await pulsar('Borrar');
    expect(elemento().querySelector('[role=alert]')!.textContent).toContain('Hay una sesión');
    expect(datos.proyectos).toHaveBeenCalled();
    expect(elemento().textContent).toContain('Novela');
  });

  it('la papelera dice qué hay, hasta cuándo, y pide confirmación para eliminar', async () => {
    const manana = Math.floor(Date.now() / 1000) + 86_400;
    const borrado: Borrado = {
      tipo: 'proyecto',
      id: 1,
      nombre: 'Novela',
      color: '#1f6f5c',
      proyecto: null,
      borrado_en: manana - 5 * 86_400,
      caduca_en: manana,
      inicio: null,
      palabras: 1100,
      sesiones: 1,
    };
    datos.papelera.mockResolvedValue([borrado]);
    await irA('papelera');
    const texto = elemento().textContent!;
    expect(texto).toContain('Proyecto · 1 sesión · 1.100 palabras');
    expect(texto).toContain('se elimina para siempre a los 5 días');
    expect(texto).toMatch(/Se elimina el \d\d\/\d\d\/\d{4}/);

    await pulsar('Eliminar');
    expect(datos.eliminar).not.toHaveBeenCalled();
    await pulsar('Cancelar');
    await pulsar('Recuperar');
    expect(datos.recuperar).toHaveBeenCalledWith('proyecto', 1);

    await pulsar('Vaciar papelera');
    expect(datos.vaciarPapelera).not.toHaveBeenCalled();
    const [, confirmar] = [...document.querySelectorAll('button')].filter(
      (b) => b.textContent!.trim() === 'Vaciar papelera',
    );
    datos.papelera.mockResolvedValue([]);
    datos.compartidas.mockResolvedValue([]);
    confirmar.click();
    await esperar();
    expect(datos.vaciarPapelera).toHaveBeenCalledOnce();
    expect(elemento().textContent).toContain('Aquí aparecerá lo que borres');
  });

  it('un campo propio sale en el resumen al marcar su etiqueta y se apunta', async () => {
    datos.etiquetas.mockResolvedValue([
      { id: 3, nombre: 'esquema', proyecto_id: null },
      { id: 4, nombre: 'borrador-1', proyecto_id: 1 },
    ]);
    const deOtro = { ...paginas, id: 13, proyecto_id: 2, etiquetas: [] };
    datos.campos.mockResolvedValue([paginas, deOtro]);
    sesion.set(terminada);
    await esperar();
    expect(elemento().querySelector('[name^=campo_]')).toBeNull();
    await elegirEtiqueta('borrador-1');
    expect(elemento().querySelectorAll('[name^=campo_]').length).toBe(1);
    rellenar('campo_12', '6');
    await pulsar('Guardar y cerrar');
    const [cierre] = datos.cerrarResumen.mock.calls[0];
    expect(cierre.campos).toEqual([{ campo: 12, valor: 6 }]);
    // El orden de las etiquetas no importa.
    expect(new Set(cierre.etiquetas)).toEqual(new Set([3, 4]));
  });

  it('en el historial se ve lo apuntado y se avisa si va a perderse', async () => {
    const relatos = { ...novela, id: 2, nombre: 'Relatos' };
    datos.proyectos.mockResolvedValue([novela, relatos]);
    datos.campos.mockResolvedValue([paginas]);
    datos.historial.mockResolvedValue([{ ...ficha, campos: [{ campo: 12, valor: 6 }] }]);
    sesion.set({ ...SIN_SESION, situacion: 'activa' });
    await esperar();
    expect(elemento().textContent).toContain('Páginas: 6');

    // Ya está apuntado: sale aunque la sesión no tenga su etiqueta.
    await pulsar('Editar');
    expect(elemento().querySelector<HTMLInputElement>('[name=campo_12]')!.value).toBe('6');
    expect(elemento().querySelector('app-historial app-aviso')).toBeNull();
    const proyecto = elemento().querySelector<HTMLSelectElement>('[name=proyecto]')!;
    proyecto.value = '2';
    proyecto.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar();
    expect(elemento().querySelector('app-historial app-aviso')!.textContent).toContain(
      'es solo del otro proyecto: Páginas: 6.',
    );
    await pulsar('Guardar cambios');
    expect(datos.editarSesion.mock.calls[0][2].campos).toEqual([]);
  });

  it('un proyecto enseña los totales de sus campos y deja crearlos y borrarlos', async () => {
    datos.campos.mockResolvedValue([paginas]);
    await irA('proyectos');
    expect(elemento().textContent).toContain('borrador-1: 200 · borrador-2: 210 · total: 410');
    await pulsar('Campos');
    rellenar('nombre', 'Capítulos');
    await elegirEtiqueta('borrador');
    await pulsar('Añadir campo');
    expect(datos.crearCampo).toHaveBeenCalledWith(1, { nombre: 'Capítulos', etiquetas: [3] });
    elemento().querySelector<HTMLButtonElement>('app-campos-propios [data-sonido=quitar]')!.click();
    await esperar();
    expect(datos.borrar).toHaveBeenCalledWith('campo', 12);
  });

  it('el selector busca sin tildes, ordena por sitio y se maneja con el teclado', async () => {
    datos.etiquetas.mockResolvedValue([
      { id: 3, nombre: 'Edición', proyecto_id: null },
      { id: 4, nombre: 'edición final', proyecto_id: 1 },
      { id: 5, nombre: 'edición ajena', proyecto_id: 2 },
      { id: 6, nombre: 'esquema', proyecto_id: null },
    ]);
    await irA('proyectos');
    await pulsar('Campos');
    await buscarEtiqueta('edicion');
    // Primero la del proyecto. La de otro no sale, y no propone crear una que ya existe.
    expect(opciones()).toEqual(['edición final', 'Edición']);
    await teclaEnBuscador('ArrowDown');
    await teclaEnBuscador('Enter');
    const puestas = () =>
      [...elemento().querySelectorAll<HTMLInputElement>('[name=etiquetas]')].map((i) => i.value);
    expect(puestas()).toEqual(['3']);
    expect(datos.crearCampo).not.toHaveBeenCalled();
    expect(opciones()).toEqual(['edición final', 'esquema']);
    await teclaEnBuscador('Backspace');
    expect(puestas()).toEqual([]);
    await teclaEnBuscador('Escape');
    expect(opciones()).toEqual([]);
  });

  it('crea una etiqueta sin salir del campo, para ese proyecto o para todos', async () => {
    datos.crearEtiqueta.mockImplementation((nombre, proyecto_id) => {
      const todas = [{ id: 3, nombre: 'borrador', proyecto_id: null }];
      datos.etiquetas.mockResolvedValue([...todas, { id: 8, nombre, proyecto_id }]);
      return Promise.resolve(8);
    });
    await irA('proyectos');
    await pulsar('Campos');
    rellenar('nombre', 'Páginas');
    await buscarEtiqueta('borrador-2');
    expect(elemento().querySelector('[role=listbox]')!.textContent).toContain('Crear «borrador-2»');
    expect(opciones()).toEqual(['Solo para este proyecto', 'Para todos los proyectos']);
    await teclaEnBuscador('Enter');
    expect(datos.crearEtiqueta).toHaveBeenCalledWith('borrador-2', 1);
    expect(boton('Quitar borrador-2')).toBeDefined();
    await pulsar('Añadir campo');
    expect(datos.crearCampo).toHaveBeenCalledWith(1, { nombre: 'Páginas', etiquetas: [8] });
    // El formulario queda listo para otro campo.
    expect(boton('Quitar borrador-2')).toBeUndefined();
  });

  it('al cambiar de proyecto avisa de las etiquetas que son solo del otro', async () => {
    datos.proyectos.mockResolvedValue([novela, { ...novela, id: 2, nombre: 'Relatos' }]);
    datos.etiquetas.mockResolvedValue([
      { id: 3, nombre: 'esquema', proyecto_id: null },
      { id: 4, nombre: 'borrador-1', proyecto_id: 1 },
    ]);
    datos.historial.mockResolvedValue([{ ...ficha, etiquetas: [3, 4] }]);
    sesion.set({ ...SIN_SESION, situacion: 'activa' });
    await esperar();
    await pulsar('Editar');
    const proyecto = elemento().querySelector<HTMLSelectElement>('[name=proyecto]')!;
    proyecto.value = '2';
    proyecto.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar();
    expect(elemento().querySelector('app-historial app-aviso')!.textContent).toContain(
      'es solo del otro proyecto: borrador-1.',
    );
    await pulsar('Guardar cambios');
    expect(datos.editarSesion.mock.calls[0][2].etiquetas).toEqual([3]);
  });

  it('las etiquetas se agrupan por proyecto, se buscan y cambian de sitio', async () => {
    datos.etiquetas.mockResolvedValue([
      { id: 3, nombre: 'esquema', proyecto_id: null },
      { id: 4, nombre: 'borrador-1', proyecto_id: 1 },
    ]);
    await irA('proyectos');
    const lista = elemento().querySelector('app-etiquetas')!;
    const grupos = () => [...lista.querySelectorAll('h3')].map((h) => h.textContent!.trim());
    expect(grupos()).toEqual(['Generales', 'Novela']);
    const busqueda = lista.querySelector<HTMLInputElement>('[type=search]')!;
    busqueda.value = 'BORRA';
    busqueda.dispatchEvent(new Event('input', { bubbles: true }));
    await esperar();
    expect(grupos()).toEqual(['Novela']);
    lista.querySelector<HTMLButtonElement>('[data-sonido=abrir]')!.click();
    await esperar();
    lista.querySelector<HTMLSelectElement>('li [name=proyecto]')!.value = '';
    await pulsar('Guardar');
    expect(datos.editarEtiqueta).toHaveBeenCalledWith(4, 'borrador-1', null);
  });

  it('la bandera calla los logros de la sesión y los vuelve a enseñar', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'activa' });
    await esperar();
    await pulsar('No enseñar los logros de esta sesión');
    expect(nucleo.mostrarLogros).toHaveBeenLastCalledWith(false);
    sesion.set({ ...SIN_SESION, situacion: 'activa', logros: false });
    await esperar();
    await pulsar('Enseñar los logros de esta sesión');
    expect(nucleo.mostrarLogros).toHaveBeenLastCalledWith(true);
  });

  it('el ojo desenfoca los datos de la sesión y los vuelve a enseñar', async () => {
    expect(boton('Ofuscar los datos de la sesión')).toBeUndefined();
    sesion.set({ ...SIN_SESION, situacion: 'activa', meta_palabras: 500, avance: 100 });
    await esperar();
    expect(elemento().querySelector('.progreso')).not.toBeNull();
    await pulsar('Ofuscar los datos de la sesión');
    expect(nucleo.ofuscar).toHaveBeenLastCalledWith(true);
    sesion.update((antes) => ({ ...antes, ofuscada: true }));
    await esperar();
    expect(elemento().querySelectorAll('.dato.ofuscado').length).toBe(2);
    // La barra diría cuánto falta aunque estuviera desenfocada.
    expect(elemento().querySelector('.progreso')).toBeNull();
    expect(elemento().querySelector('.estado')!.closest('.ofuscado')).toBeNull();
    await pulsar('Enseñar los datos de la sesión');
    expect(nucleo.ofuscar).toHaveBeenLastCalledWith(false);
  });

  it('el botón del widget devuelve la ventana al inicio', async () => {
    await irA('ajustes');
    const [ir] = nucleo.alPedirInicio.mock.calls[0];
    ir();
    await esperar();
    expect(boton('Historial')).toBeDefined();
  });

  it('da la noticia de la meta cumplida si le toca a esta ventana', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'en_pausa', pausa: 'manual', cumplida: true });
    const [celebrar] = nucleo.alPremiar.mock.calls[0];
    celebrar({ en_silencio: false, ventana: 'principal' });
    await esperar();
    expect(sonido.tocar).toHaveBeenCalledWith('premio');
    expect(elemento().querySelector('app-barra-sesion.cumplida [role=alert]')).not.toBeNull();
    // Lo que se estaba tecleando en el otro programa no llega a ningún campo.
    const tecla = new KeyboardEvent('keydown', { key: 'a', cancelable: true });
    document.dispatchEvent(tecla);
    expect(tecla.defaultPrevented).toBe(true);
  });

  it('elige en qué cuadro de qué monitor aparece el widget', async () => {
    await irA('ajustes');
    const cuadro = (nombre: string) =>
      elemento().querySelector<HTMLInputElement>(`[aria-label="${nombre}"]`)!;
    // Sin elegir monitor, vale el principal.
    expect(cuadro('Monitor 1, arriba a la izquierda').checked).toBe(true);
    expect(cuadro('Monitor 2, arriba a la izquierda').checked).toBe(false);

    const antes = await datos.lugarWidget();
    datos.lugarWidget.mockResolvedValue({ ...antes, cuadro: 'abajo_derecha', monitor: 'B' });
    cuadro('Monitor 2, abajo a la derecha').click();
    await esperar();
    expect(datos.elegirLugarWidget).toHaveBeenLastCalledWith('abajo_derecha', 'B');
    expect(cuadro('Monitor 2, abajo a la derecha').checked).toBe(true);

    // Se desconecta ese monitor: el widget pasa al principal y se avisa.
    datos.lugarWidget.mockResolvedValue({
      cuadro: 'abajo_derecha',
      monitor: 'B',
      monitores: antes.monitores.slice(0, 1),
    });
    datos.alCambiarMonitores.mock.calls.at(-1)![0]();
    await esperar();
    expect(cuadro('Monitor 1, abajo a la derecha').checked).toBe(true);
    expect(elemento().textContent).toContain('El monitor elegido no está conectado');
  });

  it('elige qué objetivos enseña el widget', async () => {
    delWidget.paraElegir.mockResolvedValue([
      { id: 4, nombre: 'Diario', elegido: true },
      { id: 6, nombre: 'Novela', elegido: false },
    ]);
    await irA('ajustes');
    const casillas = elemento().querySelectorAll<HTMLInputElement>('[name=objetivo_del_widget]');
    casillas[1].click();
    await esperar();
    expect(delWidget.elegir).toHaveBeenCalledWith([4, 6]);
  });

  it('el resumen dice lo que falta hoy en sus objetivos', async () => {
    const con = (id: number, nombre: string, cuota: object | null) =>
      ({ ...diario, id, nombre, situacion: { ...diario.situacion, cuota } }) as Objetivo;
    datos.objetivosDeSesion.mockResolvedValue([
      diario,
      con(5, 'Novela', { cantidad: 100, hecho: 130 }),
      con(6, 'Sin plazo', null),
    ]);
    sesion.set(terminada);
    await esperar();
    await esperar();
    expect(datos.objetivosDeSesion).toHaveBeenCalledWith(9);
    const lineas = [...elemento().querySelectorAll('app-para-hoy li')].map((l) => l.textContent);
    expect(lineas).toEqual(['Diario: quedan 120 palabras para hoy', 'Novela: cuota de hoy hecha']);
  });

  it('el resumen enseña los logros sin abrir el detalle si estaban callados', async () => {
    datos.logros.mockResolvedValue([
      { tipo: 'hito', valor: 500, momento: 0, sesion: 9, proyecto: 'Novela', objetivo: null },
    ]);
    const aLaVista = async (enAjustes: boolean, enSesion: boolean) => {
      preferencias.actuales.set({ ...EN_SILENCIO, logros: enAjustes });
      sesion.set({ ...terminada, logros: enSesion });
      await esperar();
      await esperar();
      const listas = [...elemento().querySelectorAll('app-resumen app-lista-logros:has(ul)')];
      expect(listas).toHaveLength(1);
      expect(listas[0].textContent).toContain('Hito: 500 palabras');
      return !listas[0].closest('details');
    };
    expect(await aLaVista(true, true)).toBe(false);
    expect(await aLaVista(true, false)).toBe(true);
    expect(await aLaVista(false, true)).toBe(true);
    preferencias.actuales.set(EN_SILENCIO);
  });

  it('elige otra opacidad del widget para cuando se pasa el ratón', async () => {
    await irA('ajustes');
    const campo = (nombre: string) =>
      elemento().querySelector<HTMLInputElement>(`input[name="${nombre}"]`);
    expect(campo('opacidad_widget_encima')).toBeNull();
    campo('cambiar_opacidad_encima')!.click();
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ cambiar_opacidad_encima: true });
    preferencias.actuales.set({ ...EN_SILENCIO, cambiar_opacidad_encima: true });
    await esperar();
    const nivel = campo('opacidad_widget_encima')!;
    expect(nivel.value).toBe('100');
    nivel.value = '80';
    nivel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ opacidad_widget_encima: 80 });
    preferencias.actuales.set(EN_SILENCIO);
  });

  it('activa las webs y el arranque con Windows, que vienen apagados', async () => {
    await irA('ajustes');
    const interruptor = (nombre: string) =>
      elemento().querySelector<HTMLInputElement>(`input[name="${nombre}"]`)!;
    expect(interruptor('guardar_webs').checked).toBe(false);
    expect(elemento().textContent).toContain('Puede fallar: no funciona en todos los navegadores');
    interruptor('guardar_webs').click();
    await esperar();
    expect(datos.cambiarGuardarWebs).toHaveBeenLastCalledWith(true);

    expect(interruptor('arranque').checked).toBe(false);
    interruptor('arranque').click();
    await esperar();
    expect(datos.cambiarArranque).toHaveBeenLastCalledWith(true);
  });

  it('silencia todo de una vez', async () => {
    await pulsar('Silenciar');
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ silencio: true });
    preferencias.actuales.set({ ...EN_SILENCIO, silencio: true });
    await esperar();
    await pulsar('Quitar silencio');
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ silencio: false });
    preferencias.actuales.set(EN_SILENCIO);
  });

  it('muestra y oculta el widget', async () => {
    await pulsar('Mostrar widget');
    expect(nucleo.mostrarWidget).toHaveBeenCalledOnce();
    // Lo que diga el botón depende de si está abierto de verdad, no de lo que se pulsó.
    nucleo.conWidget.set(true);
    await esperar();
    await pulsar('Ocultar widget');
    expect(nucleo.quitarWidget).toHaveBeenCalledOnce();
    nucleo.conWidget.set(false);
  });

  it('suenan las casillas, los desplegables y las barras de nivel', async () => {
    await irA('ajustes');
    const campo = <T extends HTMLElement>(nombre: string) =>
      elemento().querySelector<T>(`[name=${nombre}]`)!;
    sonido.tocar.mockClear();
    campo<HTMLInputElement>('sonido_widget').click();
    campo('tema_widget').dispatchEvent(new Event('change', { bubbles: true }));
    // Abrir el desplegable lleva el foco a una opción, y al moverse suena cada una.
    const opciones = [...campo('tema_widget').querySelectorAll('option')];
    for (const opcion of [opciones[1], opciones[1], opciones[2]]) {
      opcion.dispatchEvent(new Event('focusin', { bubbles: true }));
    }
    const volumen = campo<HTMLInputElement>('volumen_principal');
    // De 50 a 52 no cambia de escalón: suena una sola vez.
    for (const valor of ['50', '52', '80']) {
      volumen.value = valor;
      volumen.dispatchEvent(new Event('input', { bubbles: true }));
    }
    expect(sonido.tocar.mock.calls).toEqual([
      ['marcar'],
      ['elegir'],
      ['abrir'],
      ['nivel', 2],
      ['nivel', 5],
      ['nivel', 8],
    ]);
  });

  it('elige qué ventana da la noticia si el widget está quitado', async () => {
    await irA('ajustes');
    const campo = elemento().querySelector<HTMLSelectElement>('[name=noticia_sin_widget]')!;
    campo.value = 'principal';
    campo.dispatchEvent(new Event('change'));
    await esperar();
    expect(preferencias.cambiar).toHaveBeenCalledWith({ noticia_sin_widget: 'principal' });
  });

  it('abre la plantilla que se ha pedido editar en el widget', async () => {
    datos.plantillas.mockResolvedValue([mananas, suya]);
    await irA('ajustes');
    nucleo.recogerEdicion.mockResolvedValueOnce({ tipo: 'plantilla', id: 8 });
    const [recoger] = nucleo.alPedirEdicion.mock.calls[0];
    recoger();
    await esperar();
    await esperar();
    // Se cambia en la ficha de su proyecto.
    const nombre = elemento().querySelector<HTMLInputElement>(
      'app-plantillas-proyecto input[name=nombre]',
    );
    expect(nombre?.value).toBe('Mañanas');
  });

  it('desde la barra se va a editar el proyecto y la plantilla elegidos', async () => {
    datos.plantillas.mockResolvedValue([mananas, suya]);
    const proyecto = { id: 1, nombre: 'Novela', color: '#1f6f5c' };
    const plantilla = { id: 8, nombre: 'Mañanas' };
    sesion.set({
      ...SIN_SESION,
      proyecto,
      proyectos: [proyecto],
      plantillas: [plantilla],
      plantilla,
    });
    await esperar();
    const editar = async (que: string) => {
      const lapiz = `app-barra-sesion [aria-label="Editar ${que}"]`;
      elemento().querySelector<HTMLElement>(lapiz)!.click();
      await esperar();
      await esperar();
    };
    await editar('proyecto');
    expect(elemento().querySelector('app-proyectos input[name=iniciales]')).not.toBeNull();
    // Con otro formulario ya abierto, también cambia.
    await editar('plantilla');
    expect(elemento().querySelector('input[name=iniciales]')).toBeNull();
    const meta = 'app-plantillas-proyecto input[name=meta_palabras]';
    expect(elemento().querySelector<HTMLInputElement>(meta)!.value).toBe('500');
    await editar('proyecto');
    expect(elemento().querySelector('app-proyectos input[name=iniciales]')).not.toBeNull();
  });

  it('cambia el tema y el zoom, también con el teclado', async () => {
    await irA('ajustes');
    const tema = elemento().querySelector<HTMLSelectElement>('[name=tema_widget]')!;
    tema.value = 'claro';
    tema.dispatchEvent(new Event('change'));
    await esperar();
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ tema_widget: 'claro' });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '+', ctrlKey: true }));
    await esperar();
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ zoom_principal: 110 });
  });

  it('si no se puede leer, deja volver a intentarlo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    datos.proyectos.mockRejectedValueOnce('No se puede leer');
    await irA('proyectos');
    expect(elemento().querySelector('[role=alert]')!.textContent).toContain('No se puede leer');
    await pulsar('Volver a intentarlo');
    expect(elemento().textContent).toContain('1.100');
  });

  it('cambia una preferencia sin tocar las demás', async () => {
    await irA('ajustes');
    elemento().querySelector<HTMLInputElement>('[name=reducir_movimiento_widget]')!.click();
    await esperar();
    expect(preferencias.cambiar).toHaveBeenCalledWith({ reducir_movimiento_widget: true });
    // Cada ventana tiene sus sonidos.
    const volumen = elemento().querySelector<HTMLInputElement>('[name=volumen_widget]')!;
    volumen.value = '30';
    volumen.dispatchEvent(new Event('change'));
    await esperar();
    expect(preferencias.cambiar).toHaveBeenLastCalledWith({ volumen_widget: 30 });
    expect(sonido.probar).toHaveBeenCalledWith(30);
  });

  it('cada botón suena según lo que hace', async () => {
    await irA('ajustes');
    expect(sonido.tocar).toHaveBeenLastCalledWith('pestana', 5);
    await pulsar('Copiar ahora');
    expect(sonido.tocar).toHaveBeenLastCalledWith('pulsar', 0);
  });

  it('enseña el historial y el detalle de cada sesión', async () => {
    expect(elemento().textContent).toContain('Capítulo 3');
    await pulsar('Ver detalle');
    const texto = elemento().textContent!.replace(/\s+/g, ' ');
    expect(texto).toContain('5:40 · por salida · llamada');
    expect(texto).toContain('5:00 · WhatsApp');
    expect(texto).toContain('Obsidian42:40 · 88 %');
    expect(texto).toContain('Equipo bloqueado0:40 · 1 %');
    // La línea de tiempo lleva un trozo por rato, tan ancho como lo que duró.
    const ratos = [...elemento().querySelectorAll<HTMLElement>('app-reparto .linea > span')];
    expect(ratos.map(({ style }) => Number(style.flexGrow))).toEqual([300, 40, 2560]);
    // El rato de un programa y su barra llevan el mismo color.
    const barras = [...elemento().querySelectorAll<HTMLElement>('app-reparto .via > span')];
    expect(ratos[0].style.background).toBe(barras[1].style.background);
    expect(ratos[2].style.background).toBe(barras[0].style.background);
    ratos[0].dispatchEvent(new Event('mouseenter'));
    await esperar();
    expect(elemento().querySelector('.horas')!.textContent).toContain('WhatsApp, en pausa');
    expect(texto).toContain('Cualquier programa: 600');
    expect(texto).toContain('844 palabras por hora');
  });

  it('corrige una sesión del historial con el total de entonces', async () => {
    const cuentos = { ...novela, id: 2, nombre: 'Cuentos' };
    datos.proyectos.mockResolvedValue([novela, cuentos, { ...novela, id: 3, archivado: true }]);
    // Al volver al apartado se leen otra vez.
    await irA('proyectos');
    await irA('sesiones');
    await pulsar('Editar');
    expect(elemento().textContent).toContain('llevaba 900 al acabar');
    expect(elemento().querySelectorAll('[name=proyecto] option').length).toBe(2);
    rellenar('proyecto', '2');
    rellenar('nota', 'Capítulo 4');
    rellenar('total', '920');
    await pulsar('Guardar cambios');
    expect(datos.editarSesion).toHaveBeenCalledWith(9, 2, {
      nota: 'Capítulo 4',
      etiquetas: [3],
      total: 920,
      campos: [],
    });
    expect(elemento().querySelector('form')).toBeNull();
  });
});
