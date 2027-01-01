import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { toastState } from '@spartan-ng/brain/sonner';
import type { Mocked } from 'vitest';
import { hoy, masDias } from '../../formato';
import { NucleoService, SIN_SESION, VistaSesion } from '../../nucleo.service';
import { EN_SILENCIO, Preferencias, PreferenciasService } from '../../preferencias.service';
import { SonidoService } from '../../sonido.service';
import { BorradoService } from '../borrado.service';
import { simularGlobos } from '../comun/globos.falso';
import { Campo, DatosService } from '../datos.service';
import { EdicionService } from '../edicion.service';
import { EtiquetasService } from '../etiquetas.service';
import { Objetivos } from './objetivos';
import { DiaDeObjetivo, FichaObjetivo, Objetivo, Situacion, Vuelta } from '../../objetivos/tipos';

describe('Objetivos', () => {
  const HOY = hoy();
  const MES = `${HOY.slice(0, 7)}-01`;

  const situacion: Situacion = {
    estado: 'al_dia',
    hecho: 120,
    meta: 500,
    periodo: [HOY, HOY],
    hoy_toca: true,
    cuota: { cantidad: 500, hecho: 120 },
    prevision: null,
    habitual: { por_hora: null, por_dia: null, por_dia_escrito: null, a_mano: true },
    plazos: [
      {
        plazo: { tipo: 'fecha', valor: HOY },
        estado: 'al_dia',
        total: 1,
        queda: 1,
        marca: 500,
        diferencia: 0,
        reparto: {
          por_dia: 500,
          minutos_al_dia: null,
          por_semana: 500,
          por_mes: 500,
          por_hora: null,
          por_sesion: null,
          sesiones: null,
        },
        acaba: HOY,
        previsto: null,
      },
    ],
  };
  const diario: Objetivo = {
    id: 1,
    nombre: 'Un poco cada día',
    archivado: false,
    color: null,
    medida: 'avance',
    campo: null,
    proyecto: 1,
    plantilla: null,
    aplicacion: null,
    etiquetas: [],
    meta: 500,
    periodo: 'diario',
    desde: '2026-12-01',
    plazos: [],
    semana: [true, true, true, true, true, true, true],
    minutos_sesion: 30,
    ritmo_a_mano: null,
    formato: 'ambos',
    situacion,
    anteriores: [],
    en_la_sesion: true,
    color_proyecto: null,
    nombre_campo: null,
    datos_widget: [
      { dato: 'progreso', formato: 'como_el_objetivo' },
      { dato: 'hoy', formato: 'frase' },
    ],
  };
  const agotado: Objetivo = {
    ...diario,
    id: 2,
    nombre: 'Borrador',
    periodo: 'unico',
    plazos: [{ tipo: 'sesiones', valor: 40 }],
    situacion: { ...situacion, estado: 'agotado', periodo: null, cuota: null },
    en_la_sesion: false,
  };
  const dias = (mes: string): DiaDeObjetivo[] =>
    Array.from({ length: 28 }, (_, i) => ({
      dia: masDias(mes, i),
      de_escritura: true,
      extra: false,
      jornadas: 1,
      previsto: i === 9 ? 499.2 : null,
      tocaba: null,
      libre: i === 4 ? 'todos' : null,
      hecho: 0,
      cumplido: false,
    }));

  /** Lo que devuelve un cambio de días que ha servido para algo. */
  const vuelta: Vuelta = { libre_de_todos: null, objetivos: [{ objetivo: 1 }] };

  const paginas: Campo = {
    id: 12,
    proyecto_id: 1,
    nombre: 'Páginas',
    etiquetas: [],
    total: 0,
    por_etiqueta: [],
    resto: 0,
  };

  const sesion = signal<VistaSesion>(SIN_SESION);
  const datos = Object.fromEntries(
    Object.getOwnPropertyNames(DatosService.prototype).map((nombre) => [nombre, vi.fn()]),
  ) as unknown as Mocked<DatosService>;
  const actuales = signal(EN_SILENCIO);
  const preferencias = {
    actuales,
    cambiar: (cambios: Partial<Preferencias>) =>
      Promise.resolve(actuales.update((antes) => ({ ...antes, ...cambios }))),
  };
  const borrado = { borrar: vi.fn() };
  const bajar = vi.fn();
  let guardado: () => void;
  let pantalla: ComponentFixture<Objetivos>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const texto = () => elemento().textContent!.replace(/\s+/g, ' ');
  const esperar = async (ms = 0) => {
    await new Promise((seguir) => setTimeout(seguir, ms));
    await pantalla.whenStable();
  };
  const pulsar = async (nombre: string, cual = 0) => {
    const botones = [...elemento().querySelectorAll('button')];
    botones.filter((b) => b.textContent!.trim() === nombre)[cual].click();
    await esperar();
  };
  const campo = (nombre: string) => elemento().querySelector<HTMLInputElement>(`[name=${nombre}]`)!;
  /** Rellena un campo como si se hiciera a mano. */
  const rellenar = async (nombre: string, valor: string) => {
    campo(nombre).value = valor;
    campo(nombre).dispatchEvent(new Event('change', { bubbles: true }));
    await esperar();
  };
  const en = (n: number) => masDias(MES, n - 1);
  const dia = (n: number) =>
    elemento().querySelector<HTMLButtonElement>(`app-calendario-objetivos [data-dia="${en(n)}"]`)!;
  const pulsarDia = async (n: number, shiftKey = false) => {
    dia(n).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey }));
    await esperar();
  };
  const alcance = () =>
    elemento().querySelector<HTMLSelectElement>('app-calendario-objetivos select')!;
  const ver = async (cual: string) => {
    alcance().value = cual;
    alcance().dispatchEvent(new Event('change'));
    await esperar();
  };
  const detalle = () => elemento().querySelector('app-detalle-dias')!;
  const marcar = async (nombre: string) => {
    campo(nombre).click();
    await esperar();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    actuales.set(EN_SILENCIO);
    Element.prototype.scrollIntoView = bajar;
    document.documentElement.classList.add('quieto');
    sesion.set({ ...SIN_SESION, proyecto: { id: 1, nombre: 'Novela', color: '#7c3aed' } });
    datos.logros.mockResolvedValue([]);
    datos.rachas.mockResolvedValue({
      objetivos: { actual: 1, mejor: 12 },
      escritura: { actual: 0, mejor: 0 },
    });
    datos.objetivos.mockResolvedValue([diario, agotado, { ...diario, id: 3, archivado: true }]);
    datos.proyectos.mockResolvedValue([
      {
        id: 1,
        nombre: 'Novela',
        color: '#7c3aed',
        archivado: false,
        palabras_iniciales: 0,
        total: 0,
        etiquetas: [],
      },
    ]);
    for (const lista of ['campos', 'plantillas', 'aplicaciones', 'etiquetas'] as const) {
      datos[lista].mockResolvedValue([]);
    }
    datos.compartidas.mockResolvedValue([]);
    datos.elegirDatosDelWidget.mockResolvedValue(undefined);
    datos.moverDia.mockResolvedValue(vuelta);
    datos.moverObjetivo.mockResolvedValue(vuelta);
    datos.quitarDelDia.mockResolvedValue(vuelta);
    datos.devolverAlDia.mockResolvedValue(vuelta);
    toastState.reset();
    datos.probarObjetivo.mockResolvedValue(situacion);
    datos.calendarioObjetivo.mockImplementation((_, mes) => Promise.resolve(dias(mes)));
    datos.calendarioDeTodos.mockImplementation((mes) =>
      Promise.resolve([1, 2].map((objetivo) => ({ objetivo, dias: dias(mes) }))),
    );
    simularGlobos();
    datos.alGuardar.mockImplementation((accion) => {
      guardado = accion;
      return Promise.resolve(vi.fn());
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: { sesion } },
        { provide: DatosService, useValue: datos },
        { provide: PreferenciasService, useValue: preferencias },
        { provide: BorradoService, useValue: borrado },
        { provide: SonidoService, useValue: { tocar: vi.fn() } },
      ],
    });
    pantalla = TestBed.createComponent(Objetivos);
    await esperar();
  });

  it('encima enseña las rachas que haya habido, con la mejor', () => {
    const rachas = (pantalla.nativeElement as HTMLElement).querySelector('app-rachas')!;
    expect(rachas.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Racha de objetivos1 día · mejor: 12 días',
    );
  });

  it('enseña cada uno con lo que lleva, su estado y lo que queda hoy', () => {
    expect(texto()).toContain('Un poco cada día');
    expect(texto()).toContain('120 de 500 palabras · 24 %');
    expect(texto()).toContain('Al día');
    expect(texto()).toContain('Hoy te quedan 380 palabras.');
    expect(texto()).toContain('Archivados (1)');
    const barra = elemento().querySelector('[role=progressbar]')!;
    expect(barra.getAttribute('aria-valuetext')).toBe('120 de 500 palabras · 24\u00a0%');
  });

  it('avanza sola cada vez que se guarda lo escrito', async () => {
    datos.objetivos.mockResolvedValue([
      { ...diario, situacion: { ...situacion, cuota: { cantidad: 500, hecho: 200 } } },
    ]);
    guardado();
    await esperar();
    expect(texto()).toContain('Hoy te quedan 300 palabras.');
  });

  it('al escribir, el calendario se lee como mucho cada 15 segundos', async () => {
    const leidos = () => datos.calendarioDeTodos.mock.calls.length;
    const antes = leidos();
    vi.useFakeTimers();
    for (let i = 0; i < 5; i++) guardado();
    await vi.advanceTimersByTimeAsync(14_000);
    expect(leidos()).toBe(antes);
    await vi.advanceTimersByTimeAsync(2_000);
    vi.useRealTimers();
    await esperar();
    expect(leidos()).toBe(antes + 1);
    // Lo que se cambia a mano se ve al momento.
    await pulsar('Archivar');
    expect(leidos()).toBe(antes + 2);
  });

  it('con los datos ofuscados, tapa solo los de la sesión abierta', async () => {
    sesion.set({ ...sesion(), ofuscada: true });
    await esperar();
    const [suyo, otro] = elemento().querySelectorAll('.pila > li');
    expect(suyo.querySelector('.datos.ofuscado')).not.toBeNull();
    expect(suyo.querySelector('.tapada')).not.toBeNull();
    expect(otro.querySelector('.ofuscado, .tapada')).toBeNull();
  });

  it('crea uno con plazos, enseñando antes el plan', async () => {
    await pulsar('Nuevo objetivo');
    expect(datos.probarObjetivo).toHaveBeenCalledTimes(1);
    await rellenar('nombre', 'Acabar');
    await rellenar('meta', '100000');
    await rellenar('periodo', 'unico');
    await marcar('con_fecha');
    await rellenar('fecha', '2027-06-30');
    await marcar('con_horas');
    await rellenar('horas', '100');
    await esperar(200);
    const plazos = [
      { tipo: 'fecha', valor: '2027-06-30' },
      { tipo: 'horas', valor: 100 },
    ];
    expect(datos.probarObjetivo).toHaveBeenLastCalledWith(
      null,
      expect.objectContaining({ meta: 100_000, plazos }),
    );
    // Se espera a que pare de cambiar: no se pide un plan por cada campo.
    expect(datos.probarObjetivo.mock.calls.length).toBeLessThan(5);

    await pulsar('Guardar objetivo');
    const esperada: Partial<FichaObjetivo> = {
      nombre: 'Acabar',
      proyecto: 1,
      medida: 'avance',
      periodo: 'unico',
      plazos: plazos as FichaObjetivo['plazos'],
      color: null,
      semana: [true, true, true, true, true, true, true],
    };
    expect(datos.guardarObjetivo).toHaveBeenCalledWith(null, expect.objectContaining(esperada));
    expect(elemento().querySelector('form')).toBeNull();
  });

  it('un ritmo fijo quita los demás plazos', async () => {
    await pulsar('Nuevo objetivo');
    await rellenar('periodo', 'unico');
    await marcar('con_horas');
    await marcar('con_ritmo');
    expect(campo('con_horas').checked).toBe(false);
    expect(campo('horas')).toBeNull();
    await marcar('con_sesiones');
    expect(campo('con_ritmo').checked).toBe(false);
  });

  it('mide el tiempo en horas y minutos, y no lo limita con horas', async () => {
    await pulsar('Nuevo objetivo');
    await rellenar('periodo', 'unico');
    await rellenar('medida', 'tiempo');
    expect(campo('con_horas')).toBeNull();
    await rellenar('nombre', 'Horas');
    await rellenar('meta_horas', '50');
    await rellenar('meta_minutos', '30');
    await pulsar('Guardar objetivo');
    expect(datos.guardarObjetivo.mock.calls[0][1].meta).toBe(3_030);
  });

  it('dice qué falta si no se puede calcular el plan', async () => {
    datos.probarObjetivo.mockRejectedValue('La meta tiene que ser mayor que cero.');
    await pulsar('Nuevo objetivo');
    expect(elemento().querySelector('.prueba')!.textContent).toContain('La meta tiene que ser');
  });

  it('guardar lo escrito no pisa lo que se está rellenando', async () => {
    await pulsar('Editar');
    await rellenar('nombre', 'Otro nombre');
    datos.objetivos.mockResolvedValue([{ ...diario, etiquetas: [] }, agotado]);
    guardado();
    await esperar();
    expect(campo('nombre').value).toBe('Otro nombre');
  });

  it('con el plazo agotado, deja ampliarlo, seguir sin él o cerrarlo', async () => {
    await pulsar('Seguir sin plazo');
    expect(datos.quitarPlazos).toHaveBeenCalledWith(2);
    await pulsar('Cerrar objetivo');
    expect(datos.archivarObjetivo).toHaveBeenCalledWith(2, true);
    await pulsar('Ampliar el plazo');
    expect(campo('sesiones').value).toBe('40');
  });

  it('al pulsar un día enseña qué toca, y con Mayús suma varios', async () => {
    expect(datos.calendarioDeTodos).toHaveBeenCalledWith(MES);
    expect(detalle().textContent).toContain('Hoy, ');
    await pulsarDia(10);
    expect(detalle().textContent).toContain(' 10 de ');
    const filas = [...detalle().querySelectorAll('.fila')].map((fila) =>
      fila.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(filas).toEqual([
      'A Un poco cada día Tocan 500 palabras',
      'B Borrador Tocan 500 palabras',
    ]);
    await pulsarDia(8, true);
    expect(detalle().textContent).toContain('Del 8 al 10 de ');
    expect(elemento().querySelectorAll('.dia[aria-pressed=true]')).toHaveLength(3);
    expect(datos.marcarLibres).not.toHaveBeenCalled();
    await pulsarDia(12);
    expect(detalle().textContent).toContain('No hay nada hecho ni previsto.');
  });

  it('marca los días elegidos como libres, para todos o para uno', async () => {
    await pulsarDia(10);
    await pulsarDia(14, true);
    await pulsar('Marcar como días libres');
    expect(datos.marcarLibres).toHaveBeenLastCalledWith(null, en(10), en(14), true);
    await ver('2');
    await pulsarDia(12);
    await pulsar('Marcar como libre en este objetivo');
    expect(datos.marcarLibres).toHaveBeenLastCalledWith(2, en(12), en(12), true);
    // El que es libre para todos deja de serlo para todos, aunque se esté viendo uno.
    await pulsarDia(5);
    expect(detalle().textContent).toContain('Libre en todos los objetivos');
    await pulsar('Quitar el día libre');
    expect(datos.marcarLibres).toHaveBeenLastCalledWith(null, en(5), en(5), false);
    expect(datos.marcarLibres).toHaveBeenCalledTimes(3);
  });

  it('cada día lleva las letras de los objetivos que tienen algo ese día', async () => {
    expect(dia(10).title).toContain('Un poco cada día: Tocan 500 palabras');
    expect(dia(10).querySelectorAll('.letra')).toHaveLength(2);
    expect(dia(11).querySelectorAll('.letra')).toHaveLength(0);
    // Debajo se explica qué es cada cosa.
    const leyendas = elemento().querySelector('app-calendario-objetivos')!.textContent!;
    for (const una of ['Lo que toca', 'Fecha límite', 'Borrador', 'Arrastra un día a otro']) {
      expect(leyendas).toContain(una);
    }
    const conFlecha = { key: 'ArrowRight', ctrlKey: true, bubbles: true };
    dia(10).dispatchEvent(new KeyboardEvent('keydown', conFlecha));
    await esperar();
    expect(datos.moverDia).toHaveBeenLastCalledWith(null, en(10), en(11));
  });

  describe('un objetivo de un día', () => {
    const boton = (nombre: string) =>
      detalle().querySelector<HTMLButtonElement>(`[aria-label="${nombre}"]`)!;
    const aviso = () => toastState.toasts()[0];
    /** Los días como quedan si el 10 se ha quitado «Borrador» y el 9 tiene lo de los dos. */
    const quitado = (objetivo: number, mes: string) =>
      dias(mes).map((uno, i): DiaDeObjetivo => {
        if (objetivo !== 2) return uno;
        if (i === 9) return { ...uno, libre: 'este', jornadas: 0, previsto: null };
        return i === 8 ? { ...uno, jornadas: 2, previsto: 998 } : uno;
      });

    it('se quita de él, y se puede deshacer', async () => {
      await pulsarDia(10);
      boton('Quitar «Borrador» de este día').click();
      await esperar();
      expect(datos.quitarDelDia).toHaveBeenCalledWith(2, en(10));
      expect(aviso().title).toBe('Objetivo quitado de ese día.');
      const leidas = datos.calendarioDeTodos.mock.calls.length;
      aviso().action!.onClick(new MouseEvent('click'));
      await esperar();
      expect(datos.deshacerDias).toHaveBeenCalledWith(vuelta);
      expect(datos.calendarioDeTodos.mock.calls.length).toBeGreaterThan(leidas);
    });

    it('si se ha quitado no sale en el día, y se devuelve desde el detalle', async () => {
      datos.calendarioDeTodos.mockImplementation((mes) =>
        Promise.resolve([1, 2].map((objetivo) => ({ objetivo, dias: quitado(objetivo, mes) }))),
      );
      await ver('1');
      await ver('');
      expect(dia(10).querySelectorAll('.letra')).toHaveLength(1);
      await pulsarDia(9);
      expect(detalle().textContent).toContain('Trabajo de 2 días');
      await pulsarDia(10);
      expect(detalle().querySelectorAll('.fila')).toHaveLength(1);
      expect(detalle().textContent).toContain('Quitados de este día');
      boton('Devolver «Borrador» a este día').click();
      await esperar();
      expect(datos.devolverAlDia).toHaveBeenCalledWith(2, en(10));
      expect(aviso().title).toBe('Objetivo devuelto a ese día.');
    });

    it('en un día pasado dice lo que tocaba, aunque no se hiciera', async () => {
      const pasados = (mes: string) =>
        dias(mes).map((uno, i): DiaDeObjetivo => {
          if (i !== 1 && i !== 2) return uno;
          return { ...uno, tocaba: 499.2, hecho: i === 2 ? 120 : 0 };
        });
      datos.calendarioDeTodos.mockImplementation((mes) =>
        Promise.resolve([{ objetivo: 2, dias: pasados(mes) }]),
      );
      await ver('1');
      await ver('');
      expect(dia(1).querySelector('.letra')).toBeNull();
      expect(dia(2).querySelector('.letra')!.classList).toContain('sin-hacer');
      expect(dia(3).querySelector('.letra')!.classList).not.toContain('sin-hacer');
      await pulsarDia(2);
      expect(detalle().textContent).toContain('Tocaban 500 palabras');
      await pulsarDia(3);
      expect(detalle().textContent).toContain('120 de 500 palabras');
    });

    it('se arrastra a otro, y soltarlo no cuenta como pulsarlo', async () => {
      await pulsarDia(10);
      const fila = detalle().querySelectorAll<HTMLElement>('.fila')[1];
      const puntero = (tipo: string, donde: EventTarget, clientX: number) =>
        donde.dispatchEvent(new MouseEvent(tipo, { bubbles: true, clientX, clientY: 0 }));
      const llevar = (debajo: Element | null) => {
        Object.assign(document, { elementFromPoint: () => debajo });
        puntero('pointerdown', fila, 0);
        puntero('pointermove', window, 40);
        puntero('pointerup', window, 40);
        fila.click();
      };
      llevar(dia(12));
      await esperar();
      expect(datos.moverObjetivo).toHaveBeenCalledExactlyOnceWith(2, en(10), en(12));
      expect(aviso().title).toContain('Llevado al 12 de');
      // Fuera del calendario no va a ningún sitio.
      llevar(null);
      await esperar();
      expect(datos.moverObjetivo).toHaveBeenCalledTimes(1);
      expect(bajar).not.toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
    });

    it('con el teclado se elige el día con Ctrl, y cae al soltarlo', async () => {
      await pulsarDia(10);
      const tecla = (tipo: string, key: string, donde: EventTarget = window) =>
        donde.dispatchEvent(new KeyboardEvent(tipo, { key, ctrlKey: true, bubbles: true }));
      const fila = detalle().querySelector('.fila')!;
      tecla('keydown', 'ArrowRight', fila);
      tecla('keydown', 'ArrowDown');
      await esperar();
      expect(dia(18).classList).toContain('destino');
      expect(texto()).toContain('Suelta Ctrl para llevarlo al 18 de');
      // Por los que se pasa no se deja nada.
      expect(datos.moverObjetivo).not.toHaveBeenCalled();
      tecla('keyup', 'Control');
      await esperar();
      expect(datos.moverObjetivo).toHaveBeenCalledExactlyOnceWith(1, en(10), en(18));
      expect(detalle().textContent).toContain(' 18 de ');

      await pulsarDia(10);
      tecla('keydown', 'ArrowLeft', detalle().querySelector('.fila')!);
      tecla('keydown', 'Escape');
      tecla('keyup', 'Control');
      await esperar();
      expect(datos.moverObjetivo).toHaveBeenCalledTimes(1);
      expect(dia(9).classList).not.toContain('destino');
    });

    it('si no había nada que cambiar, lo dice y no hay nada que deshacer', async () => {
      datos.moverDia.mockResolvedValue({ libre_de_todos: null, objetivos: [] });
      const conFlecha = { key: 'ArrowRight', ctrlKey: true, bubbles: true };
      dia(10).dispatchEvent(new KeyboardEvent('keydown', conFlecha));
      await esperar();
      expect(aviso().title).toContain('No hay nada que cambiar');
      expect(aviso().action).toBeUndefined();
    });
  });

  it('cómo se usa el calendario está plegado, en una lista', () => {
    const ayuda = elemento().querySelector<HTMLDetailsElement>('app-calendario-objetivos details')!;
    expect(ayuda.open).toBe(false);
    expect(ayuda.querySelectorAll('li').length).toBeGreaterThan(4);
  });

  it('«Calendario» deja solo ese objetivo, y otra vez los pone todos', async () => {
    await pulsar('Calendario');
    expect(datos.calendarioObjetivo).toHaveBeenCalledWith(1, MES);
    expect(alcance().value).toBe('1');
    expect(dia(10).querySelector('.letra')).toBeNull();
    expect(dia(10).querySelector('.previsto')!.textContent).toContain('500');
    expect(elemento().querySelector('app-calendario-objetivos .aviso')).toBeNull();
    // En el otro no hay nada repartido por días, y lo dice.
    await pulsar('Calendario', 1);
    expect(alcance().value).toBe('2');
    expect(elemento().querySelector('app-calendario-objetivos .aviso')).not.toBeNull();
    await pulsar('Calendario', 1);
    expect(alcance().value).toBe('');
    expect(dia(10).querySelectorAll('.letra')).toHaveLength(2);
  });

  it('recuerda si el calendario está oculto, y vuelve al pedir uno', async () => {
    await pulsar('Ocultar calendario');
    expect(elemento().querySelector('app-calendario-objetivos')).toBeNull();
    expect(actuales().calendario_objetivos).toBe(false);
    await pulsar('Calendario');
    expect(actuales().calendario_objetivos).toBe(true);
    expect(alcance().value).toBe('1');
  });

  it('una letra o su nombre en el detalle llevan a la tarjeta del objetivo', async () => {
    const enfocada = () => (document.activeElement as HTMLElement).dataset['tarjeta'];
    const letra = dia(10).querySelector<HTMLElement>('[data-objetivo="2"]')!;
    letra.click();
    expect(enfocada()).toBe('2');
    expect(bajar).toHaveBeenCalledTimes(1);
    await pulsarDia(10);
    detalle().querySelector<HTMLElement>('.fila')!.click();
    expect(enfocada()).toBe('1');
    // Con Mayús se están eligiendo días, se pulse donde se pulse.
    await pulsarDia(8);
    letra.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    await esperar();
    expect(enfocada()).toBe('1');
    expect(detalle().textContent).toContain('Del 8 al 10 de ');
  });

  it('mide las páginas de una etiqueta del proyecto, y se ve en su configuración', async () => {
    datos.campos.mockResolvedValue([paginas]);
    datos.etiquetas.mockResolvedValue([{ id: 4, nombre: 'borrador-1', proyecto_id: 1 }]);
    await TestBed.inject(EtiquetasService).cargar();
    pantalla = TestBed.createComponent(Objetivos);
    await esperar();
    await pulsar('Editar');
    await rellenar('medida', 'campo:12');
    const buscador = elemento().querySelector<HTMLInputElement>('[role=combobox]')!;
    buscador.focus();
    buscador.value = 'borrador';
    buscador.dispatchEvent(new Event('input'));
    await esperar();
    elemento().querySelector<HTMLElement>('[role=option]')!.click();
    await esperar();
    await pulsar('Guardar objetivo');
    expect(datos.guardarObjetivo).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ medida: 'campo', campo: 12, etiquetas: [4], proyecto: 1 }),
    );

    datos.objetivos.mockResolvedValue([
      { ...diario, medida: 'campo', campo: 12, etiquetas: [4], meta: 100 },
    ]);
    guardado();
    await esperar();
    expect(texto()).toContain('Novela · borrador-1 · Hoy');
    await pulsar('Ver plan');
    const configuracion = elemento().querySelector('app-configuracion-objetivo')!.textContent;
    for (const dato of ['Páginas', 'borrador-1', 'Novela', 'Cada día']) {
      expect(configuracion).toContain(dato);
    }
  });

  it('pasa de mes y recorre los días con las flechas', async () => {
    await pulsar('Calendario');
    elemento().querySelector<HTMLButtonElement>('[aria-label="Mes anterior"]')!.click();
    await esperar();
    const anterior = `${masDias(MES, -1).slice(0, 7)}-01`;
    expect(datos.calendarioObjetivo).toHaveBeenLastCalledWith(1, anterior);
    const dia = elemento().querySelector<HTMLElement>(`[data-dia="${anterior}"]`)!;
    dia.focus();
    dia.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect((document.activeElement as HTMLElement).dataset['dia']).toBe(masDias(anterior, 7));
  });

  it('deja que una sesión de dos días cuente también en el segundo', async () => {
    const compartida = {
      objetivo: 1,
      nombre: 'Un poco cada día',
      medida: 'avance',
      campo: null,
      periodo: 'diario',
      sesion: 9,
      empezo: MES,
      dia: masDias(MES, 1),
      cantidad: 200,
      marcada: false,
    } as const;
    datos.compartidas.mockResolvedValue([compartida]);
    await pulsar('Calendario');
    const casilla = elemento().querySelector<HTMLInputElement>('app-compartidas input')!;
    expect(casilla.closest('label')!.textContent).toContain('sumar 200 palabras al 02/');
    casilla.click();
    await esperar();
    expect(datos.marcarCompartida).toHaveBeenCalledWith(compartida, true);
  });

  it('lo borra con la opción de deshacerlo', async () => {
    await pulsar('Borrar');
    expect(borrado.borrar).toHaveBeenCalledWith('objetivo', 1, expect.any(Function));
  });

  it('empieza con lo que queda hoy, si no hay sesión y se sabe el proyecto', async () => {
    const empezar = () =>
      [...elemento().querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Empezar')!;
    await pulsar('Empezar');
    expect(datos.iniciarObjetivo).toHaveBeenCalledWith(1);

    sesion.set({ ...SIN_SESION, situacion: 'activa' });
    await esperar();
    expect(empezar().disabled).toBe(true);

    sesion.set(SIN_SESION);
    datos.objetivos.mockResolvedValue([{ ...diario, proyecto: null }]);
    guardado();
    await esperar();
    expect(empezar().disabled).toBe(true);
    expect(empezar().title).toContain('Elige antes un proyecto');
  });

  it('recién abierto, espera al calendario para bajar al objetivo pedido', async () => {
    let llegar!: (meses: []) => void;
    datos.calendarioDeTodos.mockReturnValue(new Promise((seguir) => (llegar = seguir)));
    bajar.mockClear();
    TestBed.inject(EdicionService).pedida.set({ tipo: 'objetivo', id: 2 });
    pantalla.destroy();
    pantalla = TestBed.createComponent(Objetivos);
    document.body.append(elemento());
    await esperar();
    expect(bajar).not.toHaveBeenCalled();
    llegar([]);
    await esperar();
    expect(bajar).toHaveBeenCalledOnce();
    expect(document.activeElement?.getAttribute('data-tarjeta')).toBe('2');
  });

  it('baja hasta el que se ha pedido en un widget', async () => {
    const edicion = TestBed.inject(EdicionService);
    edicion.pedida.set({ tipo: 'objetivo', id: 2 });
    await esperar();
    expect(edicion.pedida()).toBeNull();
    expect(document.activeElement!.getAttribute('data-tarjeta')).toBe('2');
  });

  it('«Editar widget» abre y cierra los datos de su tarjeta', async () => {
    const boton = [
      ...elemento().querySelectorAll<HTMLButtonElement>('[data-tarjeta="2"] .acciones button'),
    ].find((x) => x.textContent.trim() === 'Editar widget')!;
    boton.click();
    await esperar();
    expect(elemento().querySelector('[data-tarjeta="2"] app-datos-del-widget')).not.toBeNull();
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    boton.click();
    await esperar();
    expect(boton.getAttribute('aria-expanded')).toBe('false');
  });

  it('lleva al día que se ha pedido en el widget, aunque el calendario esté oculto', async () => {
    datos.calendarioDeTodos.mockImplementation((mes) =>
      Promise.resolve([{ objetivo: 1, dias: dias(mes) }]),
    );
    actuales.set({ ...EN_SILENCIO, calendario_objetivos: false });
    await esperar();
    expect(elemento().querySelector('app-calendario-objetivos')).toBeNull();

    const otro = masDias(MES, 40);
    const edicion = TestBed.inject(EdicionService);
    edicion.pedida.set({ tipo: 'dia', id: otro });
    await esperar();
    await esperar();
    expect(edicion.pedida()).toBeNull();
    expect(actuales().calendario_objetivos).toBe(true);
    expect(document.activeElement!.getAttribute('data-dia')).toBe(otro);
    expect(document.activeElement!.getAttribute('aria-pressed')).toBe('true');
  });

  it('un día del widget se ve con todos los objetivos', async () => {
    datos.calendarioDeTodos.mockImplementation((mes) =>
      Promise.resolve([{ objetivo: 1, dias: dias(mes) }]),
    );
    const alcance = () => elemento().querySelector<HTMLSelectElement>('#alcance')!;
    alcance().value = '1';
    alcance().dispatchEvent(new Event('change'));
    await esperar();
    TestBed.inject(EdicionService).pedida.set({ tipo: 'dia', id: masDias(MES, 2) });
    await esperar();
    await esperar();
    expect(alcance().value).toBe('');
    expect(document.activeElement!.getAttribute('data-dia')).toBe(masDias(MES, 2));
  });

  it('abre qué datos de un objetivo enseña el widget, y guarda cada cambio', async () => {
    TestBed.inject(EdicionService).pedida.set({ tipo: 'objetivo_en_widget', id: 2 });
    await esperar();
    await esperar();
    expect(document.activeElement!.getAttribute('data-tarjeta')).toBe('2');
    const panel = () => elemento().querySelector('[data-tarjeta="2"] app-datos-del-widget')!;
    const fila = (dato: string) => panel().querySelector(`[data-dato=${dato}]`)!;
    // Los que se ven van delante, y cada uno dice cómo queda.
    expect([...panel().querySelectorAll('li')].map((li) => li.dataset['dato']).slice(0, 3)).toEqual(
      ['progreso', 'hoy', 'falta'],
    );
    expect(fila('falta').querySelector('.como-queda')!.textContent).toContain(
      'Faltan 380 palabras',
    );

    fila('fin').querySelector('input')!.click();
    await esperar();
    const forma = fila('fin').querySelector('select')!;
    forma.value = 'larga';
    forma.dispatchEvent(new Event('change'));
    await esperar();
    fila('fin')
      .querySelector('.asa')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    await esperar();
    fila('progreso').querySelector('input')!.click();
    await esperar();
    expect(datos.elegirDatosDelWidget).toHaveBeenCalledTimes(4);
    expect(datos.elegirDatosDelWidget).toHaveBeenLastCalledWith(2, [
      { dato: 'fin', formato: 'larga' },
      { dato: 'hoy', formato: 'frase' },
    ]);

    // Si no se puede guardar, avisa y enseña lo que hay guardado.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    datos.elegirDatosDelWidget.mockRejectedValueOnce('Disco lleno');
    fila('tiempo').querySelector('input')!.click();
    await esperar();
    expect(panel().querySelector('[role=alert]')!.textContent).toContain('Disco lleno');
    expect(fila('progreso').querySelector('input')!.checked).toBe(true);
    await pulsar('Cerrar');
    expect(elemento().querySelector('app-datos-del-widget')).toBeNull();
  });
});
