import { conMillares, diaConNombre, diaYMes, duracion, masDias, rellenar } from '../../../formato';
import { conPalabra } from '../../../objetivos/frases';
import { TEXTOS } from '../../../textos';
import { Campo } from '../../datos.service';
import { esProporcion } from './combinaciones';
import { Agrupacion, FichaGrafica, MedidaDeGrafica, MedidaGrafica, Punto, Serie } from './tipos';

const textos = TEXTOS.panel.graficas;

/** «Palabras, tiempo y sesiones». */
const JUNTAS = new Intl.ListFormat('es-ES', { type: 'conjunction' });

const DE_TIEMPO: readonly MedidaGrafica[] = ['tiempo', 'pausa', 'fuera'];

const MES_CORTO = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' });
const MES_Y_ANO = new Intl.DateTimeFormat('es-ES', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function esDeTiempo(medida: MedidaGrafica): boolean {
  return DE_TIEMPO.includes(medida);
}

/** Las que se cuentan de una en una: su media lleva un decimal. */
const CON_DECIMAL: readonly MedidaGrafica[] = ['sesiones', 'salidas', 'campo'];

/** El valor tal como se escribe. */
export function redondear(valor: number, medida: MedidaGrafica): number {
  return CON_DECIMAL.includes(medida) ? Math.round(valor * 10) / 10 : Math.round(valor);
}

/** Un valor con su unidad: «1.240 palabras», «42:10», «75 %» o «612 palabras por hora». */
export function conUnidad(valor: number | null, medida: MedidaGrafica): string {
  if (valor === null) return textos.nada;
  const redondo = redondear(valor, medida);
  if (esDeTiempo(medida)) return duracion(redondo);
  switch (medida) {
    case 'ritmo':
      return rellenar(textos.porHora, { valor: conMillares(redondo) });
    case 'metas':
      return rellenar(textos.porciento, { valor: conMillares(redondo) });
    case 'sesiones':
      return conPalabra(redondo, TEXTOS.panel.sesiones);
    case 'salidas':
      return conPalabra(redondo, textos.salidas);
    case 'campo':
      return conMillares(redondo);
    default:
      return conPalabra(redondo, TEXTOS.panel.palabras);
  }
}

/** Solo la cifra, para cuando ya se sabe en qué se cuenta. Los tiempos y los tantos por ciento, igual. */
export function sinUnidad(valor: number | null, medida: MedidaGrafica): string {
  if (valor === null || medida === 'metas' || esDeTiempo(medida)) return conUnidad(valor, medida);
  return conMillares(redondear(valor, medida));
}

/** En qué se cuenta. Las medidas que se cuentan igual comparten escala. */
export function unidadDe({ medida, campo }: MedidaDeGrafica): string {
  if (esDeTiempo(medida)) return 'tiempo';
  // Cada campo cuenta lo suyo: páginas, capítulos...
  if (medida === 'campo') return `campo ${campo}`;
  return medida in textos.unidades ? medida : 'palabras';
}

/** Cómo se llama un eje: «palabras». El de un campo propio, como el campo. */
export function nombreDelEje(una: MedidaDeGrafica, nombre: string): string {
  const unidad = unidadDe(una);
  return unidad in textos.unidades
    ? textos.unidades[unidad as keyof typeof textos.unidades]
    : nombre;
}

/** Qué es la cifra de toda la gráfica: «en total», «de media al día»... */
export function queEsElTotal({ medida, calculo }: MedidaDeGrafica): string {
  return esProporcion(medida) ? textos.enConjunto : textos.totales[calculo];
}

/** El nombre de una medida, con su cálculo si no es la suma: «Palabras escritas (media)». */
export function nombrarMedida(
  { medida, campo, calculo }: MedidaDeGrafica,
  campos: readonly Campo[],
): string {
  const delCampo = campos.find(({ id }) => id === campo)?.nombre ?? textos.campoPerdido;
  const nombre = medida === 'campo' ? delCampo : textos.medidas[medida];
  if (calculo === 'suma') return nombre;
  return rellenar(textos.conCalculo, {
    medida: nombre,
    calculo: textos.calculosCortos[calculo],
  });
}

/** Qué es cada grupo: «Proyecto», «Día»... En un mapa de calor son dos cosas. */
export function nombrarGrupo({
  tipo,
  agrupacion,
}: Pick<FichaGrafica, 'tipo' | 'agrupacion'>): string {
  return tipo === 'mapa_calor' ? textos.diaYHora : textos.agrupaciones[agrupacion];
}

/** Lo que enseña una gráfica: «Ritmo por hora del día». De una cifra, solo la medida. */
export function decirMedidas(
  { tipo, medidas, agrupacion }: FichaGrafica,
  campos: readonly Campo[],
): string {
  const nombres = medidas.map((una) => nombrarMedida(una, campos));
  // Detrás de la primera van en minúscula, salvo el nombre de un campo, que lo ha escrito él.
  const seguida = (lugar: number) =>
    medidas[lugar].medida === 'campo'
      ? nombres[lugar]
      : nombres[lugar][0].toLowerCase() + nombres[lugar].slice(1);
  if (tipo === 'cifra') return nombres[0];
  const grupo = nombrarGrupo({ tipo, agrupacion }).toLowerCase();
  if (tipo === 'dispersion') {
    return rellenar(textos.segun, { alta: nombres[1], ancha: seguida(0), grupo });
  }
  const todas = JUNTAS.format(nombres.map((nombre, lugar) => (lugar ? seguida(lugar) : nombre)));
  return rellenar(textos.por, { medida: todas, grupo });
}

/** «3 dic», o «dic 2026» si es un mes entero. */
function fechaDelEje(dia: string, deMes: boolean): string {
  const mes = MES_CORTO.format(Date.parse(dia));
  return deMes ? `${mes} ${dia.slice(0, 4)}` : `${Number(dia.slice(8))} ${mes}`;
}

/** El nombre de un punto en el eje, lo más corto posible. */
export function nombreCorto({ clave, nombre }: Punto, agrupacion: Agrupacion): string {
  switch (agrupacion) {
    case 'dia':
    case 'semana':
    case 'mes':
      return fechaDelEje(clave ?? '', agrupacion === 'mes');
    case 'dia_semana':
      return textos.diasDeLaSemana[Number(clave)].slice(0, 3);
    case 'hora':
      return String(clave);
    default:
      return nombre ?? textos.sin[agrupacion];
  }
}

/**
 * El nombre entero, para el globo y la tabla. Una semana o un mes que no se ven enteros dicen
 * desde qué día hasta cuál: si no, parecería que se ha escrito menos.
 */
export function nombreLargo(punto: Punto, agrupacion: Agrupacion, { desde, hasta }: Serie): string {
  const clave = punto.clave ?? '';
  const ano = (dia: string) => `${diaConNombre(dia)} de ${dia.slice(0, 4)}`;
  const tramo = (primero: string, ultimo: string) => {
    const a = primero < desde ? desde : primero;
    const b = ultimo > hasta ? hasta : ultimo;
    return { entero: a === primero && b === ultimo, a, b };
  };
  const delAl = (a: string, b: string) =>
    a === b ? ano(a) : rellenar(textos.delAl, { desde: diaYMes(a), hasta: diaYMes(b) });
  switch (agrupacion) {
    case 'dia':
      return ano(clave);
    case 'semana': {
      const { a, b } = tramo(clave, masDias(clave, 6));
      return delAl(a, b);
    }
    case 'mes': {
      // El día 1 del mes siguiente, menos uno.
      const ultimo = masDias(`${masDias(clave, 31).slice(0, 7)}-01`, -1);
      const { entero, a, b } = tramo(clave, ultimo);
      const mes = MES_Y_ANO.format(Date.parse(clave));
      return entero ? mes[0].toUpperCase() + mes.slice(1) : delAl(a, b);
    }
    case 'dia_semana':
      return textos.diasDeLaSemana[Number(clave)];
    case 'hora': {
      // En un mapa de calor la clave lleva delante el día de la semana.
      const [hora, dia] = clave.split('-').reverse();
      const aQueHora = rellenar(textos.deHora, { desde: hora, hasta: Number(hora) + 1 });
      if (dia === undefined) return aQueHora;
      return `${textos.diasDeLaSemana[Number(dia)]}, ${aQueHora.toLowerCase()}`;
    }
    default:
      return nombreCorto(punto, agrupacion);
  }
}

/** Las fechas que se ven: «Del 4 de diciembre al 2 de enero». Con el año, si no es este. */
export function decirFechas({ desde, hasta }: Serie, hoy: string): string {
  if (desde === hasta) return `${diaConNombre(desde)} de ${desde.slice(0, 4)}`;
  const esteAno = desde.slice(0, 4) === hoy.slice(0, 4) && hasta.slice(0, 4) === hoy.slice(0, 4);
  const cual = (dia: string) => (esteAno ? diaYMes(dia) : `${diaYMes(dia)} de ${dia.slice(0, 4)}`);
  return rellenar(textos.delAl, { desde: cual(desde), hasta: cual(hasta) });
}
