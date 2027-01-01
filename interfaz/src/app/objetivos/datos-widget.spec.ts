import { TEXTOS } from '../textos';
import { FORMAS, escribirDato } from './datos-widget';
import { EstadoPlazo, Objetivo, RepartoDelPlan, Situacion } from './tipos';

const PALABRAS = { medida: 'total' } as const;
const HOY = '2026-12-24';

const reparto: RepartoDelPlan = {
  por_dia: 427.4,
  minutos_al_dia: 42.7,
  por_semana: 2_137.03,
  por_mes: 9_291,
  por_hora: null,
  por_sesion: null,
  sesiones: 192.3,
};
/** Pepe Molina, del documento: 135 días de escritura para 57.700 palabras. */
const fecha: EstadoPlazo = {
  plazo: { tipo: 'fecha', valor: '2027-06-30' },
  estado: 'al_dia',
  total: 135,
  queda: 135,
  marca: 42_727.4,
  diferencia: 0,
  reparto,
  acaba: '2027-06-30',
  previsto: null,
};
const horas: EstadoPlazo = {
  ...fecha,
  plazo: { tipo: 'horas', valor: 100 },
  total: 100,
  queda: 64,
  reparto: { ...reparto, por_dia: null, por_semana: null, por_mes: null, por_hora: 901.5 },
  acaba: null,
};
const situacion: Situacion = {
  estado: 'al_dia',
  hecho: 42_300,
  meta: 100_000,
  periodo: null,
  hoy_toca: true,
  cuota: { cantidad: 427.4, hecho: 107 },
  prevision: '2027-07-02',
  habitual: { por_hora: 612.7, por_dia: 355, por_dia_escrito: 500, a_mano: false },
  plazos: [fecha, horas],
};

/** Escribe un dato de Pepe, con los cambios que se digan. */
function dice(dato: string, formato: string, cambios: Partial<Situacion> = {}, hoy = HOY) {
  const objetivo = {
    formato: 'cantidad',
    periodo: 'unico',
    desde: '2026-12-01',
    situacion: { ...situacion, ...cambios },
  } as Objetivo;
  return (
    escribirDato({ dato, formato }, objetivo, PALABRAS, hoy)?.replaceAll('\u00a0', ' ') ?? null
  );
}

describe('los datos de un objetivo en el widget', () => {
  it('lo que se lleva, como en el objetivo o de otra forma', () => {
    expect(dice('progreso', 'como_el_objetivo')).toBe('42.300 de 100.000 palabras');
    expect(dice('progreso', 'porcentaje')).toBe('42 %');
    expect(dice('progreso', 'ambos')).toBe('42.300 de 100.000 palabras · 42 %');
  });

  it('lo de hoy, y con una frase cuando no hay cuota', () => {
    expect(dice('hoy', 'frase')).toBe('Hoy te quedan 321 palabras');
    expect(dice('hoy', 'cantidad')).toBe('Hoy: 107 de 428 palabras');
    expect(dice('hoy', 'porcentaje')).toBe('Hoy: 25 %');
    expect(dice('hoy', 'porcentaje', { hoy_toca: false })).toBe('Hoy no toca escribir');
    expect(dice('hoy', 'cantidad', { cuota: null, plazos: [] })).toBeNull();
  });

  it('lo que falta suma 100 con lo que se lleva', () => {
    expect(dice('falta', 'cantidad')).toBe('Faltan 57.700 palabras');
    expect(dice('falta', 'porcentaje')).toBe('Falta el 58 %');
    expect(dice('falta', 'cantidad', { hecho: 99_999 })).toBe('Falta 1 palabra');
    expect(dice('falta', 'cantidad', { hecho: 100_000 })).toBeNull();
  });

  it('cuándo acaba', () => {
    expect(dice('fin', 'corta')).toBe('Acaba el 30/06/2027');
    expect(dice('fin', 'larga')).toBe('Acaba el miércoles, 30 de junio de 2027');
    expect(dice('fin', 'corta', {}, '2027-07-01')).toBe('Acabó el 30/06/2027');
    expect(dice('fin', 'corta', { plazos: [horas] })).toBeNull();
    // Sin plazo con fecha, el de su periodo.
    expect(dice('fin', 'corta', { plazos: [], periodo: [HOY, '2026-12-27'] })).toBe(
      'Acaba el 27/12/2026',
    );
  });

  it('el tiempo que queda', () => {
    expect(dice('tiempo', 'dias')).toBe('Quedan 188 días');
    expect(dice('tiempo', 'semanas')).toBe('Quedan 26 semanas y 6 días');
    expect(dice('tiempo', 'escritura')).toBe('Quedan 135 días de escritura');
    expect(dice('tiempo', 'semanas', {}, '2027-06-16')).toBe('Quedan 2 semanas');
    expect(dice('tiempo', 'semanas', {}, '2027-06-23')).toBe('Queda 1 semana');
    expect(dice('tiempo', 'semanas', {}, '2027-06-29')).toBe('Queda 1 día');
    expect(dice('tiempo', 'dias', {}, '2027-06-30')).toBe('Acaba hoy');
    expect(dice('tiempo', 'dias', {}, '2027-07-01')).toBeNull();
  });

  it('los máximos, la previsión y la ventaja', () => {
    expect(dice('gastado', 'cantidad')).toBe('Quedan 64 h de 100 h');
    expect(dice('gastado', 'porcentaje')).toBe('Gastado el 36 % de 100 h');
    expect(dice('gastado', 'cantidad', { plazos: [fecha] })).toBeNull();
    expect(dice('prevision', 'fecha')).toBe('A tu ritmo acabas el 02/07/2027');
    expect(dice('prevision', 'diferencia')).toBe('A tu ritmo acabas el 02/07/2027, 2 días tarde');
    expect(dice('ventaja', 'cantidad')).toBe('Vas justo por donde toca');
    const detras = { plazos: [{ ...fecha, diferencia: -1_900 }] };
    expect(dice('ventaja', 'cantidad', detras)).toBe('Vas 1.900 palabras por detrás');
    expect(dice('ventaja', 'porcentaje', detras)).toBe('Vas 1,9 % por detrás');
  });

  it('el ritmo que hace falta lo dice el plazo que lo sabe', () => {
    expect(dice('necesario', 'por_dia')).toBe('Necesitas 428 palabras al día');
    expect(dice('necesario', 'por_hora')).toBe('Necesitas 902 palabras por hora');
    expect(dice('necesario', 'por_sesion')).toBeNull();
    expect(dice('habitual', 'por_hora')).toBe('Tu ritmo: 612 palabras por hora');
    expect(dice('habitual', 'por_dia')).toBe('Tu ritmo: 355 palabras al día');
  });

  it('cumplido, no habla de lo que ya no hace falta', () => {
    const cumplido = { estado: 'cumplido', hecho: 100_000 } as const;
    for (const dato of ['falta', 'prevision', 'ventaja', 'necesario']) {
      for (const forma of FORMAS[dato as 'falta']) expect(dice(dato, forma, cumplido)).toBeNull();
    }
  });

  it('todas las formas tienen nombre', () => {
    for (const [dato, formas] of Object.entries(FORMAS)) {
      const nombres = TEXTOS.datosDelWidget.formas[dato as keyof typeof FORMAS];
      expect(Object.keys(nombres)).toEqual([...formas]);
    }
  });
});
