import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Mocked } from 'vitest';
import { hoy, masDias } from '../../formato';
import { NucleoService, SIN_SESION, VistaSesion } from '../../nucleo.service';
import { EN_SILENCIO, Preferencias, PreferenciasService } from '../../preferencias.service';
import { SonidoService } from '../../sonido.service';
import { BorradoService } from '../borrado.service';
import { simularGlobos } from '../comun/globos.falso';
import { Campo, DatosService } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { Objetivos } from './objetivos';
import { DiaDeObjetivo, FichaObjetivo, Objetivo, Situacion } from './tipos';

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
      previsto: i === 9 ? 499.2 : null,
      libre: i === 4 ? 'todos' : null,
      hecho: 0,
      cumplido: false,
    }));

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

  it('enseña cada uno con lo que lleva, su estado y lo que queda hoy', () => {
    expect(texto()).toContain('Un poco cada día');
    expect(texto()).toContain('120 de 500 palabras · 24 %');
    expect(texto()).toContain('Al día');
    expect(texto()).toContain('Hoy te quedan 380 palabras.');
    expect(texto()).toContain('Archivados (1)');
    const barra = elemento().querySelector('[role=progressbar]')!;
    expect(barra.getAttribute('aria-valuetext')).toBe('120 de 500 palabras · 24 %');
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
});
