import {
  cantidad,
  cifraCorta,
  conHoras,
  enElResumen,
  explicar,
  loQueQueda,
  nombreDePlazo,
  paraHoy,
  progreso,
} from './frases';
import { EstadoPlazo, Situacion } from './tipos';

const PALABRAS = { medida: 'total' } as const;
const TIEMPO = { medida: 'tiempo' } as const;

/** Pepe Molina, del documento: 135 días para 57.700 palabras. */
const conFecha: EstadoPlazo = {
  plazo: { tipo: 'fecha', valor: '2027-06-30' },
  estado: 'al_dia',
  total: 135,
  queda: 135,
  marca: 42_727.4,
  diferencia: 0,
  reparto: {
    por_dia: 427.4,
    minutos_al_dia: 42.7,
    por_semana: 2_137.03,
    por_mes: 9_291,
    por_hora: null,
    por_sesion: null,
    sesiones: 192.3,
  },
  acaba: '2027-06-30',
  previsto: null,
};
const pepe: Situacion = {
  estado: 'al_dia',
  hecho: 42_300,
  meta: 100_000,
  periodo: null,
  hoy_toca: true,
  cuota: { cantidad: 427.4, hecho: 0 },
  prevision: null,
  habitual: { por_hora: 600, por_dia: null, por_dia_escrito: null, a_mano: true },
  plazos: [conFecha],
};
const unico = { periodo: 'unico', desde: '2026-12-24' } as const;

describe('las frases de los objetivos', () => {
  it('escriben cada medida en su unidad', () => {
    expect(cantidad(1, PALABRAS)).toBe('1 palabra');
    expect(cantidad(1_200, PALABRAS)).toBe('1.200 palabras');
    expect(cantidad(3, { medida: 'sesiones' })).toBe('3 sesiones');
    expect(cantidad(7, { medida: 'campo', campo: 'Páginas' })).toBe('7 páginas');
    expect([45, 60, 90, 3_800].map(conHoras)).toEqual([
      '45 min',
      '1 h',
      '1 h 30 min',
      '63 h 20 min',
    ]);
    expect(cifraCorta(65.9, 'tiempo')).toBe('1:05');
  });

  it('el progreso solo llega al 100 % al cumplirse, y enseña el exceso', () => {
    expect(progreso(pepe, 'ambos', PALABRAS)).toBe('42.300 de 100.000 palabras · 42\u00a0%');
    expect(progreso({ hecho: 999, meta: 1_000 }, 'porcentaje', PALABRAS)).toBe('99\u00a0%');
    expect(progreso({ hecho: 1_040, meta: 1_000 }, 'porcentaje', PALABRAS)).toBe('104\u00a0%');
    expect(progreso({ hecho: 90.5, meta: 600 }, 'cantidad', TIEMPO)).toBe('1 h 30 min de 10 h');
  });

  it('al día, dicen la cuota de hoy', () => {
    expect(explicar(pepe, unico, PALABRAS)).toEqual(['Hoy te quedan 428 de 428 palabras.']);
    const casi = { ...pepe, cuota: { cantidad: 427.4, hecho: 427 } };
    expect(explicar(casi, unico, PALABRAS)).toEqual(['Hoy te queda 1 de 428 palabras.']);
    const hecha = { ...pepe, cuota: { cantidad: 427.4, hecho: 450 } };
    expect(explicar(hecha, unico, PALABRAS)).toEqual([
      'La cuota de hoy está hecha: 450 de 428 palabras.',
    ]);
    expect(explicar({ ...pepe, hoy_toca: false }, unico, PALABRAS)).toEqual([
      'Hoy no toca escribir.',
    ]);
  });

  it('con retraso, dicen cómo recuperarlo y cuándo se acabaría', () => {
    const plazo: EstadoPlazo = { ...conFecha, estado: 'con_retraso', diferencia: -899.5 };
    const situacion: Situacion = {
      ...pepe,
      estado: 'con_retraso',
      prevision: '2027-08-11',
      plazos: [plazo],
    };
    expect(explicar(situacion, unico, PALABRAS)).toEqual([
      'Vas 900 palabras por detrás. Con 428 palabras al día lo recuperas.',
      'Hoy te quedan 428 de 428 palabras.',
      'A tu ritmo acabas el 11/08/2027, 42 días tarde.',
    ]);
  });

  it('en riesgo, comparan lo que haría falta con lo que se suele hacer', () => {
    const situacion: Situacion = {
      ...pepe,
      estado: 'en_riesgo',
      habitual: { ...pepe.habitual, por_dia: 210.6 },
    };
    expect(explicar(situacion, unico, PALABRAS)[0]).toBe(
      'Harían falta 428 palabras al día y sueles hacer 210.',
    );
    const vacio = { ...conFecha.reparto, por_dia: null };
    const sinDias = { ...situacion, cuota: null, plazos: [{ ...conFecha, reparto: vacio }] };
    expect(explicar(sinDias, unico, PALABRAS)).toEqual([
      'No quedan días de escritura para llegar.',
    ]);
  });

  it('al acabar, dicen lo que faltó o lo que sobró', () => {
    const con = (estado: Situacion['estado'], hecho: number) =>
      explicar({ ...pepe, estado, hecho }, unico, PALABRAS);
    expect(con('agotado', 99_999)).toEqual(['Se acabó el plazo y falta 1 palabra.']);
    expect(con('cumplido', 100_040)).toEqual(['Has pasado la meta en 40 palabras.']);
    expect(con('cumplido', 100_000)).toEqual(['Has llegado a la meta.']);
    expect(con('por_empezar', 0)).toEqual(['Empieza el 24/12/2026.']);
  });

  it('nombran cada plazo y lo que queda de él', () => {
    expect(nombreDePlazo(conFecha.plazo, PALABRAS)).toBe('Antes del 30/06/2027');
    expect(loQueQueda(conFecha)).toBe('Quedan 135 días de escritura');
    const horas: EstadoPlazo = {
      ...conFecha,
      plazo: { tipo: 'horas', valor: 100 },
      total: 100,
      queda: 1,
    };
    expect(nombreDePlazo(horas.plazo, PALABRAS)).toBe('En 100 h como máximo');
    expect(loQueQueda(horas)).toBe('Queda 1 h de 100 h');
    const ritmo: EstadoPlazo = {
      ...conFecha,
      plazo: { tipo: 'ritmo_diario', valor: 500 },
      queda: 115.4,
      acaba: '2027-06-03',
    };
    expect(nombreDePlazo(ritmo.plazo, PALABRAS)).toBe('500 palabras al día');
    expect(loQueQueda(ritmo)).toBe('Acabas el 03/06/2027, en 116 días de escritura');
  });
});

