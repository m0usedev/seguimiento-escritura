import { signal } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import type { Mocked } from 'vitest';
import { hoy, masDias } from '../../formato';
import { NucleoService, SIN_SESION } from '../../nucleo.service';
import { ESPERA_DEL_CALENDARIO } from '../../objetivos/lineas';
import { Objetivo } from '../../objetivos/tipos';
import { SonidoService } from '../../sonido.service';
import { Campo, DatosService, FichaSesion, Plantilla, Proyecto } from '../datos.service';
import { describir, fondoDe, nombrarDias } from './frases-del-panel';
import { DE_FABRICA } from './leer-calendario';
import { Panel } from './panel';
import { PanelService } from './panel.service';
import { simularGlobos } from '../comun/globos.falso';
import { seVe, seVeGrafica } from './casar';
import { graficaNueva } from './graficas/combinaciones';
import { DE_PARTIDA, FiltroFechas } from './filtro-fechas';
import { Fechas, FichaGrafica } from './graficas/tipos';
import { resumir } from './resumir';
import { Seleccion } from './seleccion';
import { masCercano, repartir, semanasDe } from './tamanos';
import {
  Calendario,
  Dato,
  DatoDeTramo,
  DetalleDeDias,
  DiaDeCalendario,
  FichaCalendario,
  Filtros,
  SIN_FILTROS,
  Totales,
} from './tipos';
import { diasDe, diasEntreLosDos, pasosDe, tituloDe, vecino } from './tramos';

describe('los tramos de un calendario', () => {
  it('da los días de la semana, del mes y del año', () => {
    const semana = diasDe('semana', '2026-12-31');
    expect([semana[0], semana[6]]).toEqual(['2026-12-28', '2027-01-03']);
    expect(tituloDe('semana', '2026-12-31')).toBe('28 de diciembre – 3 de enero de 2027');
    expect(diasDe('mes', '2026-02-10')).toHaveLength(28);
    expect(diasDe('anio', '2028-05-01')).toHaveLength(366);
  });

  it('pasa al de al lado', () => {
    expect(vecino('semana', '2026-12-31', 1)).toBe('2027-01-04');
    expect(vecino('mes', '2026-01-15', -1)).toBe('2025-12-31');
    expect(vecino('anio', '2026-06-15', 1)).toBe('2027-01-01');
  });

  it('en el año, las flechas de los lados saltan una semana', () => {
    expect(pasosDe('mes', 'ArrowRight')).toBe(1);
    expect(pasosDe('anio', 'ArrowRight')).toBe(7);
    expect(pasosDe('anio', 'ArrowUp')).toBe(-1);
    expect(pasosDe('anio', 'a')).toBeUndefined();
  });
});

describe('la selección', () => {
  it('un clic elige un día y otro lo quita', () => {
    const seleccion = new Seleccion();
    seleccion.pulsar('2026-12-10', false);
    seleccion.pulsar('2026-12-12', false);
    expect(seleccion.dias()).toEqual(['2026-12-12']);
    seleccion.pulsar('2026-12-12', false);
    expect(seleccion.dias()).toEqual([]);
  });

  it('con Ctrl suma días sueltos y los quita', () => {
    const seleccion = new Seleccion();
    seleccion.pulsar('2026-12-12', false);
    seleccion.pulsar('2026-12-10', true);
    expect(seleccion.dias()).toEqual(['2026-12-10', '2026-12-12']);
    seleccion.pulsar('2026-12-12', true);
    expect(seleccion.dias()).toEqual(['2026-12-10']);
  });

  it('arrastra un rango hacia los dos lados y con Ctrl conserva lo que había', () => {
    const seleccion = new Seleccion();
    seleccion.pulsar('2026-12-01', false);
    seleccion.empezar('2026-12-10', true);
    seleccion.arrastrar('2026-12-12');
    seleccion.arrastrar('2026-12-09');
    expect(seleccion.dias()).toEqual(['2026-12-01', '2026-12-09', '2026-12-10']);
  });

  it('con Mayús alarga y encoge desde el mismo día', () => {
    const seleccion = new Seleccion();
    seleccion.extender('2026-12-11', '2026-12-10');
    seleccion.extender('2026-12-12');
    expect(seleccion.dias()).toEqual(diasEntreLosDos('2026-12-10', '2026-12-12'));
    seleccion.extender('2026-12-09');
    expect(seleccion.dias()).toEqual(['2026-12-09', '2026-12-10']);
  });
});

