// Lo que el núcleo cuenta de los objetivos. Coincide con `crates/datos/src/objetivos.rs` y
// con `objetivo.rs` y `plan.rs` en `crates/nucleo/src`. Los días son textos: «2026-12-24».

export type Medida = 'total' | 'avance' | 'escritas' | 'tiempo' | 'sesiones' | 'dias' | 'campo';

export type Periodo = 'unico' | 'diario' | 'semanal' | 'mensual';

export type Formato = 'porcentaje' | 'cantidad' | 'ambos';

/** El límite para llegar a la meta. */
export type Plazo =
  | { tipo: 'fecha'; valor: string }
  | {
      tipo: 'horas' | 'sesiones' | 'dias_escritura' | 'ritmo_diario' | 'ritmo_semanal';
      valor: number;
    };

/**
 * Un dato que enseña el widget debajo de la barra y su forma. Cuáles hay está en
 * `datos-widget.ts`.
 */
export interface DatoElegido {
  dato: string;
  formato: string;
}

/** Lo que se rellena al crear o editar un objetivo. El tiempo va en minutos. */
export interface FichaObjetivo {
  nombre: string;
  /** Vacío: el de su proyecto. */
  color: string | null;
  medida: Medida;
  campo: number | null;
  proyecto: number | null;
  plantilla: number | null;
  aplicacion: number | null;
  etiquetas: number[];
  meta: number;
  periodo: Periodo;
  desde: string;
  plazos: Plazo[];
  /** Si se escribe cada día de la semana, desde el lunes. */
  semana: boolean[];
  minutos_sesion: number;
  /** Lo que se hace en una hora, mientras no haya sesiones para calcularlo. */
  ritmo_a_mano: number | null;
  formato: Formato;
}

export type EstadoObjetivo =
  | 'cumplido'
  | 'por_delante'
  | 'al_dia'
  | 'con_retraso'
  | 'en_riesgo'
  | 'agotado'
  | 'sin_plazo'
  | 'por_empezar';

/** El trabajo repartido de varias formas. Vacío lo que no se puede saber. */
export interface RepartoDelPlan {
  por_dia: number | null;
  minutos_al_dia: number | null;
  por_semana: number | null;
  por_mes: number | null;
  por_hora: number | null;
  por_sesion: number | null;
  sesiones: number | null;
}

export interface EstadoPlazo {
  plazo: Plazo;
  estado: EstadoObjetivo;
  /** En la unidad del plazo: días de escritura, horas o sesiones. */
  total: number;
  queda: number;
  /** Dónde se debería estar al acabar el día de hoy. */
  marca: number;
  /** Lo que se lleva de ventaja o, si es negativo, de retraso. */
  diferencia: number;
  reparto: RepartoDelPlan;
  acaba: string | null;
  /** Lo que se gastaría del plazo al ritmo habitual. */
  previsto: number | null;
}

/** El ritmo de los últimos 30 días. */
export interface Habitual {
  por_hora: number | null;
  por_dia: number | null;
  por_dia_escrito: number | null;
  /** Si no ha salido de las sesiones. */
  a_mano: boolean;
}

/** Cómo va un objetivo hoy. */
export interface Situacion {
  estado: EstadoObjetivo;
  hecho: number;
  meta: number;
  /** El primer y el último día del periodo actual. */
  periodo: [string, string] | null;
  hoy_toca: boolean;
  cuota: { cantidad: number; hecho: number } | null;
  prevision: string | null;
  habitual: Habitual;
  /** Primero el que manda. */
  plazos: EstadoPlazo[];
}

/** Un periodo que ya ha acabado. */
export interface Pasado {
  desde: string;
  hasta: string;
  hecho: number;
  meta: number;
  cumplido: boolean;
  /** Si tenía algún día de escritura. */
  tocaba: boolean;
}

export interface Objetivo extends FichaObjetivo {
  id: number;
  archivado: boolean;
  situacion: Situacion;
  anteriores: Pasado[];
  /** Si la sesión que hay abierta cuenta en él. */
  en_la_sesion: boolean;
  color_proyecto: string | null;
  nombre_campo: string | null;
  /** Lo que enseña de él el widget, en su orden. */
  datos_widget: DatoElegido[];
}

/** Para quién es libre un día, si lo es. */
export type Libre = 'este' | 'todos' | null;

export interface DiaDeObjetivo {
  dia: string;
  de_escritura: boolean;
  /** Si se escribe porque se ha puesto a mano: por su día de la semana no tocaría. */
  extra: boolean;
  /** El trabajo de cuántos días se hace en este. */
  jornadas: number;
  libre: Libre;
  hecho: number;
  /** Lo que toca hacer, de hoy en adelante. */
  previsto: number | null;
  /** Lo que tocaba hacer, en los días que ya han pasado. */
  tocaba: number | null;
  /** Solo en los diarios. */
  cumplido: boolean | null;
}

/**
 * Lo que había antes de cambiar unos días. Aquí solo se guarda para devolverlo: qué lleva cada
 * objetivo dentro es cosa de `traslados.rs`. Vacía si no ha cambiado nada.
 */
export interface Vuelta {
  libre_de_todos: [string, string] | null;
  objetivos: unknown[];
}

/** El mes de un objetivo, para verlos todos juntos. */
export interface MesDeObjetivo {
  objetivo: number;
  dias: DiaDeObjetivo[];
}

/** Una sesión que empezó en un periodo de un objetivo y siguió en el siguiente. */
export interface Compartida {
  objetivo: number;
  nombre: string;
  medida: Medida;
  campo: number | null;
  periodo: Periodo;
  sesion: number;
  empezo: string;
  /** El primer día del segundo periodo. */
  dia: string;
  /** Lo que hizo en él. */
  cantidad: number;
  marcada: boolean;
}
