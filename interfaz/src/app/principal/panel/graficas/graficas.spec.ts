import { signal } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import type { Mocked } from 'vitest';
import { hoy, masDias } from '../../../formato';
import { NucleoService, SIN_SESION } from '../../../nucleo.service';
import { SonidoService } from '../../../sonido.service';
import { Campo, DatosService, Plantilla, Proyecto } from '../../datos.service';
import { Conocido } from '../casar';
import { PanelService } from '../panel.service';
import { SIN_FILTROS } from '../tipos';
import { agrupacionesPara, ajustar, calculosPara, graficaNueva } from './combinaciones';
import { Tinta, cuantosCaben, dibujar } from './dibujo';
import {
  conUnidad,
  decirFechas,
  decirMedida,
  nombreCorto,
  nombreLargo,
} from './frases-de-graficas';
import { GraficasPanel } from './graficas-panel';
import { FichaGrafica, Grafica, Punto, Serie } from './tipos';

const ficha = (cambios: Partial<FichaGrafica> = {}): FichaGrafica => ({
  ...graficaNueva(),
  nombre: 'Palabras',
  ...cambios,
});
const punto = (clave: string | null, valor: number | null, mas: Partial<Punto> = {}): Punto => ({
  clave,
  valor,
  nombre: null,
  color: null,
  ...mas,
});
const serie = (puntos: Punto[], mas: Partial<Serie> = {}): Serie => ({
  puntos,
  total: 900,
  desde: '2026-12-04',
  hasta: '2027-01-02',
  ...mas,
});

describe('lo que se puede combinar en una gráfica', () => {
  it('no une con una línea lo que no tiene orden', () => {
    expect(agrupacionesPara('barras', 'escritas')).toContain('proyecto');
    expect(agrupacionesPara('lineas', 'escritas')).not.toContain('proyecto');
    expect(agrupacionesPara('area', 'tiempo')).toEqual([
      'dia',
      'semana',
      'mes',
      'dia_semana',
      'hora',
    ]);
  });

  it('las metas y los campos no tienen hora, y la aplicación solo sabe de palabras', () => {
    expect(agrupacionesPara('barras', 'metas')).not.toContain('hora');
    expect(agrupacionesPara('barras', 'campo')).not.toContain('hora');
    expect(agrupacionesPara('barras', 'tiempo')).not.toContain('aplicacion');
    expect(agrupacionesPara('barras', 'avance')).toContain('aplicacion');
  });

  it('solo acumula con fechas, y el ritmo no se suma', () => {
    expect(calculosPara('barras', 'escritas', 'mes')).toContain('acumulado');
    expect(calculosPara('barras', 'escritas', 'hora')).not.toContain('acumulado');
    expect(calculosPara('cifra', 'escritas', 'dia')).not.toContain('acumulado');
    expect(calculosPara('barras', 'ritmo', 'dia')).toEqual(['suma']);
  });

  it('al cambiar una cosa corrige las que ya no valen', () => {
    const deProyectos = ficha({ agrupacion: 'proyecto', tipo: 'lineas' });
    expect(ajustar(deProyectos, null).agrupacion).toBe('dia');
    const acumulada = ficha({ calculo: 'acumulado', medida: 'metas' });
    expect(ajustar(acumulada, null).calculo).toBe('suma');
    expect(ajustar(ficha({ medida: 'campo' }), 30).campo).toBe(30);
    expect(ajustar(ficha({ campo: 30 }), 30).campo).toBeNull();
  });
});

