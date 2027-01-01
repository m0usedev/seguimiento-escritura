import { Injectable, inject } from '@angular/core';
import { PreferenciasService } from './preferencias.service';
import { VENTANA } from './ventana';

/** Los grupos que se apagan por separado en los ajustes. `hitos` es el de los logros. */
type Grupo = 'botones' | 'hitos' | 'premios';

/** Cómo suena un golpe. Todo es opcional. */
interface Golpe {
  /** Segundos que espera antes de sonar. */
  en?: number;
  dura?: number;
  vol?: number;
  /** Frecuencia a la que resbala mientras se apaga. */
  hasta?: number;
  /** Cuánto se oye el armónico agudo. */
  brillo?: number;
}

/** Con lo que se construyen los sonidos. */
interface Instrumento {
  /** Un golpe afinado, tipo marimba. */
  nota(frecuencia: number, golpe?: Golpe): void;
  /** Un soplo de ruido: da el tacto de papel, tecla o madera. */
  roce(frecuencia: number, golpe?: Golpe): void;
}

/** Una escala pentatónica: suba lo que suba, nunca desafina. */
const ESCALA = [0, 2, 4, 7, 9];

/** La frecuencia de un escalón. El 0 es un sol, y cada cinco escalones sube una octava. */
export function grado(escalon: number): number {
  const semitonos = ESCALA[escalon % 5] + 12 * Math.floor(escalon / 5);
  return 392 * 2 ** (semitonos / 12);
}

/** Las recetas, sacadas de las dos demos de `docs/`. `i` sirve para subir el tono. */
const SONIDOS = {
  pulsar: receta('botones', ({ nota, roce }) => {
    roce(2600, { dura: 0.025, vol: 0.35 });
    nota(210, { dura: 0.06, vol: 0.3, hasta: 150 });
  }),
  pestana: receta('botones', ({ nota, roce }, i) => {
    roce(1500, { dura: 0.05, vol: 0.16 });
    nota(grado(i), { dura: 0.16, vol: 0.26 });
  }),
  abrir: receta('botones', ({ nota }) => {
    nota(grado(0), { dura: 0.1, vol: 0.25 });
    nota(grado(2), { en: 0.05, dura: 0.16, vol: 0.25 });
  }),
  cerrar: receta('botones', ({ nota }) => {
    nota(grado(2), { dura: 0.1, vol: 0.22 });
    nota(grado(0), { en: 0.05, dura: 0.14, vol: 0.22 });
  }),
  empezar: receta('botones', ({ nota }) => {
    nota(grado(0), { vol: 0.5 });
    nota(grado(3), { en: 0.09, vol: 0.5 });
  }),
  pausar: receta('botones', ({ nota }) => {
    nota(grado(3), { vol: 0.35 });
    nota(grado(0), { en: 0.09, vol: 0.35 });
  }),
  quitar: receta('botones', ({ nota, roce }) => {
    roce(1100, { dura: 0.12, vol: 0.3 });
    nota(440, { dura: 0.14, vol: 0.22, hasta: 220 });
  }),
  volver: receta('botones', ({ nota }) => nota(300, { dura: 0.14, vol: 0.3, hasta: 520 })),
  marcar: receta('botones', ({ nota, roce }) => {
    roce(2600, { dura: 0.02, vol: 0.25 });
    nota(300, { dura: 0.09, vol: 0.28, hasta: 420 });
  }),
  desmarcar: receta('botones', ({ nota, roce }) => {
    roce(2000, { dura: 0.02, vol: 0.25 });
    nota(300, { dura: 0.09, vol: 0.24, hasta: 210 });
  }),
  /** Se ha elegido algo en un desplegable. */
  elegir: receta('botones', ({ nota, roce }) => {
    roce(1500, { dura: 0.03, vol: 0.2 });
    nota(grado(2), { dura: 0.1, vol: 0.34 });
    nota(grado(4), { en: 0.05, dura: 0.16, vol: 0.34 });
  }),
  /** Un número ha subido o ha bajado: más agudo al subir. */
  numero: receta('botones', ({ nota, roce }, i) => {
    roce(2200, { dura: 0.015, vol: 0.2 });
    nota(grado(i), { dura: 0.05, vol: 0.2 });
  }),
  /** El ratón pasa por un día de un calendario. Suave, porque se oyen muchos seguidos. */
  dia: receta('botones', ({ nota }, i) =>
    nota(grado(i + 3), { dura: 0.09, vol: 0.09, brillo: 0.1 }),
  ),
  /** Se ha cogido algo para arrastrarlo. */
  coger: receta('botones', ({ nota, roce }) => {
    roce(1900, { dura: 0.03, vol: 0.3 });
    nota(300, { dura: 0.08, vol: 0.25, hasta: 420 });
  }),
  /** Lo arrastrado pasa por encima de un sitio en el que se puede dejar. */
  hueco: receta('botones', ({ nota }) => nota(grado(1), { dura: 0.06, vol: 0.16 })),
  soltar: receta('botones', ({ nota, roce }) => {
    nota(170, { dura: 0.12, vol: 0.6, hasta: 80, brillo: 0.05 });
    roce(900, { dura: 0.05, vol: 0.3 });
  }),
  /** Una barra de nivel ha pasado por uno de sus diez escalones. */
  nivel: receta('botones', ({ nota }, i) => nota(grado(i), { dura: 0.05, vol: 0.18 })),
  /** Un logro. Cada uno suena algo más agudo que el anterior. */
  hito: receta('hitos', ({ nota }, i) => {
    nota(grado(i % 8));
    nota(grado((i % 8) + 2), { en: 0.06, vol: 0.3 });
  }),
  premio: receta('premios', ({ nota }) => {
    [0, 2, 3, 5, 7].forEach((escalon, i) =>
      nota(grado(escalon), { en: i * 0.075, dura: 0.5, vol: 0.45 }),
    );
    nota(grado(0) / 2, { en: 0.3, dura: 0.9 });
  }),
  /** Un paso del recuento mientras sube una cifra. */
  paso: receta('premios', ({ nota }, i) => nota(grado(i), { dura: 0.08, vol: 0.24 })),
  /** La nota larga con la que acaba el recuento. */
  final: receta('premios', ({ nota }) => nota(grado(10), { dura: 0.5 })),
};