describe('las frases del panel', () => {
  const dia: DiaDeCalendario = {
    dia: '2026-12-10',
    nivel: 3,
    valores: [600, 75.4, null],
    escritas: 600,
    segundos: 1800,
    sesiones: 1,
  };
  const medida = (cual: 'escritas' | 'objetivo' | 'avance', objetivo: number | null = null) => ({
    medida: cual,
    objetivo,
    umbrales: DE_FABRICA[cual],
  });

  it('cuenta un día sin repetir ni inventar lo que no se sabe', () => {
    const medidas = [medida('escritas'), medida('objetivo', 4), medida('avance')];
    expect(describir(dia, medidas, () => 'Diario')).toBe(
      'Jueves, 10 de diciembre: 600 palabras · 30:00 · 1 sesión · 75 % de «Diario» · Nivel 3 de 4',
    );
  });

  it('nombra un día, un rango y varios sueltos', () => {
    expect(nombrarDias(['2026-12-10'])).toBe('Jueves, 10 de diciembre de 2026');
    expect(nombrarDias(['2026-12-10', '2026-12-11'])).toBe(
      '10 de diciembre – 11 de diciembre · 2 días',
    );
    expect(nombrarDias(['2026-12-10', '2026-12-12'])).toBe('2 días');
  });

  it('mezcla el color propio con el de la tarjeta', () => {
    expect(fondoDe(2, null)).toBe('var(--heat-2)');
    expect(fondoDe(0, '#aa3366')).toBe('var(--heat-0)');
    expect(fondoDe(2, '#aa3366')).toBe('color-mix(in srgb, #aa3366 50%, var(--card))');
  });
});

const dato = (cual: Dato, campo: number | null = null): DatoDeTramo => ({ dato: cual, campo });
const TOTALES: Totales = {
  total: {
    escritas: 12_300,
    borradas: 300,
    modificadas: 0,
    pegadas: 0,
    avance: 12_000,
    segundos: 36_000,
    sesiones: 20,
    metas: 5,
  },
  dias_escritos: 12,
  medida: 'escritas',
  media: 1025.4,
  mejor: { dia: '2026-12-05', valor: 2100 },
  por_hora: 1230,
  proyectos: ['Novela', 'Diario', 'Cuentos', 'Blog', 'Tesis', 'Cartas'].map((nombre, lugar) => ({
    nombre,
    escritas: 6000 - lugar * 900,
    segundos: 9000,
  })),
  etiquetas: [],
  plantillas: [],
  campos: [{ campo: 30, nombre: 'Páginas', proyecto: 'Novela', suma: 42 }],
};

describe('los datos de un tramo', () => {
  it('escribe los elegidos, en su orden, y se salta los que ya no están', () => {
    const elegidos = [dato('escritas'), dato('mejor'), dato('media'), dato('campo', 30)];
    expect(resumir(TOTALES, [...elegidos, dato('campo', 99)])).toEqual([
      { nombre: 'Palabras escritas', valor: '12.300' },
      { nombre: 'Mejor día: 5/12', valor: '2.100 palabras' },
      { nombre: 'Media por día escrito', valor: '1.025 palabras' },
      { nombre: 'Páginas · Novela', valor: '42' },
    ]);
  });

  it('nombra los cuatro primeros de una lista y cuenta los demás', () => {
    const [proyectos, etiquetas] = resumir(TOTALES, [dato('proyectos'), dato('etiquetas')]);
    expect(proyectos.lista).toHaveLength(4);
    expect(proyectos.lista![0]).toEqual({ nombre: 'Novela', valor: '6.000' });
    expect(proyectos.resto).toBe('y 2 más');
    expect(etiquetas.valor).toBe('–');
  });

  it('si lo que mide es tiempo, habla de tiempo', () => {
    const deTiempo: Totales = { ...TOTALES, medida: 'tiempo', media: 30.5 };
    const [media, proyectos] = resumir(deTiempo, [dato('media'), dato('proyectos')]);
    expect(media).toEqual({ nombre: 'Media por día trabajado', valor: '30:30' });
    expect(proyectos.lista![0].valor).toBe('2:30:00');
  });
});

describe('el tamaño de una tarjeta', () => {
  it('cuenta las semanas que tiene el mes', () => {
    expect(semanasDe(diasDe('mes', '2027-02-01'))).toBe(4);
    expect(semanasDe(diasDe('mes', '2026-12-01'))).toBe(5);
    expect(semanasDe(diasDe('mes', '2026-08-01'))).toBe(6);
  });

  it('a lo ancho, los datos van al lado, y a lo alto, debajo', () => {
    expect(repartir('mes', { ancho: 700, alto: 280 }, 5, true).datos).toBe('al-lado');
    expect(repartir('mes', { ancho: 300, alto: 560 }, 5, true).datos).toBe('debajo');
    expect(repartir('anio', { ancho: 1100, alto: 300 }, 5, true).datos).toBe('debajo');
  });

  it('agranda los cuadrados con el sitio, y sin sitio deja fuera los datos', () => {
    const pequeno = repartir('mes', { ancho: 240, alto: 220 }, 6, true);
    const grande = repartir('mes', { ancho: 1100, alto: 560 }, 6, true);
    expect(pequeno).toEqual({ lado: 28, datos: null });
    expect(grande.lado).toBeGreaterThan(80);
  });

  it('sin datos, todo es para los días', () => {
    const medidas = { ancho: 420, alto: 320 };
    const con = repartir('mes', medidas, 5, true).lado;
    expect(repartir('mes', medidas, 5, false).lado).toBeGreaterThan(con);
  });

  it('salta al más cercano, y si dos miden lo mismo se queda en el suyo', () => {
    expect(masCercano([300, 500, 1000], 420, 1)).toBe(2);
    expect(masCercano([500, 500, 1000], 480, 2)).toBe(2);
    expect(masCercano([500, 500, 1000], 480, 1)).toBe(1);
  });
});

