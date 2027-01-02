import { signal } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import type { Mocked } from 'vitest';
import { hoy, masDias } from '../../../formato';
import { NucleoService, SIN_SESION } from '../../../nucleo.service';
import { SonidoService } from '../../../sonido.service';
import { simularGlobos } from '../../comun/globos.falso';
import { Campo, DatosService, Proyecto } from '../../datos.service';
import { Panel } from '../panel';
import { PanelService } from '../panel.service';
import { Calendario, SIN_FILTROS } from '../tipos';
import { calendarioNuevo } from '../leer-calendario';
import {
  agrupacionesPara,
  ajustar,
  anadirMedida,
  calculosPara,
  formasPara,
  graficaNueva,
} from './combinaciones';
import { OTROS, coloresDePartes, parteEn, partesDe } from './circular';
import { Tinta, dibujar, puntosQueSeVen } from './dibujo';
import {
  conUnidad,
  decirFechas,
  decirMedidas,
  nombreCorto,
  nombreLargo,
} from './frases-de-graficas';
import { fondosDelMapa, nivelDe } from './mapa-calor';
import { Elemento, FichaGrafica, Grafica, MedidaDeGrafica, Punto, Serie } from './tipos';

const ficha = (cambios: Partial<FichaGrafica> = {}): FichaGrafica => ({
  ...graficaNueva(),
  nombre: 'Palabras',
  ...cambios,
});
const mide = (
  medida: MedidaDeGrafica['medida'],
  mas: Partial<MedidaDeGrafica> = {},
): MedidaDeGrafica => ({
  medida,
  campo: null,
  calculo: 'suma',
  forma: 'barras',
  color: null,
  ...mas,
});
/** Con un valor por medida. Casi todas las pruebas tienen una sola. */
const punto = (
  clave: string | null,
  valor: number | null | (number | null)[],
  mas: Partial<Punto> = {},
): Punto => ({
  clave,
  valores: Array.isArray(valor) ? valor : [valor],
  nombre: null,
  color: null,
  ...mas,
});
const serie = (puntos: Punto[], mas: Partial<Serie> = {}): Serie => ({
  puntos,
  totales: [900],
  desde: '2026-12-04',
  hasta: '2027-01-02',
  ...mas,
});