describe('las frases de las gráficas', () => {
  it('escribe cada medida con su unidad', () => {
    expect(conUnidad(12_400, 'escritas')).toBe('12.400 palabras');
    expect(conUnidad(1, 'escritas')).toBe('1 palabra');
    expect(conUnidad(1.25, 'sesiones')).toBe('1,3 sesiones');
    expect(conUnidad(612.4, 'ritmo')).toBe('612 palabras por hora');
    expect(conUnidad(66.7, 'metas')).toBe('67 %');
    expect(conUnidad(null, 'ritmo')).toBe('–');
  });

  it('dice qué mide, también un campo propio', () => {
    const campos = [{ id: 30, nombre: 'Páginas' }] as Campo[];
    expect(decirMedida(ficha({ medida: 'ritmo', agrupacion: 'hora' }), [])).toBe(
      'Ritmo por hora del día',
    );
    expect(decirMedida(ficha({ tipo: 'cifra', medida: 'metas' }), [])).toBe('Metas alcanzadas');
    expect(decirMedida(ficha({ medida: 'campo', campo: 30 }), campos)).toBe('Páginas por día');
    expect(decirMedida(ficha({ medida: 'campo', campo: 31 }), campos)).toBe(
      'Campo borrado por día',
    );
  });

  it('una semana o un mes a medias dicen qué días cuentan', () => {
    const suya = serie([]);
    expect(nombreLargo(punto('2026-12-07', 1), 'semana', suya)).toBe(
      'Del 7 de diciembre al 13 de diciembre',
    );
    expect(nombreLargo(punto('2026-12-28', 1), 'semana', suya)).toBe(
      'Del 28 de diciembre al 2 de enero',
    );
    expect(nombreLargo(punto('2026-12-01', 1), 'mes', suya)).toBe(
      'Del 4 de diciembre al 31 de diciembre',
    );
    const entero = serie([], { desde: '2026-01-01' });
    expect(nombreLargo(punto('2026-02-01', 1), 'mes', entero)).toBe('Febrero de 2026');
  });

  it('nombra lo demás', () => {
    expect(nombreCorto(punto('2026-12-07', 1), 'dia')).toBe('7 dic');
    expect(nombreCorto(punto('0', 1), 'dia_semana')).toBe('Lun');
    expect(nombreLargo(punto('9', 1), 'hora', serie([]))).toBe('De 9:00 a 10:00');
    expect(nombreCorto(punto(null, 1), 'etiqueta')).toBe('Sin etiqueta');
    expect(decirFechas(serie([]), '2027-01-02')).toBe(
      'Del 4 de diciembre de 2026 al 2 de enero de 2027',
    );
    expect(decirFechas(serie([], { desde: '2027-01-01' }), '2027-01-02')).toBe(
      'Del 1 de enero al 2 de enero',
    );
  });
});

