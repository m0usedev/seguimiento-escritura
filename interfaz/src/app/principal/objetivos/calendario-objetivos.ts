import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideCoffee,
  lucideFlag,
  lucidePenLine,
  lucideTarget,
  lucideUmbrella,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { fechaCorta, hoy } from '../../formato';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Casilla, Mes, MesEnCuadricula, Pulsacion, diasDelMes, primeroDe } from '../comun/mes';
import { Campo, DatosService } from '../datos.service';
import { Compartidas } from './compartidas';
import { Unidad, arriba, cantidad, cifraCorta, queToca, sinReparto } from './frases';
import { MarcadorLibres } from './marcador-libres';
import { DiaDeObjetivo, Libre, MesDeObjetivo, Objetivo } from './tipos';

/** Lo que hace falta de cada objetivo para pintarlo. */
export interface EnCalendario {
  objetivo: Objetivo;
  unidad: Unidad;
  color: string;
  /** Con lo que se reconoce en cada día, porque el color puede repetirse. */
  letra: string;
  ofuscado: boolean;
}

/** Un mes ya leído, de un objetivo o de todos. */
interface Leido {
  primero: string;
  alcance: number | null;
  meses: MesDeObjetivo[];
}

/** Un objetivo en un día. */
interface Linea extends EnCalendario {
  dato: DiaDeObjetivo;
  toca: boolean;
  esLimite: boolean;
  /** Lo hecho. Vacío si no hay nada. */
  cifra: string;
  /** Lo que toca. Vacío si nada. */
  previsto: string;
  tapado: boolean;
}

/** `visibles` son los objetivos de los que hay algo que decir ese día. */
type CasillaDeTodos = Casilla & { lineas: Linea[]; visibles: Linea[]; deTodos: boolean };

/** Un día sin nada hecho ni asignado no se pinta: así se ve de un vistazo dónde hay algo. */
function dicenAlgo({ cifra, previsto, esLimite, dato }: Linea): boolean {
  return !!cifra || !!previsto || esLimite || dato.libre === 'este' || dato.extra;
}

/**
 * Un mes con lo hecho y lo que toca cada día, de todos los objetivos o de uno solo. Al pulsar
 * un día se marca como libre, y al arrastrarlo se cambia por otro.
 */
@Component({
  selector: 'app-calendario-objetivos',
  imports: [
    Cargando,
    Compartidas,
    Fallo,
    HlmButtonImports,
    HlmInputImports,
    MesEnCuadricula,
    NgIcon,
    NgTemplateOutlet,
  ],
  viewProviders: [
    provideIcons({
      lucideCheck,
      lucideCoffee,
      lucideFlag,
      lucidePenLine,
      lucideTarget,
      lucideUmbrella,
    }),
  ],
  templateUrl: './calendario-objetivos.html',
  styleUrl: './calendario-objetivos.css',
})
export class CalendarioObjetivos {
  private readonly datos = inject(DatosService);

  readonly objetivos = input.required<readonly EnCalendario[]>();
  readonly campos = input.required<readonly Campo[]>();
  /** El objetivo que se ve al abrirlo. Vacío: todos. */
  readonly inicial = input<number | null>(null);
  /** Ha cambiado algún día: los planes son otros. */
  readonly cambio = output();
  /** Se ha pulsado un objetivo dentro de un día: hay que ir a él. */
  readonly ir = output<number>();

  protected readonly textos = TEXTOS.objetivos.libres;
  protected readonly peticion = new Peticion();
  private readonly leido = signal<Leido | null>(null);
  private pedido = primeroDe(hoy());
  private readonly hoy = hoy();
  private marcador = new MarcadorLibres();
  /** El que se ve, y en el que se marca y se mueve. Vacío: todos. */
  protected readonly elegido = linkedSignal(() => this.inicial());
  /** Los que se están viendo. */
  protected readonly vistos = computed(() => {
    const alcance = this.leido()?.alcance ?? null;
    return this.objetivos().filter(({ objetivo }) => alcance === null || objetivo.id === alcance);
  });
  protected readonly unoSolo = computed(() => !!this.leido()?.alcance);

  protected readonly mes = computed<Mes<CasillaDeTodos> | null>(() => {
    const leido = this.leido();
    if (!leido) return null;
    const lineas = this.vistos().flatMap((uno) => {
      const suyo = leido.meses.find(({ objetivo }) => objetivo === uno.objetivo.id);
      return suyo ? suyo.dias.map((dato) => this.linea(uno, dato)) : [];
    });
    const casillas = diasDelMes(leido.primero).map((dia) => {
      const suyas = lineas.filter(({ dato }) => dato.dia === dia);
      return this.casilla(dia, suyas);
    });
    return { primero: leido.primero, casillas };
  });

  /** Los nombres de los que no tienen nada repartido por días. */
  protected readonly sinReparto = computed(() =>
    this.vistos()
      .filter(({ objetivo }) => sinReparto(objetivo))
      .map(({ objetivo }) => objetivo.nombre)
      .join(', '),
  );

  constructor() {
    // Al abrirse, al elegir otro y cuando los objetivos cambian porque se está escribiendo.
    effect(() => {
      this.objetivos();
      this.elegido();
      void this.peticion.ejecutar(() => this.cargar());
    });
  }