describe('lo que se puede combinar en una gráfica', () => {
  it('no une con una línea lo que no tiene orden', () => {
    expect(formasPara('hora')).toEqual(['barras', 'lineas', 'area']);
    expect(formasPara('proyecto')).toEqual(['barras']);
    const enLinea = ficha({ medidas: [mide('escritas', { forma: 'lineas' })] });
    expect(ajustar({ ...enLinea, agrupacion: 'proyecto' }).medidas[0].forma).toBe('barras');
  });

  it('solo agrupa como valga para todas las medidas', () => {
    expect(agrupacionesPara('ejes', [mide('metas')])).not.toContain('hora');
    expect(agrupacionesPara('ejes', [mide('escritas'), mide('campo')])).not.toContain('hora');
    expect(agrupacionesPara('ejes', [mide('escritas'), mide('tiempo')])).not.toContain(
      'aplicacion',
    );
    expect(agrupacionesPara('tabla', [mide('avance')])).toContain('aplicacion');
    expect(agrupacionesPara('dispersion', [])).toEqual(['dia', 'semana', 'mes']);
  });

  it('solo acumula con fechas, y el ritmo no se suma', () => {
    expect(calculosPara('ejes', 'escritas', 'mes')).toContain('acumulado');
    expect(calculosPara('ejes', 'escritas', 'hora')).not.toContain('acumulado');
    expect(calculosPara('cifra', 'escritas', 'dia')).not.toContain('acumulado');
    expect(calculosPara('dispersion', 'escritas', 'dia')).not.toContain('acumulado');
    expect(calculosPara('ejes', 'ritmo', 'dia')).toEqual(['suma']);
  });

  it('cada tipo lleva las medidas que le tocan', () => {
    const tres = ficha({ medidas: [mide('escritas'), mide('tiempo'), mide('ritmo')] });
    expect(ajustar({ ...tres, tipo: 'cifra' }).medidas).toHaveLength(1);
    expect(ajustar({ ...tres, tipo: 'dispersion' }).medidas).toHaveLength(2);
    // La dispersión necesita otra, y se propone.
    const sola = ajustar(ficha({ tipo: 'dispersion', agrupacion: 'hora' }));
    expect(sola.medidas.map(({ medida }) => medida)).toEqual(['escritas', 'tiempo']);
    expect(sola.agrupacion).toBe('dia');
  });

  it('al añadir propone la primera que falta, en línea sobre las barras', () => {
    const dos = anadirMedida(ficha());
    expect(dos.medidas[1]).toEqual(mide('tiempo', { forma: 'lineas' }));
    // Por aplicación no se sabe el tiempo.
    const porAplicacion = anadirMedida(ficha({ agrupacion: 'aplicacion' }));
    expect(porAplicacion.medidas[1]).toEqual(mide('avance'));
  });

  it('una circular solo reparte lo que suma, y nunca por etiquetas', () => {
    const acumulada = ficha({ medidas: [mide('escritas', { calculo: 'acumulado' })] });
    const circular = ajustar({ ...acumulada, tipo: 'circular' });
    expect(circular.agrupacion).toBe('proyecto');
    expect(circular.medidas).toEqual([mide('escritas')]);
    // El ritmo no se reparte: se cambia por otra que sí.
    const deRitmo = ajustar(ficha({ tipo: 'circular', medidas: [mide('ritmo'), mide('tiempo')] }));
    expect(deRitmo.medidas).toEqual([mide('tiempo')]);
    const deAvance = ajustar(ficha({ tipo: 'circular', medidas: [mide('avance')] }));
    expect(deAvance.medidas).toEqual([mide('escritas')]);
    expect(agrupacionesPara('circular', [mide('tiempo')])).toEqual(['proyecto', 'plantilla']);
  });

  it('un mapa de calor va por horas y solo lleva lo que tiene hora', () => {
    const mapa = ajustar(ficha({ tipo: 'mapa_calor', medidas: [mide('metas'), mide('ritmo')] }));
    expect(mapa.agrupacion).toBe('hora');
    expect(mapa.medidas).toEqual([mide('ritmo')]);
  });

  it('no deja dos medidas iguales', () => {
    const medidas = [mide('escritas', { calculo: 'acumulado' }), mide('escritas')];
    const { medidas: quedan } = ajustar(ficha({ medidas, agrupacion: 'hora' }));
    expect(quedan.map(({ calculo }) => calculo)).toEqual(['suma', 'media']);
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
    const decir = (...medidas: MedidaDeGrafica[]) => decirMedidas(ficha({ medidas }), campos);
    expect(decir(mide('ritmo'))).toBe('Ritmo por día');
    expect(decir(mide('campo', { campo: 30 }))).toBe('Páginas por día');
    expect(decir(mide('campo', { campo: 31 }))).toBe('Campo borrado por día');
    expect(decir(mide('escritas', { calculo: 'media' }))).toBe('Palabras escritas (media) por día');
    expect(decir(mide('escritas'), mide('tiempo'), mide('campo', { campo: 30 }))).toBe(
      'Palabras escritas, tiempo trabajado y Páginas por día',
    );
    const metas = ficha({ tipo: 'cifra', medidas: [mide('metas')] });
    expect(decirMedidas(metas, [])).toBe('Metas alcanzadas');
    const relacion = ficha({ tipo: 'dispersion', medidas: [mide('tiempo'), mide('escritas')] });
    expect(decirMedidas(relacion, [])).toBe('Palabras escritas según tiempo trabajado, por día');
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
    expect(nombreLargo(punto('2-15', 1), 'hora', serie([]))).toBe('Miércoles, de 15:00 a 16:00');
    const mapa = ficha({ tipo: 'mapa_calor', agrupacion: 'hora', medidas: [mide('tiempo')] });
    expect(decirMedidas(mapa, [])).toBe('Tiempo trabajado por día de la semana y hora');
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
    series: ['#0d9488', '#ea580c', '#7c3aed', '#9d174d', '#0c5a94'],
    calor: ['#e8eded', '#b5e3dc', '#6cc5ba', '#249a8d', '#0b5f58'],
    texto: '#111111',
    apagado: '#666666',
    borde: '#dddddd',
    tarjeta: '#ffffff',
    letra: 'Segoe UI',
  };
  interface Eje {
    type: string;
    name?: string;
    show?: boolean;
    position?: string;
    min?: number;
    max?: number;
    axisLabel: { formatter: (valor: number) => string };
  }
  interface Dibujo {
    animation: boolean;
    xAxis: Eje | Eje[];
    yAxis: Eje | Eje[];
    tooltip: { formatter: (senalado: unknown) => HTMLElement };
    series: {
      type: string;
      yAxisIndex?: number;
      showSymbol?: boolean;
      areaStyle?: object;
      itemStyle?: { color: string };
      data: {
        name: string;
        value: number | null | number[];
        itemStyle?: { color: string; borderRadius: number[] };
      }[];
    }[];
  }
  const pintar = (una: FichaGrafica, datos: Serie, quieto = false, alto = 200) =>
    dibujar(
      una,
      datos,
      una.medidas.map(({ medida }) => medida),
      tinta,
      { ancho: 400, alto },
      quieto,
    ) as unknown as Dibujo;
  const ejes = (eje: Eje | Eje[]) => [eje].flat();
  const con = (...medidas: MedidaDeGrafica[]) => ficha({ medidas });

  it('pasa los tiempos a minutos o a horas', () => {
    const corta = pintar(con(mide('tiempo')), serie([punto('2026-12-07', 1800)]));
    expect(corta.series[0].data[0].value).toBe(30);
    expect(ejes(corta.yAxis)[0].axisLabel.formatter(30)).toBe('30 min');
    const larga = pintar(con(mide('tiempo')), serie([punto('2026-12-07', 9000)]));
    expect(larga.series[0].data[0].value).toBe(2.5);
    expect(ejes(larga.yAxis)[0].axisLabel.formatter(2.5)).toBe('2,5 h');
  });

  it('lo que tiene nombre va tumbado, con su color, y solo lo que cabe', () => {
    const puntos = [
      punto('1', 600, { nombre: 'Novela', color: '#7c3aed' }),
      punto('2', 200, { nombre: 'Diario' }),
      punto(null, 100),
    ];
    const una = ficha({
      agrupacion: 'proyecto',
      medidas: [mide('escritas', { color: '#aa3366' })],
    });
    const entero = pintar(una, serie(puntos));
    expect(ejes(entero.xAxis)[0].type).toBe('value');
    expect(entero.series[0].data.map(({ itemStyle }) => itemStyle?.color)).toEqual([
      '#7c3aed',
      '#aa3366',
      '#666666',
    ]);
    expect(pintar(una, serie(puntos), false, 60).series[0].data).toHaveLength(2);
    // Con dos medidas cada fila ocupa más, y el color dice qué medida es.
    const dobles = puntos.map((uno) => ({ ...uno, valores: [5, 6] }));
    const dos = pintar(
      { ...una, medidas: [mide('escritas'), mide('tiempo')] },
      serie(dobles),
      false,
      90,
    );
    expect(dos.series.map(({ data }) => data.length)).toEqual([2, 2]);
    expect(dos.series.map(({ data }) => data[0].itemStyle?.color)).toEqual(['#0d9488', '#ea580c']);
    expect(puntosQueSeVen(ficha(), puntos, 10)).toHaveLength(3);
  });

  it('redondea el lado al que crece la barra', () => {
    const { series } = pintar(
      con(mide('avance')),
      serie([punto('2026-12-07', 10), punto('2026-12-08', -10)]),
    );
    expect(series[0].data.map(({ itemStyle }) => itemStyle?.borderRadius)).toEqual([
      [4, 4, 0, 0],
      [0, 0, 4, 4],
    ]);
  });

  it('una línea deja el hueco de lo que no se sabe y marca los puntos sueltos', () => {
    const { series, yAxis } = pintar(
      con(mide('metas', { forma: 'area' })),
      serie([punto('2026-12-07', 50), punto('2026-12-08', null), punto('2026-12-09', 100)]),
    );
    expect(series[0].type).toBe('line');
    expect(series[0].data[1].value).toBeNull();
    expect(series[0].showSymbol).toBe(true);
    expect(series[0].areaStyle).toBeDefined();
    expect(ejes(yAxis)[0].max).toBe(100);
  });

  it('las que se cuentan igual comparten escala, y solo hay dos ejes', () => {
    const { series, yAxis } = pintar(
      con(
        mide('escritas'),
        mide('tiempo', { forma: 'lineas' }),
        mide('borradas'),
        mide('sesiones', { forma: 'area' }),
      ),
      serie([punto('2026-12-07', [600, 1800, 40, 1])]),
    );
    expect(series.map(({ type }) => type)).toEqual(['bar', 'line', 'bar', 'line']);
    expect(series.map(({ yAxisIndex }) => yAxisIndex)).toEqual([0, 1, 0, 2]);
    expect(ejes(yAxis).map(({ show, position }) => [show, position])).toEqual([
      [true, 'left'],
      [true, 'right'],
      [false, 'right'],
    ]);
    expect(ejes(yAxis)[0].name).toBe('palabras');
    expect(series[1].itemStyle?.color).toBe('#ea580c');
  });

  it('si una baja de cero, el cero de todas queda a la misma altura', () => {
    const { yAxis } = pintar(
      con(mide('avance'), mide('tiempo')),
      serie([punto('2026-12-07', [300, 3600]), punto('2026-12-08', [-100, 1800])]),
    );
    const cero = ejes(yAxis).map(({ min = 0, max = 0 }) => -min / (max - min));
    expect(cero[0]).toBeCloseTo(0.25);
    expect(cero[1]).toBeCloseTo(0.25);
    const [palabras, tiempo] = ejes(yAxis);
    expect(palabras.max).toBeGreaterThanOrEqual(300);
    expect(tiempo.max).toBeGreaterThanOrEqual(60);
    // Un tiempo no baja de cero.
    expect(tiempo.axisLabel.formatter(-20)).toBe('');
    expect(palabras.axisLabel.formatter(-20)).toBe('-20');
  });

  it('en la dispersión, la primera va a lo ancho y los días sin nada no salen', () => {
    const relacion = ficha({
      tipo: 'dispersion',
      medidas: [mide('tiempo'), mide('ritmo')],
    });
    const { series, xAxis, tooltip } = pintar(
      relacion,
      serie([
        punto('2026-12-07', [0, null]),
        punto('2026-12-08', [1800, 600]),
        punto('2026-12-09', [0, 0]),
      ]),
    );
    expect(series[0].type).toBe('scatter');
    expect(series[0].data).toEqual([{ name: '2026-12-08', value: [30, 600] }]);
    expect(ejes(xAxis)[0].name).toBe('tiempo');
    expect(tooltip.formatter({ dataIndex: 0 }).textContent).toContain('8 de diciembre');
  });

  it('el globo dice todas las cifras y escribe los nombres como texto', () => {
    const malo = punto('1', 600, { nombre: '<img src=x onerror=alert(1)>' });
    const { tooltip } = pintar(ficha({ agrupacion: 'proyecto' }), serie([malo]));
    const globo = tooltip.formatter([{ dataIndex: 0 }]);
    expect(globo.querySelector('img')).toBeNull();
    expect(globo.textContent).toBe('600 palabras<img src=x onerror=alert(1)>');
    const dos = pintar(
      con(mide('escritas'), mide('tiempo')),
      serie([punto('2026-12-07', [600, 1800])]),
    ).tooltip.formatter([{ dataIndex: 0 }]);
    expect(dos.textContent).toContain('600 palabras escritas');
    expect(dos.textContent).toContain('30:00 tiempo');
    expect(dos.querySelectorAll('.muestra')).toHaveLength(2);
  });

  it('una circular junta en «Otros» las que pasan de cinco', () => {
    const cosa = (numero: number, valor: number) =>
      punto(String(numero), valor, { nombre: `Cosa ${numero}` });
    const cinco = [1, 2, 3, 4, 5].map((numero) => cosa(numero, 100));
    expect(partesDe([...cinco, cosa(6, 0)])).toHaveLength(5);
    const partes = partesDe([...cinco, cosa(6, 30), cosa(7, 20)]);
    expect(partes).toHaveLength(6);
    expect(partes[5]).toEqual(punto(OTROS, 50, { nombre: 'Otros (2)' }));

    const una = ficha({ tipo: 'circular', agrupacion: 'plantilla' });
    const datos = serie([...cinco, cosa(6, 30), cosa(7, 20)], { totales: [550] });
    const { series, tooltip } = pintar(una, datos);
    expect(series[0].data.map(({ value }) => value)).toEqual([100, 100, 100, 100, 100, 50]);
    expect(tooltip.formatter({ dataIndex: 5 }).textContent).toBe('50 palabrasOtros (2) · 9 %');
  });

  it('cada parte conserva su color aunque falten otras', () => {
    const partes = [
      punto('7', 9),
      punto('2', 5),
      punto(null, 3),
      punto('4', 1, { color: '#111111' }),
    ];
    const [siete, dos, nada, conColor] = coloresDePartes(partes, tinta);
    // El 7 y el 2 piden el mismo: se lo queda el menor, y el otro coge uno libre.
    expect(dos).toBe('#7c3aed');
    expect(siete).toBe('#0d9488');
    expect([nada, conColor]).toEqual(['#666666', '#111111']);
    expect(coloresDePartes([punto('2', 5)], tinta)).toEqual(['#7c3aed']);
    // Si un proyecto ya lleva uno casi igual, tampoco se lo queda.
    const morado = punto('9', 8, { color: '#8040f0' });
    expect(coloresDePartes([morado, punto('2', 5)], tinta)).toEqual(['#8040f0', '#0d9488']);
  });

  it('sabe qué parte del anillo se ha pulsado', () => {
    // La primera es la mitad derecha.
    const partes = [punto('1', 50), punto('2', 25), punto('3', 25)];
    const en = (x: number, y: number) =>
      parteEn(partes, { ancho: 200, alto: 100 }, x, y)?.clave ?? null;
    expect(en(140, 50)).toBe('1');
    expect(en(70, 75)).toBe('2');
    expect(en(70, 25)).toBe('3');
    // El hueco y lo de fuera no son de ninguna.
    expect(en(100, 50)).toBeNull();
    expect(en(10, 50)).toBeNull();
  });

  it('en un mapa de calor el color va en proporción a la mejor hora', () => {
    expect([0, 1, 50, 51, 100].map((valor) => nivelDe(valor, 100))).toEqual([0, 1, 2, 3, 4]);
    expect([nivelDe(null, 100), nivelDe(-5, 100), nivelDe(0, 0)]).toEqual([0, 0, 0]);
    expect(fondosDelMapa('#000000', tinta)).toEqual([
      '#e8eded',
      '#bfbfbf',
      '#808080',
      '#404040',
      '#000000',
    ]);
    const puntos = Array.from({ length: 168 }, (_, lugar) =>
      punto(`${Math.floor(lugar / 24)}-${lugar % 24}`, lugar === 63 ? 80 : 0),
    );
    const mapa = ficha({ tipo: 'mapa_calor', agrupacion: 'hora' });
    const { series, tooltip } = pintar(mapa, serie(puntos));
    expect(series[0].data[63].value).toEqual([15, 2, 4]);
    expect(tooltip.formatter({ dataIndex: 63 }).textContent).toBe(
      '80 palabrasMiércoles, de 15:00 a 16:00',
    );
  });

  it('con menos movimiento no se anima', () => {
    expect(pintar(ficha(), serie([]), true).animation).toBe(false);
  });
});

describe('las gráficas en el panel', () => {
  const porDia: Grafica = { ...ficha(), id: 1, orden: 1, nombre: 'Por día' };
  const calendario: Calendario = { ...calendarioNuevo(), id: 1, orden: 2, nombre: 'Mi mes' };
  const deNovela: Grafica = {
    ...ficha({ filtros: { ...SIN_FILTROS, proyecto: 1 }, tipo: 'tabla' }),
    id: 2,
    orden: 3,
    nombre: 'De la novela',
  };
  const metas: Grafica = {
    ...ficha({ tipo: 'cifra', medidas: [mide('metas')] }),
    id: 3,
    orden: 4,
    nombre: 'Metas',
  };
  const sesiones = (cuantas: number): Elemento => ({
    sesiones: Array.from({ length: cuantas }, (_, lugar) => ({
      id: lugar + 1,
      proyecto: 'Novela',
      color: '#7c3aed',
      plantilla: null,
      inicio: 1_798_102_800,
      fin: 1_798_105_700,
      valores: [500],
    })) as unknown as Elemento['sesiones'],
    a_mano: [100],
  });

  const dobles = <T>(clase: { prototype: object }) =>
    Object.fromEntries(
      Object.getOwnPropertyNames(clase.prototype).map((nombre) => [nombre, vi.fn()]),
    ) as unknown as Mocked<T>;
  const panel = dobles<PanelService>(PanelService);
  const datos = dobles<DatosService>(DatosService);
  const sesion = signal(SIN_SESION);
  let pantalla: ComponentFixture<Panel>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const esperar = async (ms = 0) => {
    await new Promise((seguir) => setTimeout(seguir, ms));
    await pantalla.whenStable();
  };
  const boton = (texto: string, donde: HTMLElement = elemento()) =>
    [...donde.querySelectorAll('button')].find(
      (uno) => uno.textContent!.trim() === texto || uno.getAttribute('aria-label') === texto,
    )!;
  const pulsar = async (texto: string, donde?: HTMLElement) => {
    boton(texto, donde).click();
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
  const opciones = (nombre: string) =>
    [...elemento().querySelectorAll<HTMLOptionElement>(`[name=${nombre}] option`)]
      .filter(({ disabled }) => !disabled)
      .map(({ value }) => value);
  const filtrar = async (proyecto: string) => {
    const suyo = elemento().querySelector<HTMLSelectElement>('select.de-proyecto')!;
    suyo.value = proyecto;
    suyo.dispatchEvent(new Event('change'));
    await esperar();
    await pulsar('Aplicar filtros');
  };
  const nombres = () =>
    [...elemento().querySelectorAll('.tarjetas h2')].map((uno) => uno.textContent!.trim());
  const grafica = (id: number) =>
    elemento().querySelector<HTMLElement>(`[data-tarjeta="grafica-${id}"]`)!;
  const filas = (id: number) => grafica(id).querySelectorAll('tbody tr').length;
  const crear = async () => {
    await pulsar('Nueva tarjeta');
    elemento().querySelectorAll<HTMLButtonElement>('app-nueva-tarjeta .globo button')[1].click();
    await esperar();
  };
  const abrir = async () => {
    pantalla = TestBed.createComponent(Panel);
    await esperar();
    await esperar(130);
    await esperar();
  };

  beforeAll(simularGlobos);

  beforeEach(() => {
    vi.resetAllMocks();
    // jsdom no mide nada.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    Element.prototype.scrollIntoView = vi.fn();
    document.documentElement.classList.add('quieto');
    sesion.set(SIN_SESION);
    datos.proyectos.mockResolvedValue([
      { id: 1, nombre: 'Novela' } as Proyecto,
      { id: 2, nombre: 'Diario' } as Proyecto,
    ]);
    datos.campos.mockResolvedValue([{ id: 30, nombre: 'Páginas', proyecto_id: 1 } as Campo]);
    datos.plantillas.mockResolvedValue([]);
    datos.etiquetas.mockResolvedValue([]);
    datos.objetivos.mockResolvedValue([]);
    datos.alGuardar.mockResolvedValue(vi.fn());
    panel.filtros.mockResolvedValue(SIN_FILTROS);
    panel.fechas.mockResolvedValue({ periodo: 'ultimos30', desde: null, hasta: null });
    panel.calendarios.mockResolvedValue([calendario]);
    panel.dias.mockResolvedValue([]);
    panel.graficas.mockResolvedValue([porDia, deNovela, metas]);
    panel.serie.mockResolvedValue(
      serie([punto('2026-12-07', 600), punto('2026-12-08', 300)], { hasta: hoy() }),
    );
    panel.elemento.mockResolvedValue(sesiones(1));
    TestBed.configureTestingModule({
      // Sin ECharts: jsdom no dibuja. Se mira en `pruebas-app/vista/graficas.mjs`.
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        { provide: PanelService, useValue: panel },
        { provide: DatosService, useValue: datos },
        { provide: NucleoService, useValue: { sesion } },
        { provide: SonidoService, useValue: { tocar: vi.fn() } },
      ],
    });
  });
  afterAll(() => vi.unstubAllGlobals());

  it('van mezcladas con los calendarios, con su total, sus fechas y lo que cuentan', async () => {
    await abrir();
    expect(nombres()).toEqual(['Por día', 'Mi mes', 'De la novela', 'Metas']);
    expect(grafica(1).textContent).toContain('Palabras escritas por día');
    expect(grafica(1).querySelector('.totales')!.textContent).toContain('900 palabras');
    expect(grafica(2).textContent).toContain('Novela');
    expect(filas(2)).toBe(2);
    expect(grafica(3).querySelector('.enorme')!.textContent).toContain('%');
    expect(grafica(3).classList).toContain('baja');
  });

  it('se ordenan junto con los calendarios', async () => {
    await abrir();
    const asa = grafica(1).querySelector<HTMLElement>('.asa')!;
    asa.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await esperar();
    expect(nombres().slice(0, 2)).toEqual(['Mi mes', 'Por día']);
    expect(panel.ordenar).toHaveBeenCalledExactlyOnceWith([
      { clase: 'calendario', id: 1 },
      { clase: 'grafica', id: 1 },
      { clase: 'grafica', id: 2 },
      { clase: 'grafica', id: 3 },
    ]);
  });

  it('una que se dibuja también se puede ver en tabla', async () => {
    await abrir();
    expect(grafica(1).querySelector('table')).toBeNull();
    await pulsar('Ver en tabla');
    expect(filas(1)).toBe(2);
    await pulsar('Ver la gráfica');
    expect(grafica(1).querySelector('table')).toBeNull();
  });

  it('con varias medidas dice cuál es cada una y da una columna a cada una', async () => {
    const medidas = [mide('escritas'), mide('tiempo', { forma: 'lineas', color: '#aa3366' })];
    panel.graficas.mockResolvedValue([{ ...porDia, medidas }]);
    panel.serie.mockResolvedValue(
      serie([punto('2026-12-07', [600, 1800])], { totales: [600, 1800] }),
    );
    await abrir();
    const leyenda = [...grafica(1).querySelectorAll('.totales > li')];
    expect(leyenda.map((una) => una.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Palabras escritas 600 palabras',
      'Tiempo trabajado 30:00',
    ]);
    const muestras = [...grafica(1).querySelectorAll<HTMLElement>('.totales .muestra')];
    expect(muestras.map((una) => una.style.getPropertyValue('--color'))).toEqual([
      'var(--chart-1)',
      '#aa3366',
    ]);
    await pulsar('Ver en tabla');
    const columnas = [...grafica(1).querySelectorAll('thead th')].map((una) => una.textContent);
    expect(columnas).toEqual(['Día', 'Palabras escritas', 'Tiempo trabajado']);
    const cifras = [...grafica(1).querySelectorAll('tbody td')].map((una) => una.textContent);
    expect(cifras).toEqual(['600', '30:00']);
  });

  it('al pulsar una fila deja solo esa, con sus sesiones, y se puede volver', async () => {
    await abrir();
    await pulsar('Ver en tabla');
    await pulsar('Lunes, 7 de diciembre de 2026', grafica(1));
    await esperar();
    expect(panel.elemento.mock.lastCall![4]).toBe('2026-12-07');
    const texto = grafica(1).querySelector('table')!.textContent;
    expect(texto).toContain('600 palabras');
    expect(texto).not.toContain('300 palabras');
    expect(texto).toContain('500 palabras');
    expect(texto).toContain('Añadido a mano');
    expect(document.activeElement?.classList).not.toContain('asa');
    await pulsar('Ver la tabla entera');
    expect(filas(1)).toBe(2);
    await pulsar('Martes, 8 de diciembre de 2026', grafica(1));
    await pulsar('Ver la gráfica', grafica(1));
    expect(grafica(1).querySelector('table')).toBeNull();
  });

  it('no pinta de golpe las sesiones de un proyecto entero', async () => {
    panel.elemento.mockResolvedValue(sesiones(50));
    await abrir();
    await pulsar('Martes, 8 de diciembre de 2026', grafica(2));
    await esperar();
    const cuantas = () => grafica(2).querySelectorAll('.cuando').length;
    expect(cuantas()).toBe(20);
    await pulsar('Ver 20 más');
    await pulsar('Ver 10 más');
    expect(cuantas()).toBe(50);
  });

  it('si con otras fechas ya no está lo que se pulsó, vuelve a la tabla entera', async () => {
    await abrir();
    await pulsar('Martes, 8 de diciembre de 2026', grafica(2));
    panel.serie.mockResolvedValue(serie([punto('2026-12-20', 50), punto('2026-12-21', 20)]));
    window.dispatchEvent(new Event('focus'));
    await esperar();
    await esperar();
    expect(filas(2)).toBe(2);
    expect(boton('Ver la tabla entera')).toBeUndefined();
  });

  it('esconde la de otro proyecto y dice cuál', async () => {
    await abrir();
    await filtrar('2');
    expect(nombres()).toEqual(['Por día', 'Mi mes', 'Metas']);
    expect(elemento().querySelector('.aviso')!.textContent).toContain('«De la novela»');
  });

  it('una desvinculada no vuelve a leer al tocar los filtros', async () => {
    panel.graficas.mockResolvedValue([{ ...porDia, desvinculada: true }]);
    await abrir();
    panel.serie.mockClear();
    await filtrar('2');
    expect(nombres()).toEqual(['Por día', 'Mi mes']);
    expect(panel.serie).not.toHaveBeenCalled();
  });

  it('al estirarla no vuelve a leer, y se guarda su tamaño', async () => {
    await abrir();
    panel.serie.mockClear();
    const esquina = grafica(1).querySelector<HTMLElement>('.esquina')!;
    esquina.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await esperar();
    expect(panel.cambiarTamano).toHaveBeenCalledExactlyOnceWith(
      { clase: 'grafica', id: 1 },
      { ancho: 3, alto: 1 },
    );
    expect(panel.serie).not.toHaveBeenCalled();
  });

  it('al configurar cambia según se rellena y solo ofrece lo que vale', async () => {
    await abrir();
    await crear();
    await cambiar('forma_0', 'lineas');
    await cambiar('agrupacion', 'proyecto');
    expect(panel.serie.mock.lastCall![0]).toMatchObject({ agrupacion: 'proyecto' });
    expect(campo('forma_0')).toBeNull();
    await cambiar('agrupacion', 'hora');
    await cambiar('medida_0', 'ritmo');
    expect(campo('calculo_0')).toBeNull();
    await cambiar('medida_0', 'campo');
    expect(campo('campo_0').value).toBe('30');
    expect(opciones('agrupacion')).not.toContain('hora');

    await cambiar('nombre', 'Páginas al día', 'input');
    elemento()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await esperar();
    const medidas = [mide('campo', { campo: 30 })];
    expect(panel.guardarGrafica).toHaveBeenCalledExactlyOnceWith(
      null,
      ficha({ nombre: 'Páginas al día', medidas }),
    );
    expect(elemento().querySelector('form')).toBeNull();
  });

  it('añade medidas distintas, hasta cuatro, y las quita', async () => {
    await abrir();
    await crear();
    await pulsar('Añadir otra medida');
    expect(campo('medida_1').value).toBe('tiempo');
    // La misma medida vale si es con otro cálculo.
    await cambiar('medida_1', 'escritas');
    expect(campo('calculo_1').value).toBe('media');
    expect(opciones('calculo_1')).not.toContain('suma');
    expect(campo('calculo_0').value).toBe('suma');
    await pulsar('Añadir otra medida');
    await pulsar('Añadir otra medida');
    expect(boton('Añadir otra medida')).toBeUndefined();
    await pulsar('Quitar «Palabras escritas (media)»');
    await esperar(170);
    await esperar();
    const { medidas } = panel.serie.mock.lastCall![0];
    expect(medidas.map(({ medida }) => medida)).toEqual(['escritas', 'tiempo', 'sesiones']);
  });

  it('la de dispersión pide siempre dos', async () => {
    await abrir();
    await crear();
    await cambiar('tipo', 'dispersion');
    expect(elemento().querySelector('form')!.textContent).toContain('A lo ancho');
    expect(campo('medida_1')).not.toBeNull();
    expect(boton('Añadir otra medida')).toBeUndefined();
    expect(opciones('agrupacion')).toEqual(['dia', 'semana', 'mes']);
  });

  it('cambiar el color o la forma no vuelve a leer', async () => {
    await abrir();
    await pulsar('Configurar «Por día»');
    panel.serie.mockClear();
    await cambiar('color_0', '#aa3366', 'input');
    await cambiar('forma_0', 'area');
    expect(panel.serie).not.toHaveBeenCalled();
    await pulsar('Guardar gráfica');
    expect(panel.guardarGrafica.mock.lastCall![1].medidas).toEqual([
      mide('escritas', { color: '#aa3366', forma: 'area' }),
    ]);
  });

  it('duplica sin el número y borra', async () => {
    await abrir();
    await pulsar('Duplicar «Por día»');
    const [id, copia] = panel.guardarGrafica.mock.lastCall!;
    expect(id).toBeNull();
    expect(copia).not.toHaveProperty('id');
    await pulsar('Borrar «Por día»');
    expect(panel.borrar).toHaveBeenCalledExactlyOnceWith({ clase: 'grafica', id: 1 });
  });

  it('con la sesión ofuscada no deja leer lo de hoy', async () => {
    sesion.set({ ...SIN_SESION, ofuscada: true });
    await abrir();
    const total = () => grafica(1).querySelector('.totales .cifra')!.classList;
    expect(total()).toContain('ofuscado');
    panel.serie.mockResolvedValue(serie([punto('2026-12-07', 600)], { hasta: masDias(hoy(), -3) }));
    window.dispatchEvent(new Event('focus'));
    await esperar();
    await esperar();
    expect(total()).not.toContain('ofuscado');
  });

  it('si falla lo dice, y sin datos también', async () => {
    panel.serie.mockResolvedValue(serie([], { totales: [null] }));
    await abrir();
    expect(grafica(1).textContent).toContain('No hay nada en estas fechas');
    panel.serie.mockRejectedValue('No se ha podido leer.');
    window.dispatchEvent(new Event('focus'));
    await esperar();
    await esperar();
    expect(grafica(1).textContent).toContain('No se ha podido leer.');
  });
});