describe('el dibujo de una gráfica', () => {
  const tinta: Tinta = {
    serie: '#0d9488',
    texto: '#111111',
    apagado: '#666666',
    borde: '#dddddd',
    tarjeta: '#ffffff',
    letra: 'Segoe UI',
  };
  interface Dibujo {
    animation: boolean;
    xAxis: { type: string; data?: string[]; axisLabel: { formatter: (valor: number) => string } };
    yAxis: { type: string; max?: number; axisLabel: { formatter: (valor: number) => string } };
    tooltip: { formatter: (senalado: unknown) => HTMLElement };
    series: {
      type: string;
      showSymbol?: boolean;
      areaStyle?: object;
      data: {
        name: string;
        value: number | null;
        itemStyle?: { color: string; borderRadius: number[] };
      }[];
    }[];
  }
  const pintar = (una: FichaGrafica, datos: Serie, quieto = false, alto = 200) =>
    dibujar(una, datos, tinta, { ancho: 400, alto }, quieto) as unknown as Dibujo;

  it('pasa los tiempos a minutos o a horas', () => {
    const corta = pintar(ficha({ medida: 'tiempo' }), serie([punto('2026-12-07', 1800)]));
    expect(corta.series[0].data[0].value).toBe(30);
    expect(corta.yAxis.axisLabel.formatter(30)).toBe('30 min');
    const larga = pintar(ficha({ medida: 'tiempo' }), serie([punto('2026-12-07', 9000)]));
    expect(larga.series[0].data[0].value).toBe(2.5);
    expect(larga.yAxis.axisLabel.formatter(2.5)).toBe('2,5 h');
  });

  it('lo que tiene nombre va tumbado, con su color, y solo lo que cabe', () => {
    const puntos = [
      punto('1', 600, { nombre: 'Novela', color: '#7c3aed' }),
      punto('2', 200, { nombre: 'Diario' }),
      punto(null, 100),
    ];
    const una = ficha({ agrupacion: 'proyecto', color: '#aa3366' });
    const entero = pintar(una, serie(puntos));
    expect(entero.xAxis.type).toBe('value');
    expect(entero.series[0].data.map(({ itemStyle }) => itemStyle?.color)).toEqual([
      '#7c3aed',
      '#aa3366',
      '#666666',
    ]);
    expect(pintar(una, serie(puntos), false, 60).series[0].data).toHaveLength(2);
    expect(cuantosCaben(ficha(), 365, 60)).toBe(365);
  });

  it('redondea el lado al que crece la barra', () => {
    const { series } = pintar(
      ficha({ medida: 'avance' }),
      serie([punto('2026-12-07', 10), punto('2026-12-08', -10)]),
    );
    expect(series[0].data.map(({ itemStyle }) => itemStyle?.borderRadius)).toEqual([
      [4, 4, 0, 0],
      [0, 0, 4, 4],
    ]);
  });

  it('una línea deja el hueco de lo que no se sabe y marca los puntos sueltos', () => {
    const { series, yAxis } = pintar(
      ficha({ tipo: 'area', medida: 'metas' }),
      serie([punto('2026-12-07', 50), punto('2026-12-08', null), punto('2026-12-09', 100)]),
    );
    expect(series[0].type).toBe('line');
    expect(series[0].data[1].value).toBeNull();
    expect(series[0].showSymbol).toBe(true);
    expect(series[0].areaStyle).toBeDefined();
    expect(yAxis.max).toBe(100);
  });

  it('el globo escribe los nombres como texto', () => {
    const malo = punto('1', 600, { nombre: '<img src=x onerror=alert(1)>' });
    const { tooltip } = pintar(ficha({ agrupacion: 'proyecto' }), serie([malo]));
    const globo = tooltip.formatter([{ dataIndex: 0 }]);
    expect(globo.querySelector('img')).toBeNull();
    expect(globo.textContent).toBe('600 palabras<img src=x onerror=alert(1)>');
  });

  it('con menos movimiento no se anima', () => {
    expect(pintar(ficha(), serie([]), true).animation).toBe(false);
  });
});