  private linea(uno: EnCalendario, dato: DiaDeObjetivo): Linea {
    const { objetivo } = uno;
    return {
      ...uno,
      dato,
      toca: dato.de_escritura && !dato.libre,
      esLimite: objetivo.plazos.some(({ tipo, valor }) => tipo === 'fecha' && valor === dato.dia),
      cifra: Math.floor(dato.hecho) ? cifraCorta(dato.hecho, objetivo.medida) : '',
      previsto: dato.previsto === null ? '' : cifraCorta(arriba(dato.previsto), objetivo.medida),
      tapado: uno.ofuscado && dato.dia === this.hoy,
    };
  }

  private casilla(dia: string, lineas: Linea[]): CasillaDeTodos {
    const deTodos = lineas.some(({ dato }) => dato.libre === 'todos');
    const pulsada = !!this.libreEn(lineas);
    return {
      dia,
      lineas,
      visibles: lineas.filter(dicenAlgo),
      deTodos,
      nombre: this.describir(dia, lineas, deTodos),
      sonido: pulsada ? 'desmarcar' : 'marcar',
      pulsada,
      clases: this.clases(lineas, deTodos),
    };
  }

  private clases(lineas: readonly Linea[], deTodos: boolean): string {
    if (deTodos) return 'libre';
    if (lineas.some(({ previsto }) => previsto)) return 'toca';
    return lineas.some(({ toca }) => toca) ? '' : 'no-toca';
  }

  /** Si el día es libre para lo que se está marcando: para todos o para el elegido. */
  private libreEn(lineas: readonly Linea[]): Libre {
    if (lineas.some(({ dato }) => dato.libre === 'todos')) return 'todos';
    return lineas.find(({ objetivo }) => objetivo.id === this.elegido())?.dato.libre ?? null;
  }

  /** Una línea por objetivo: «Novela: 500 palabras. Cumplido». */
  private describir(dia: string, lineas: readonly Linea[], deTodos: boolean): string {
    const { textos } = this;
    const titulo = deTodos ? `${fechaCorta(dia)}. ${textos.libreTodos}` : fechaCorta(dia);
    const suyas = lineas.map(({ objetivo, unidad, dato, esLimite, cifra, tapado }) => {
      const partes = [
        cifra && !tapado ? cantidad(Math.floor(dato.hecho), unidad) : '',
        dato.previsto === null ? '' : queToca(dato.previsto, unidad),
        dato.cumplido ? textos.cumplido : '',
        dato.libre === 'este' ? textos.libreEste : '',
        dato.extra ? textos.extra : '',
        !dato.de_escritura && !dato.libre ? textos.noToca : '',
        esLimite ? textos.limite : '',
      ];
      const datos = partes.filter(Boolean).join('. ');
      if (this.unoSolo()) return datos;
      return datos ? `${objetivo.nombre}: ${datos}` : '';
    });
    return [titulo, ...suyas.filter(Boolean)].join('\n');
  }

  protected elegir(valor: string): void {
    // Mayús no sigue desde un día marcado para otros.
    this.marcador = new MarcadorLibres();
    this.elegido.set(valor === '' ? null : Number(valor));
  }

  protected pasar(primero: string): void {
    this.pedido = primero;
    void this.peticion.ejecutar(() => this.cargar());
  }

  /** Sobre un objetivo se va a él; en el resto del día, se marca. Con Mayús siempre se marca. */
  protected atender({ dia, mayus, origen }: Pulsacion): void {
    const objetivo = origen.closest<HTMLElement>('[data-objetivo]')?.dataset['objetivo'];
    if (objetivo && !mayus) this.ir.emit(Number(objetivo));
    else this.marcar(dia, mayus);
  }

  private marcar(dia: string, hastaAqui: boolean): void {
    const lineas = this.mes()?.casillas.find((una) => una.dia === dia)?.lineas ?? [];
    const cambio = this.marcador.pulsar(dia, this.libreEn(lineas), this.elegido(), hastaAqui);
    this.cambiar(() =>
      this.datos.marcarLibres(cambio.objetivo, cambio.desde, cambio.hasta, cambio.libre),
    );
  }

  protected mover(uno: string, otro: string): void {
    this.cambiar(() => this.datos.moverDia(this.elegido(), uno, otro));
  }

  /** Cambia algo. Los objetivos llegan cambiados desde fuera, y eso vuelve a leer el mes. */
  private cambiar(accion: () => Promise<void>): void {
    void this.peticion.ejecutar(async () => {
      await accion();
      this.cambio.emit();
    });
  }

  private async cargar(): Promise<void> {
    const [primero, alcance] = [this.pedido, untracked(this.elegido)];
    const meses =
      alcance === null
        ? await this.datos.calendarioDeTodos(primero)
        : [{ objetivo: alcance, dias: await this.datos.calendarioObjetivo(alcance, primero) }];
    // Si mientras tanto se ha pedido otra cosa, esto ya no hace falta.
    if (primero === this.pedido && alcance === this.elegido()) {
      this.leido.set({ primero, alcance, meses });
    }
  }
}