describe('lo que se ve con los filtros puestos', () => {
  const con = (filtros: Partial<Filtros>): Filtros => ({ ...SIN_FILTROS, ...filtros });
  const conocido = {
    plantillas: [
      { id: 7, proyecto_id: null, origen_id: null },
      { id: 8, proyecto_id: 1, origen_id: 7 },
      { id: 9, proyecto_id: null, origen_id: null },
    ] as Plantilla[],
    etiquetas: [
      { id: 3, nombre: 'noche', proyecto_id: null },
      { id: 4, nombre: 'escaleta', proyecto_id: 1 },
    ],
    objetivos: new Map([[5, con({ proyecto: 1 })]]),
    proyectos: [],
    campos: [{ id: 30, proyecto_id: 1 }] as unknown as Campo[],
  };
  const ve = (suyos: Partial<Filtros>, barra: Partial<Filtros>, objetivo: number | null = null) =>
    seVe(
      {
        filtros: con(suyos),
        medidas: [{ medida: objetivo ? 'objetivo' : 'escritas', objetivo, umbrales: [] }],
      } as unknown as FichaCalendario,
      con(barra),
      conocido,
    );

  it('lo que no está casado con nada se ve siempre', () => {
    expect(ve({}, { proyecto: 2, plantilla: 7, etiquetas: [3] })).toBe(true);
    expect(ve({ proyecto: 1 }, {})).toBe(true);
  });

  it('lo de otro proyecto desaparece, también por su plantilla o sus etiquetas', () => {
    expect(ve({ proyecto: 1 }, { proyecto: 1 })).toBe(true);
    expect(ve({ proyecto: 1 }, { proyecto: 2 })).toBe(false);
    expect(ve({ plantilla: 8 }, { proyecto: 2 })).toBe(false);
    expect(ve({ etiquetas: [4] }, { proyecto: 2 })).toBe(false);
    expect(ve({ etiquetas: [3, 4] }, { proyecto: 2 })).toBe(true);
  });

  it('la copia de una plantilla es la misma que la general', () => {
    expect(ve({ plantilla: 8 }, { plantilla: 7 })).toBe(true);
    expect(ve({ plantilla: 9 }, { plantilla: 7 })).toBe(false);
  });

  it('basta con compartir una etiqueta', () => {
    expect(ve({ etiquetas: [3, 4] }, { etiquetas: [3] })).toBe(true);
    expect(ve({ etiquetas: [4] }, { etiquetas: [3] })).toBe(false);
  });

  it('el que solo mide un objetivo es de lo que sea el objetivo', () => {
    expect(ve({}, { proyecto: 2 }, 5)).toBe(false);
    expect(ve({}, { proyecto: 1 }, 5)).toBe(true);
  });

  it('una gráfica se esconde igual, salvo que esté desvinculada', () => {
    const veGrafica = (cambios: Partial<FichaGrafica>, proyecto: number) =>
      seVeGrafica({ ...graficaNueva(), ...cambios }, con({ proyecto }), conocido);
    const suyos = { filtros: con({ proyecto: 1 }) };
    expect(veGrafica(suyos, 2)).toBe(false);
    expect(veGrafica({ ...suyos, desvinculada: true }, 2)).toBe(true);
    // Un campo propio es de un proyecto. Si además mide otra cosa, todavía cuenta algo.
    const [palabras] = graficaNueva().medidas;
    const paginas = { ...palabras, medida: 'campo' as const, campo: 30 };
    expect(veGrafica({ medidas: [paginas] }, 2)).toBe(false);
    expect(veGrafica({ medidas: [paginas] }, 1)).toBe(true);
    expect(veGrafica({ medidas: [paginas, palabras] }, 2)).toBe(true);
  });
});