describe('GraficasPanel', () => {
  const conocido: Conocido = {
    proyectos: [{ id: 1, nombre: 'Novela' } as Proyecto, { id: 2, nombre: 'Diario' } as Proyecto],
    plantillas: [] as Plantilla[],
    etiquetas: [],
    objetivos: new Map(),
    campos: [{ id: 30, nombre: 'Páginas', proyecto_id: 1 } as Campo],
  };
  const porDia: Grafica = { ...ficha(), id: 1, nombre: 'Por día' };
  const deNovela: Grafica = {
    ...ficha({ filtros: { ...SIN_FILTROS, proyecto: 1 }, tipo: 'tabla' }),
    id: 2,
    nombre: 'De la novela',
  };
  const metas: Grafica = { ...ficha({ tipo: 'cifra', medida: 'metas' }), id: 3, nombre: 'Metas' };

  const panel = Object.fromEntries(
    Object.getOwnPropertyNames(PanelService.prototype).map((nombre) => [nombre, vi.fn()]),
  ) as unknown as Mocked<PanelService>;
  const sesion = signal(SIN_SESION);
  let pantalla: ComponentFixture<GraficasPanel>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const esperar = async (ms = 0) => {
    await new Promise((seguir) => setTimeout(seguir, ms));
    await pantalla.whenStable();
  };
  const poner = async (cual: string, valor: unknown, ms = 0) => {
    pantalla.componentRef.setInput(cual, valor);
    await esperar(ms);
  };
  const boton = (texto: string) =>
    [...elemento().querySelectorAll('button')].find(
      (uno) => uno.textContent!.trim() === texto || uno.getAttribute('aria-label') === texto,
    )!;
  const pulsar = async (texto: string) => {
    boton(texto).click();
    await esperar();
  };
  const campo = (nombre: string) =>
    elemento().querySelector<HTMLInputElement>(`form [name=${nombre}]`)!;
  const cambiar = async (nombre: string, valor: string, suceso = 'change') => {
    campo(nombre).value = valor;
    campo(nombre).dispatchEvent(new Event(suceso, { bubbles: true }));
    await esperar(170);
    await esperar();
  };
  const nombres = () =>
    [...elemento().querySelectorAll('h3')].map((uno) => uno.textContent!.trim());
  const tarjeta = (id: number) => elemento().querySelector<HTMLElement>(`[data-tarjeta="${id}"]`)!;

  beforeEach(async () => {
    vi.resetAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    document.documentElement.classList.add('quieto');
    sesion.set(SIN_SESION);
    panel.graficas.mockResolvedValue([porDia, deNovela, metas]);
    panel.serie.mockResolvedValue(
      serie([punto('2026-12-07', 600), punto('2026-12-08', 300)], { hasta: hoy() }),
    );
    TestBed.configureTestingModule({
      // Sin ECharts: jsdom no dibuja. Se mira en `pruebas-app/vista/graficas.mjs`.
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        { provide: PanelService, useValue: panel },
        { provide: DatosService, useValue: { etiquetas: () => Promise.resolve([]) } },
        { provide: NucleoService, useValue: { sesion } },
        { provide: SonidoService, useValue: { tocar: vi.fn() } },
      ],
    });
    pantalla = TestBed.createComponent(GraficasPanel);
    pantalla.componentRef.setInput('conocido', conocido);
    pantalla.componentRef.setInput('filtros', SIN_FILTROS);
    pantalla.componentRef.setInput('fechas', { periodo: 'ultimos30', desde: null, hasta: null });
    pantalla.componentRef.setInput('dias', []);
    await esperar(130);
    await esperar();
  });

  it('enseña cada una con su total, sus fechas y lo que cuenta', () => {
    expect(nombres()).toEqual(['Por día', 'De la novela', 'Metas']);
    expect(tarjeta(1).textContent).toContain('Palabras escritas por día');
    expect(tarjeta(1).querySelector('.total')!.textContent).toContain('900 palabras');
    expect(tarjeta(2).textContent).toContain('Novela');
    expect(tarjeta(2).querySelectorAll('tbody tr')).toHaveLength(2);
    expect(tarjeta(3).querySelector('.enorme')!.textContent).toContain('%');
  });

  it('una que se dibuja también se puede ver en tabla', async () => {
    expect(tarjeta(1).querySelector('table')).toBeNull();
    await pulsar('Ver en tabla');
    expect(tarjeta(1).querySelectorAll('tbody tr')).toHaveLength(2);
    await pulsar('Ver la gráfica');
    expect(tarjeta(1).querySelector('table')).toBeNull();
  });

  it('esconde la de otro proyecto y dice cuál', async () => {
    await poner('filtros', { ...SIN_FILTROS, proyecto: 2 });
    expect(nombres()).toEqual(['Por día', 'Metas']);
    expect(elemento().querySelector('.aviso')!.textContent).toContain('«De la novela»');
  });

  it('pide los días elegidos una sola vez al dejar de arrastrar', async () => {
    panel.serie.mockClear();
    await poner('dias', ['2026-12-07']);
    await poner('dias', ['2026-12-07', '2026-12-08'], 130);
    await esperar();
    expect(panel.serie).toHaveBeenCalledTimes(3);
    expect(panel.serie.mock.calls[0][3]).toEqual(['2026-12-07', '2026-12-08']);
    expect(tarjeta(1).textContent).toContain('2 días');
  });

  it('una desvinculada no vuelve a leer al tocar los filtros', async () => {
    panel.graficas.mockResolvedValue([{ ...porDia, desvinculada: true }]);
    await poner('conocido', { ...conocido });
    panel.serie.mockClear();
    await poner('filtros', { ...SIN_FILTROS, proyecto: 2 });
    expect(nombres()).toEqual(['Por día']);
    expect(panel.serie).not.toHaveBeenCalled();
  });

  it('al estirarla no vuelve a leer, y se guarda su tamaño', async () => {
    panel.serie.mockClear();
    const esquina = tarjeta(1).querySelector<HTMLElement>('.esquina')!;
    esquina.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await esperar();
    expect(panel.cambiarTamanoDeGrafica).toHaveBeenCalledExactlyOnceWith(
      1,
      expect.objectContaining({ ancho: 3, alto: 1 }),
    );
    expect(panel.serie).not.toHaveBeenCalled();
  });

  it('se ordenan con las flechas del asa', async () => {
    const asa = tarjeta(1).querySelector<HTMLElement>('.asa')!;
    asa.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await esperar();
    expect(panel.ordenarGraficas).toHaveBeenCalledExactlyOnceWith([2, 1, 3]);
  });

  it('al configurar cambia según se rellena y solo ofrece lo que vale', async () => {
    await pulsar('Nueva gráfica');
    const opciones = () =>
      [...elemento().querySelectorAll<HTMLOptionElement>('[name=agrupacion] option')].map(
        ({ value }) => value,
      );
    await cambiar('agrupacion', 'proyecto');
    expect(panel.serie.mock.lastCall![0]).toMatchObject({ agrupacion: 'proyecto' });
    await cambiar('tipo', 'lineas');
    expect(opciones()).not.toContain('proyecto');
    expect(campo('agrupacion').value).toBe('dia');
    await cambiar('medida', 'ritmo');
    expect(campo('calculo')).toBeNull();
    await cambiar('medida', 'campo');
    expect(campo('campo').value).toBe('30');

    await cambiar('nombre', 'Páginas al día', 'input');
    elemento()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await esperar();
    expect(panel.guardarGrafica).toHaveBeenCalledExactlyOnceWith(
      null,
      ficha({ nombre: 'Páginas al día', tipo: 'lineas', medida: 'campo', campo: 30 }),
    );
    expect(elemento().querySelector('form')).toBeNull();
  });

  it('duplica sin el número y borra', async () => {
    await pulsar('Duplicar «Por día»');
    const [id, copia] = panel.guardarGrafica.mock.lastCall!;
    expect(id).toBeNull();
    expect(copia).not.toHaveProperty('id');
    await pulsar('Borrar «Por día»');
    expect(panel.borrarGrafica).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('con la sesión ofuscada no deja leer lo de hoy', async () => {
    sesion.set({ ...SIN_SESION, ofuscada: true });
    await esperar();
    expect(tarjeta(1).querySelector('.total')!.classList).toContain('ofuscado');
    await poner('dias', [masDias(hoy(), -3)], 130);
    await esperar();
    expect(tarjeta(1).querySelector('.total')!.classList).not.toContain('ofuscado');
  });

  it('si falla lo dice, y sin datos también', async () => {
    panel.serie.mockResolvedValue(serie([], { total: null }));
    await poner('version', 1);
    expect(tarjeta(1).textContent).toContain('No hay nada en estas fechas');
    panel.serie.mockRejectedValue('No se ha podido leer.');
    await poner('version', 2);
    expect(tarjeta(1).textContent).toContain('No se ha podido leer.');
  });
});