describe('lo que toca hoy', () => {
  const con = (cambios: Partial<Situacion>): Situacion => ({ ...pepe, ...cambios });
  const ficha = { desde: '2027-01-15' };

  it('en el widget va en una frase', () => {
    const cuota = { cantidad: 427.4, hecho: 120 };
    expect(paraHoy(con({ cuota }), ficha, PALABRAS)).toBe('Hoy te quedan 308 palabras.');
    expect(paraHoy(con({ cuota, hoy_toca: false }), ficha, PALABRAS)).toBe('Hoy no toca escribir.');
    expect(paraHoy(con({ estado: 'por_empezar' }), ficha, PALABRAS)).toBe('Empieza el 15/01/2027.');
    expect(
      paraHoy(con({ estado: 'sin_plazo', cuota: null, plazos: [] }), ficha, PALABRAS),
    ).toBeNull();
  });

  it('en el resumen lleva el nombre, y calla si hoy no toca', () => {
    const linea = (cambios: Partial<Situacion>) =>
      enElResumen({ nombre: 'Quedan 1 y 2', situacion: con(cambios) }, PALABRAS);
    expect(linea({ cuota: { cantidad: 427.4, hecho: 427 } })).toBe(
      'Quedan 1 y 2: queda 1 palabra para hoy',
    );
    expect(linea({ cuota: { cantidad: 427.4, hecho: 428 } })).toBe(
      'Quedan 1 y 2: cuota de hoy hecha',
    );
    expect(linea({ cuota: { cantidad: 0, hecho: 0 } })).toBeNull();
    expect(linea({ cuota: null })).toBeNull();
    expect(linea({ hoy_toca: false })).toBeNull();
  });
});