describe('el filtro de fechas', () => {
  const montar = async (fechas: Fechas, dias: string[] = []) => {
    const pantalla = TestBed.createComponent(FiltroFechas);
    const cambio = vi.fn();
    pantalla.componentInstance.cambio.subscribe(cambio);
    pantalla.componentRef.setInput('fechas', fechas);
    pantalla.componentRef.setInput('dias', dias);
    await pantalla.whenStable();
    const elemento = pantalla.nativeElement as HTMLElement;
    const poner = async (campo: string, valor: string) => {
      const suyo = elemento.querySelector<HTMLInputElement>(campo)!;
      suyo.value = valor;
      suyo.dispatchEvent(new Event('change', { bubbles: true }));
      await pantalla.whenStable();
    };
    return { elemento, cambio, poner };
  };

  it('al pedir dos fechas propone los últimos 30 días', async () => {
    const { cambio, poner } = await montar(DE_PARTIDA);
    await poner('select', 'entre');
    const [desde, hasta] = [masDias(hoy(), -29), hoy()];
    expect(cambio).toHaveBeenCalledExactlyOnceWith({ periodo: 'entre', desde, hasta });
  });

  it('no acepta un año a medio teclear ni las fechas al revés', async () => {
    const entre = { periodo: 'entre', desde: '2026-12-01', hasta: '2026-12-10' } as const;
    const { elemento, cambio, poner } = await montar(entre);
    await poner('[name=desde]', '0202-12-05');
    await poner('[name=desde]', '2026-12-20');
    expect(cambio).not.toHaveBeenCalled();
    expect(elemento.textContent).toContain('tiene que ir antes');
    await poner('[name=hasta]', '2026-12-25');
    expect(cambio).toHaveBeenCalledExactlyOnceWith({
      periodo: 'entre',
      desde: '2026-12-20',
      hasta: '2026-12-25',
    });
  });

  it('avisa de que mandan los días elegidos', async () => {
    const { elemento } = await montar(DE_PARTIDA, ['2026-12-01', '2026-12-02']);
    expect(elemento.textContent).toContain('los 2 días elegidos');
  });
});