export type NombreSonido = keyof typeof SONIDOS;

function receta(grupo: Grupo, tocar: (instrumento: Instrumento, i: number) => void) {
  return { grupo, tocar };
}

/** Lo que tarda el audio en apagarse desde el último sonido. */
const HASTA_APAGAR = 2_000;

/** Los sonidos de la aplicación. Se generan con código, sin archivos. */
@Injectable({ providedIn: 'root' })
export class SonidoService {
  private readonly preferencias = inject(PreferenciasService).actuales;
  private readonly ventana = inject(VENTANA);

  private audio: AudioContext | null = null;
  private salida: GainNode | null = null;
  private apagado: ReturnType<typeof setTimeout> | undefined;

  /** Hace sonar algo, si su grupo está activado. `i` sube el tono en los que lo admiten. */
  tocar(nombre: NombreSonido, i = 0): void {
    if (!this.permitido(SONIDOS[nombre].grupo)) return;
    this.sonar(nombre, i, this.preferencias()[`volumen_${this.ventana}`]);
  }

  /** Hace sonar un logro con un volumen, para oír cómo queda. */
  probar(volumen: number): void {
    if (this.preferencias().silencio) return;
    this.sonar('hito', 2, volumen);
  }

  private sonar(nombre: NombreSonido, i: number, volumen: number): void {
    try {
      const { audio, salida } = this.encender(volumen);
      SONIDOS[nombre].tocar(instrumentoDe(audio, salida), i);
    } catch (error) {
      // Sin altavoces, por ejemplo. Todo lo que suena se ve también en pantalla.
      console.error(error);
    }
  }

  private permitido(grupo: Grupo): boolean {
    const preferencias = this.preferencias();
    if (preferencias.silencio) return false;
    const porGrupo = {
      botones: preferencias[`botones_${this.ventana}`],
      hitos: preferencias.hitos_widget,
      premios: preferencias[`premios_${this.ventana}`],
    };
    return preferencias[`sonido_${this.ventana}`] && porGrupo[grupo];
  }

  /** Prepara el audio la primera vez y lo despierta las demás. Se apaga solo. */
  private encender(volumen: number): { audio: AudioContext; salida: GainNode } {
    this.audio ??= new AudioContext();
    if (!this.salida) {
      this.salida = this.audio.createGain();
      // El compresor evita que varios golpes juntos suenen distorsionados.
      this.salida.connect(this.audio.createDynamicsCompressor()).connect(this.audio.destination);
    }
    const audio = this.audio;
    void audio.resume();
    this.salida.gain.value = (volumen / 100) ** 2;

    clearTimeout(this.apagado);
    this.apagado = setTimeout(() => void audio.suspend(), HASTA_APAGAR);
    return { audio, salida: this.salida };
  }
}

/** Los dos golpes con los que se hace todo, sobre un audio ya encendido. */
function instrumentoDe(audio: AudioContext, salida: AudioNode): Instrumento {
  return {
    nota(frecuencia, { en = 0, dura = 0.28, vol = 0.4, hasta = frecuencia, brillo = 0.25 } = {}) {
      const inicio = audio.currentTime + en;
      // La nota y un armónico cuatro veces más agudo que se apaga antes.
      const partes = [
        { veces: 1, volumen: vol, segundos: dura },
        { veces: 4, volumen: vol * brillo, segundos: dura * 0.3 },
      ];
      for (const { veces, volumen, segundos } of partes) {
        const fin = inicio + segundos;
        const onda = audio.createOscillator();
        onda.frequency.setValueAtTime(frecuencia * veces, inicio);
        if (hasta !== frecuencia) onda.frequency.exponentialRampToValueAtTime(hasta * veces, fin);
        const fuerza = audio.createGain();
        fuerza.gain.setValueAtTime(0.0001, inicio);
        fuerza.gain.exponentialRampToValueAtTime(volumen, inicio + 0.004);
        fuerza.gain.exponentialRampToValueAtTime(0.0001, fin);
        onda.connect(fuerza).connect(salida);
        onda.start(inicio);
        onda.stop(fin + 0.02);
      }
    },
    roce(frecuencia, { en = 0, dura = 0.04, vol = 0.3 } = {}) {
      // Ruido al azar que se apaga, y un filtro que deja pasar solo lo que interesa.
      const muestras = Math.ceil(audio.sampleRate * dura);
      const ruido = audio.createBuffer(1, muestras, audio.sampleRate);
      const datos = ruido.getChannelData(0);
      for (let i = 0; i < muestras; i++) {
        datos[i] = (Math.random() * 2 - 1) * (1 - i / muestras) ** 3;
      }
      const fuente = audio.createBufferSource();
      fuente.buffer = ruido;
      const filtro = audio.createBiquadFilter();
      filtro.type = 'bandpass';
      filtro.frequency.value = frecuencia;
      const fuerza = audio.createGain();
      fuerza.gain.value = vol;
      fuente.connect(filtro).connect(fuerza).connect(salida);
      fuente.start(audio.currentTime + en);
    },
  };
}