describe('Panel', () => {
  const primero = `${hoy().slice(0, 7)}-01`;
  const novela = { id: 1, nombre: 'Novela', color: '#1f6f5c', archivado: false } as Proyecto;
  const diario = { id: 2, nombre: 'Diario', color: '#aa3366', archivado: false } as Proyecto;
  const palabras: Calendario = {
    id: 1,
    orden: 1,
    nombre: 'Palabras',
    color: null,
    vista: 'mes',
    medidas: [{ medida: 'escritas', objetivo: null, umbrales: DE_FABRICA.escritas }],
    combinacion: 'media',
    filtros: SIN_FILTROS,
    ancho: 2,
    alto: 1,
    datos: [dato('escritas')],
  };
  const tiempo: Calendario = {
    ...palabras,
    id: 2,
    orden: 2,
    nombre: 'Tiempo',
    medidas: [{ medida: 'tiempo', objetivo: null, umbrales: DE_FABRICA.tiempo }],
  };
  const sesion = {
    id: 9,
    proyecto: 'Novela',
    color: '#1f6f5c',
    inicio: 1_798_102_800,
    fin: 1_798_105_700,
    avance: 600,
    trabajado_s: 2560,
  } as FichaSesion;
  const detalle = (cuantas: number): DetalleDeDias => ({
    total: {
      escritas: 620,
      borradas: 20,
      modificadas: 0,
      pegadas: 0,
      avance: 600,
      segundos: 2560,
      sesiones: cuantas,
      metas: 1,
    },
    interrupciones: { pausas: 2, pausa_s: 340, salidas: 1, fuera_s: 300 },
    sesiones: Array.from({ length: cuantas }, (_, lugar) => ({
      ...sesion,
      id: lugar + 1,
      a_medias: lugar === 0,
    })),
  });

  const dobles = <T>(clase: { prototype: object }) =>
    Object.fromEntries(
      Object.getOwnPropertyNames(clase.prototype).map((nombre) => [nombre, vi.fn()]),
    ) as unknown as Mocked<T>;
  const datos = dobles<DatosService>(DatosService);
  const panel = dobles<PanelService>(PanelService);
  const abierta = signal(SIN_SESION);
  let pantalla: ComponentFixture<Panel>;
  let guardado: () => void;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const esperar = async (ms = 0) => {
    await new Promise((seguir) => setTimeout(seguir, ms));
    await pantalla.whenStable();
  };
  const boton = (texto: string) =>
    [...elemento().querySelectorAll('button')].find(
      (b) => b.textContent!.trim() === texto || b.getAttribute('aria-label') === texto,
    )!;
  const pulsar = async (texto: string) => {
    boton(texto).click();
    await esperar();
  };
  const calendario = (lugar: number) =>
    elemento().querySelectorAll<HTMLElement>('app-calendario-panel')[lugar];
  const casilla = (dia: string, lugar = 0) =>
    calendario(lugar).querySelector<HTMLElement>(`[data-dia="${dia}"]`)!;
  const elegidos = (lugar: number) =>
    [...calendario(lugar).querySelectorAll<HTMLElement>('[aria-pressed=true][data-dia]')].map(
      (uno) => uno.dataset['dia'],
    );
  const campo = (nombre: string) =>
    elemento().querySelector<HTMLInputElement>(`form [name=${nombre}]`)!;
  const cambiar = async (nombre: string, valor: string | boolean) => {
    if (typeof valor === 'boolean') campo(nombre).checked = valor;
    else campo(nombre).value = valor;
    campo(nombre).dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(170);
    // Y lo que tarda en llegar lo que se pide entonces.
    await esperar();
  };

  /** jsdom no mide nada: todo el sitio que haya es este. */
  const medir = (ancho: number, alto: number) =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly avisar: (medidas: unknown[]) => void) {}
        observe = () => this.avisar([{ contentRect: { width: ancho, height: alto } }]);
        disconnect = vi.fn();
      },
    );
  afterAll(() => vi.unstubAllGlobals());

  /** Cómo se dice al núcleo cuál es. */
  const cual = (id: number) => ({ clase: 'calendario', id });
  const enPanel = (id: number) =>
    elemento().querySelector<HTMLElement>(`[data-tarjeta="calendario-${id}"]`)!;

  beforeAll(simularGlobos);

  beforeEach(async () => {
    vi.resetAllMocks();
    medir(700, 320);
    Element.prototype.scrollIntoView = vi.fn();
    document.documentElement.classList.add('quieto');
    abierta.set(SIN_SESION);
    datos.proyectos.mockResolvedValue([novela, diario]);
    datos.plantillas.mockResolvedValue([
      { id: 7, nombre: 'Mañanas', proyecto_id: null } as Plantilla,
      { id: 8, nombre: 'De la novela', proyecto_id: 1 } as Plantilla,
    ]);
    datos.etiquetas.mockResolvedValue([
      { id: 3, nombre: 'noche', proyecto_id: null },
      { id: 4, nombre: 'escaleta', proyecto_id: 1 },
    ]);
    datos.campos.mockResolvedValue([{ id: 30, nombre: 'Páginas', proyecto_id: 1 } as Campo]);
    panel.totales.mockResolvedValue(TOTALES);
    datos.objetivos.mockResolvedValue([
      { ...SIN_FILTROS, id: 5, nombre: 'Acabar' } as unknown as Objetivo,
    ]);
    datos.alGuardar.mockImplementation((accion) => {
      guardado = accion;
      return Promise.resolve(vi.fn());
    });
    panel.filtros.mockResolvedValue(SIN_FILTROS);
    panel.fechas.mockResolvedValue({ periodo: 'ultimos30', desde: null, hasta: null });
    // Las gráficas tienen sus pruebas en `graficas/graficas.spec.ts`.
    panel.graficas.mockResolvedValue([]);
    panel.calendarios.mockResolvedValue([palabras, tiempo]);
    panel.dias.mockImplementation((_ficha, _filtros, desde, hasta) =>
      Promise.resolve(
        diasEntreLosDos(desde, hasta).map((dia) => ({
          dia,
          nivel: dia === primero ? 3 : 0,
          valores: [dia === primero ? 600 : 0],
          escritas: dia === primero ? 600 : 0,
          segundos: dia === primero ? 1800 : 0,
          sesiones: dia === primero ? 1 : 0,
        })),
      ),
    );
    panel.detalle.mockResolvedValue(detalle(1));
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        { provide: DatosService, useValue: datos },
        { provide: PanelService, useValue: panel },
        { provide: NucleoService, useValue: { sesion: abierta } },
        { provide: SonidoService, useValue: { tocar: vi.fn() } },
      ],
    });
    pantalla = TestBed.createComponent(Panel);
    await esperar();
    await esperar();
  });

  it('enseña los dos calendarios, con el nivel también en texto', () => {
    expect(calendario(0).textContent).toContain('Palabras');
    expect(calendario(1).textContent).toContain('Tiempo');
    expect(casilla(primero).getAttribute('aria-label')).toContain(
      '600 palabras · 30:00 · 1 sesión · Nivel 3 de 4',
    );
    casilla(primero).dispatchEvent(new Event('focusin', { bubbles: true }));
    pantalla.detectChanges();
    expect(calendario(0).querySelector('.frase')!.textContent).toContain('600 palabras');
  });

  it('elige los mismos días en todos y enseña su detalle', async () => {
    casilla(primero).click();
    await esperar(150);
    expect([elegidos(0), elegidos(1)]).toEqual([[primero], [primero]]);
    expect(panel.detalle).toHaveBeenCalledExactlyOnceWith(SIN_FILTROS, [primero]);
    const texto = elemento().querySelector('app-detalle-dias')!.textContent;
    expect(texto).toContain('620');
    expect(texto).toContain('2 · 5:40');
    expect(texto).toContain('una parte cae en un día que no has elegido');
    await pulsar('Quitar selección');
    expect(elemento().querySelector('app-detalle-dias')).toBeNull();
  });

  it('arrastra un rango y pide el detalle una sola vez', async () => {
    const [segundo, tercero] = [masDias(primero, 1), masDias(primero, 2)];
    const raton = (tipo: string, dia: string) =>
      casilla(dia).dispatchEvent(new PointerEvent(tipo, { bubbles: true, button: 0 }));
    raton('pointerdown', primero);
    raton('pointerover', segundo);
    raton('pointerover', tercero);
    raton('pointerup', tercero);
    raton('pointerover', masDias(primero, 5));
    await esperar(150);
    expect(elegidos(0)).toEqual([primero, segundo, tercero]);
    expect(panel.detalle).toHaveBeenCalledOnce();
  });

  it('elige con el teclado', async () => {
    const tecla = async (dia: string, key: string, mas: KeyboardEventInit) => {
      const suceso = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mas });
      casilla(dia).dispatchEvent(suceso);
      await esperar();
    };
    await tecla(primero, 'ArrowRight', { shiftKey: true });
    expect(elegidos(0)).toEqual([primero, masDias(primero, 1)]);
    await tecla(masDias(primero, 9), ' ', { ctrlKey: true });
    expect(elegidos(0)).toHaveLength(3);
    await tecla(primero, 'Escape', {});
    expect(elegidos(0)).toEqual([]);
  });

  it('no pinta de golpe las sesiones de un año', async () => {
    panel.detalle.mockResolvedValue(detalle(50));
    casilla(primero).click();
    await esperar(150);
    const cuantas = () => elemento().querySelectorAll('app-detalle-dias li').length;
    expect(cuantas()).toBe(20);
    await pulsar('Ver 20 más');
    await pulsar('Ver 10 más');
    expect(cuantas()).toBe(50);
  });

  it('filtra, lo recuerda y quita lo que era solo del otro proyecto', async () => {
    const elegir = async (clase: string, valor: string) => {
      const campo = elemento().querySelector<HTMLSelectElement>(`select.${clase}`)!;
      campo.value = valor;
      campo.dispatchEvent(new Event('change'));
      await esperar();
    };
    await elegir('de-proyecto', '1');
    await elegir('de-plantilla', '8');
    // Hasta que se aplica no cambia nada.
    expect(panel.guardarFiltros).not.toHaveBeenCalled();
    expect(panel.dias.mock.lastCall![1]).toEqual(SIN_FILTROS);
    await pulsar('Aplicar filtros');
    expect(boton('Aplicar filtros').disabled).toBe(true);
    const puestos = { proyecto: 1, plantilla: 8, etiquetas: [] };
    expect(panel.guardarFiltros).toHaveBeenLastCalledWith(puestos);
    expect(panel.dias.mock.lastCall![1]).toEqual(puestos);
    await elegir('de-proyecto', '2');
    await pulsar('Aplicar filtros');
    expect(panel.guardarFiltros).toHaveBeenLastCalledWith({
      ...puestos,
      proyecto: 2,
      plantilla: null,
    });
    await pulsar('Limpiar filtros');
    expect(panel.guardarFiltros).toHaveBeenLastCalledWith(SIN_FILTROS);
    expect(boton('Limpiar filtros').disabled).toBe(true);
  });

  it('las fechas también esperan a que se apliquen, y se limpian', async () => {
    const poner = async (selector: string, valor: string) => {
      const campo = elemento().querySelector<HTMLInputElement>(selector)!;
      campo.value = valor;
      campo.dispatchEvent(new Event('change', { bubbles: true }));
      await esperar();
    };
    await poner('select.de-fechas', 'entre');
    expect(panel.guardarFechas).not.toHaveBeenCalled();
    // Al revés no se pueden aplicar.
    await poner('[name=desde]', '2099-01-01');
    expect(boton('Aplicar filtros').disabled).toBe(true);
    await poner('[name=hasta]', '2099-01-02');
    await pulsar('Aplicar filtros');
    const fechas = { periodo: 'entre', desde: '2099-01-01', hasta: '2099-01-02' };
    expect(panel.guardarFechas).toHaveBeenLastCalledWith(fechas);
    await pulsar('Limpiar filtros');
    expect(panel.guardarFechas).toHaveBeenLastCalledWith(DE_PARTIDA);
    expect(elemento().querySelector<HTMLSelectElement>('select.de-fechas')!.value).toBe(
      'ultimos30',
    );
  });

  it('limpiar sin haber aplicado solo deshace lo elegido', async () => {
    const proyecto = elemento().querySelector<HTMLSelectElement>('select.de-proyecto')!;
    proyecto.value = '2';
    proyecto.dispatchEvent(new Event('change'));
    await esperar();
    await pulsar('Limpiar filtros');
    expect(proyecto.value).toBe('');
    expect(panel.guardarFiltros).not.toHaveBeenCalled();
  });

  it('cambia de vista y pide solo esos días', async () => {
    panel.calendarios.mockResolvedValue([{ ...palabras, vista: 'anio' }, tiempo]);
    await pulsar('Año');
    expect(panel.cambiarVista).toHaveBeenCalledWith(1, 'anio');
    await esperar();
    const ano = hoy().slice(0, 4);
    const pedidos = panel.dias.mock.calls.map(([, , desde, hasta]) => `${desde} ${hasta}`);
    expect(pedidos).toContain(`${ano}-01-01 ${ano}-12-31`);
    expect(calendario(0).querySelectorAll('.cuadro').length).toBeGreaterThan(364);
    await pulsar('Año anterior');
    await esperar();
    expect(calendario(0).querySelector('h3')!.textContent).toBe(String(Number(ano) - 1));
    await pulsar('Hoy');
    await esperar();
    expect(calendario(0).querySelector('h3')!.textContent).toBe(ano);
  });

  it('crea uno con dos medidas y se ve antes de guardarlo', async () => {
    await pulsar('Nueva tarjeta');
    elemento().querySelector<HTMLButtonElement>('app-nueva-tarjeta .globo button')!.click();
    await esperar();
    await cambiar('nombre', 'De noche');
    await cambiar('mide_tiempo', true);
    await cambiar('tiempo_4', '90');
    await cambiar('combinacion', 'mas_baja');
    const esperada = {
      nombre: 'De noche',
      color: null,
      vista: 'mes',
      medidas: [
        { medida: 'escritas', objetivo: null, umbrales: [1, 250, 500, 1000] },
        { medida: 'tiempo', objetivo: null, umbrales: [1, 15, 30, 90] },
      ],
      combinacion: 'mas_baja',
      filtros: SIN_FILTROS,
      ancho: 2,
      alto: 1,
      datos: ['escritas', 'tiempo', 'dias_escritos', 'media', 'mejor'].map((cual) =>
        dato(cual as Dato),
      ),
    };
    expect(panel.dias.mock.lastCall![0]).toEqual(esperada);
    expect(panel.guardarCalendario).not.toHaveBeenCalled();
    await pulsar('Guardar calendario');
    expect(panel.guardarCalendario).toHaveBeenCalledWith(null, esperada);
    expect(elemento().querySelector('form')).toBeNull();
  });

  it('explica lo que falta sin dejar de enseñar el calendario', async () => {
    await pulsar('Configurar «Palabras»');
    panel.dias.mockRejectedValue('Elige al menos una medida.');
    await cambiar('mide_escritas', false);
    expect(calendario(0).textContent).toContain('Elige al menos una medida.');
    expect(casilla(primero)).not.toBeNull();
    await pulsar('Cancelar');
    expect(elemento().querySelector('form')).toBeNull();
  });

  const tecla = async (texto: string, key: string) => {
    boton(texto).dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    await esperar();
  };
  const MOVER = 'Mover «Tiempo». Arrástralo o usa las flechas';
  const ESTIRAR =
    'Tamaño de «Palabras»: mediano de ancho, pequeño de alto. Estira o usa las flechas';
  const nombres = () =>
    [...elemento().querySelectorAll('.tarjetas h2')].map((h2) => h2.textContent.trim());

  it('los cambia de sitio con las flechas, los duplica y los borra', async () => {
    await tecla(MOVER, 'ArrowRight');
    expect(panel.ordenar).not.toHaveBeenCalled();
    await tecla(MOVER, 'ArrowLeft');
    expect(nombres()).toEqual(['Tiempo', 'Palabras']);
    expect(panel.ordenar).toHaveBeenCalledWith([cual(2), cual(1)]);
    await pulsar('Duplicar «Tiempo»');
    const [id, copia] = panel.guardarCalendario.mock.lastCall!;
    expect([id, copia.nombre, 'id' in copia]).toEqual([null, 'Tiempo (copia)', false]);
    expect(copia).toMatchObject({ ancho: 2, alto: 1, datos: [dato('escritas')] });
    await pulsar('Borrar «Palabras»');
    expect(panel.borrar).toHaveBeenCalledWith(cual(1));
  });

  it('se arrastran, y con Escape vuelven a su sitio', async () => {
    const raton = (tipo: string, donde: EventTarget, x: number) =>
      donde.dispatchEvent(new PointerEvent(tipo, { bubbles: true, button: 0, clientX: x }));
    // jsdom tampoco sabe qué hay debajo del ratón.
    document.elementFromPoint = () => enPanel(1);
    const llevar = () => {
      raton('pointerdown', enPanel(2).querySelector('h2')!, 10);
      raton('pointermove', window, 12);
      expect(nombres()).toEqual(['Palabras', 'Tiempo']);
      raton('pointermove', window, 60);
      expect(nombres()).toEqual(['Tiempo', 'Palabras']);
    };
    llevar();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(nombres()).toEqual(['Palabras', 'Tiempo']);
    expect(panel.ordenar).not.toHaveBeenCalled();
    llevar();
    raton('pointerup', window, 60);
    await esperar();
    expect(panel.ordenar).toHaveBeenCalledExactlyOnceWith([cual(2), cual(1)]);
  });

  it('cambia de tamaño con las flechas sin volver a pedir los días', async () => {
    const pedidos = panel.dias.mock.calls.length;
    await tecla(ESTIRAR, 'ArrowUp');
    expect(panel.cambiarTamano).not.toHaveBeenCalled();
    await tecla(ESTIRAR, 'ArrowRight');
    expect(panel.cambiarTamano).toHaveBeenLastCalledWith(cual(1), { ancho: 3, alto: 1 });
    expect(enPanel(1).dataset['ancho']).toBe('3');
    expect(panel.dias.mock.calls.length).toBe(pedidos);
  });

  it('si el tamaño no se puede guardar, vuelve al que tenía', async () => {
    panel.cambiarTamano.mockRejectedValue('No se ha podido guardar.');
    await tecla(ESTIRAR, 'ArrowDown');
    expect(boton(ESTIRAR)).toBeDefined();
    expect(elemento().textContent).toContain('No se ha podido guardar.');
  });

  it('enseña los datos elegidos y deja elegir otros', async () => {
    expect(calendario(0).querySelector('app-datos-de-tramo')!.textContent).toContain('12.300');
    await pulsar('Configurar «Palabras»');
    expect(campo('dato_escritas').checked).toBe(true);
    await cambiar('dato_escritas', false);
    await cambiar('dato_proyectos', true);
    await cambiar('dato_campo_30', true);
    const elegidos = [dato('proyectos'), dato('campo', 30)];
    expect(panel.totales.mock.lastCall![0].datos).toEqual(elegidos);
    await esperar();
    expect(calendario(0).textContent).toContain('Páginas · Novela');
    await pulsar('Guardar calendario');
    expect(panel.guardarCalendario.mock.lastCall![1].datos).toEqual(elegidos);
  });

  it('los datos se ordenan con las flechas, y salen en ese orden', async () => {
    await pulsar('Configurar «Palabras»');
    await cambiar('dato_sesiones', true);
    await cambiar('dato_campo_30', true);
    await tecla('Mover «Páginas · Novela»', 'ArrowUp');
    await tecla('Mover «Páginas · Novela»', 'ArrowUp');
    await esperar(170);
    await esperar();
    const ordenados = [dato('campo', 30), dato('escritas'), dato('sesiones')];
    expect(panel.totales.mock.lastCall![0].datos).toEqual(ordenados);
    const renglones = [...calendario(0).querySelectorAll('.dato > .nombre')];
    expect(renglones.map((uno) => uno.textContent)).toEqual([
      'Páginas · Novela',
      'Palabras escritas',
      'Sesiones',
    ]);
    await pulsar('Guardar calendario');
    expect(panel.guardarCalendario.mock.lastCall![1].datos).toEqual(ordenados);
  });

  it('un dato de un campo que está en la papelera no se pierde al guardar', async () => {
    panel.calendarios.mockResolvedValue([
      { ...palabras, datos: [dato('campo', 99), dato('metas')] },
    ]);
    await pulsar('Semana');
    await pulsar('Configurar «Palabras»');
    await pulsar('Guardar calendario');
    expect(panel.guardarCalendario.mock.lastCall![1].datos).toEqual([
      dato('metas'),
      dato('campo', 99),
    ]);
  });

  it('sin datos elegidos no los pide', async () => {
    panel.totales.mockClear();
    await pulsar('Configurar «Palabras»');
    await cambiar('dato_escritas', false);
    expect(panel.totales).not.toHaveBeenCalled();
    expect(calendario(0).querySelector('app-datos-de-tramo')).toBeNull();
  });

  it('al filtrar por un proyecto, los casados con otro no se ven y se dice cuáles', async () => {
    panel.calendarios.mockResolvedValue([
      palabras,
      { ...tiempo, filtros: { ...SIN_FILTROS, proyecto: 1 } },
    ]);
    await pulsar('Semana');
    const proyecto = elemento().querySelector<HTMLSelectElement>('select.de-proyecto')!;
    proyecto.value = '2';
    proyecto.dispatchEvent(new Event('change'));
    await esperar();
    await pulsar('Aplicar filtros');
    expect(nombres()).toEqual(['Palabras']);
    expect(elemento().querySelector('.aviso')!.textContent).toBe(
      'Con estos filtros no se muestra: «Tiempo».',
    );
    await pulsar('Limpiar filtros');
    expect(nombres()).toEqual(['Palabras', 'Tiempo']);
  });

  it('dice qué cuenta uno con filtros propios y si su proyecto está en la papelera', async () => {
    panel.calendarios.mockResolvedValue([
      { ...palabras, filtros: { proyecto: 1, plantilla: null, etiquetas: [3] } },
      { ...tiempo, filtros: { proyecto: 99, plantilla: null, etiquetas: [] } },
    ]);
    await pulsar('Semana');
    expect(calendario(0).textContent).toContain('Solo: Novela · noche');
    expect(calendario(1).textContent).toContain('Su proyecto está en la papelera');
  });

  it('con la sesión ofuscada, las cifras de hoy no se leen', async () => {
    abierta.set({ ...SIN_SESION, situacion: 'activa', ofuscada: true });
    await esperar();
    await esperar();
    expect(casilla(hoy()).getAttribute('aria-label')).toBe('Hoy');
    casilla(hoy()).click();
    await esperar(150);
    expect(elemento().querySelector('app-detalle-dias dl')!.classList).toContain('ofuscado');
    expect(calendario(0).querySelector('.valor')!.classList).toContain('ofuscado');
  });

  it('se pone al día al guardar lo escrito, sin hacerlo cada vez', async () => {
    const antes = panel.dias.mock.calls.length;
    const esperas = vi.spyOn(globalThis, 'setTimeout');
    guardado();
    guardado();
    const largas = esperas.mock.calls.filter(([, ms]) => ms === ESPERA_DEL_CALENDARIO);
    esperas.mockRestore();
    expect(largas).toHaveLength(1);
    // En vez de esperar, se hace ya lo que tocaría después.
    (largas[0][0] as () => void)();
    await esperar();
    expect(panel.dias.mock.calls.length).toBe(antes + 2);
  });
});
