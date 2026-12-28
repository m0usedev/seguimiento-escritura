import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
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
import { diasEntre, fechaCorta, hoy } from '../../formato';
import { quieto } from '../../movimiento/animar';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Mes, MesEnCuadricula, Pulsacion, diasDelMes, primeroDe } from '../comun/mes';
import { Campo, DatosService } from '../datos.service';
import { Compartidas } from './compartidas';
import { DetalleDias } from './detalle-dias';
import { cantidad, queToca, sinReparto } from './frases';
import { CasillaDeTodos, EnCalendario, Linea, diceAlgo, linea } from './lineas';
import { Libre, MesDeObjetivo } from './tipos';

/** Un mes ya leído, de un objetivo o de todos. */
interface Leido {
  primero: string;
  alcance: number | null;
  meses: MesDeObjetivo[];
}

/**
 * Un mes con lo hecho y lo que toca cada día, de todos los objetivos o de uno solo. Debajo, el
 * detalle de los días elegidos. Al arrastrar un día se cambia por otro.
 */
@Component({
  selector: 'app-calendario-objetivos',
  imports: [
    Cargando,
    Compartidas,
    DetalleDias,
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
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly inyector = inject(Injector);
  private readonly datos = inject(DatosService);

  readonly objetivos = input.required<readonly EnCalendario[]>();
  readonly campos = input.required<readonly Campo[]>();
  /** El que se ve, y en el que se marca y se mueve. Vacío: todos. */
  readonly elegido = model<number | null>(null);
  /** Cambia cuando hay que volver a leer el mes. */
  readonly version = input(0);
  /** Ha cambiado algún día: los planes son otros. */
  readonly cambio = output();
  /** Se ha pulsado un objetivo: hay que ir a él. */
  readonly ir = output<number>();

  protected readonly textos = TEXTOS.objetivos.libres;
  protected readonly peticion = new Peticion();
  private readonly leido = signal<Leido | null>(null);
  private pedido = primeroDe(hoy());
  /** Se vuelve a mirar cada vez que se lee: la ventana puede seguir abierta mañana. */
  protected readonly hoy = computed(() => {
    this.leido();
    return hoy();
  });
  /** Los días elegidos: el que se pulsó y hasta cuál se siguió con Mayús. */
  private readonly eleccion = signal({ uno: hoy(), otro: hoy() });
  protected readonly tramo = computed(() => {
    const { uno, otro } = this.eleccion();
    const [desde, hasta] = [uno, otro].sort();
    return { desde, hasta, cuantos: diasEntre(desde, hasta) + 1 };
  });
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
      return suyo ? suyo.dias.map((dato) => linea(uno, dato, this.hoy())) : [];
    });
    const casillas = diasDelMes(leido.primero).map((dia) => {
      const suyas = lineas.filter(({ dato }) => dato.dia === dia);
      return this.casilla(dia, suyas);
    });
    return { primero: leido.primero, casillas };
  });

  /** De los días elegidos, los del mes que se ve. */
  protected readonly elegidas = computed(
    () => this.mes()?.casillas.filter(({ pulsada }) => pulsada) ?? [],
  );

  /** Los nombres de los que no tienen nada repartido por días. */
  protected readonly sinReparto = computed(() =>
    this.vistos()
      .filter(({ objetivo }) => sinReparto(objetivo))
      .map(({ objetivo }) => objetivo.nombre)
      .join(', '),
  );

  constructor() {
    effect(() => {
      this.version();
      this.elegido();
      void this.peticion.ejecutar(() => this.cargar());
    });
  }

  private casilla(dia: string, lineas: Linea[]): CasillaDeTodos {
    const deTodos = lineas.some(({ dato }) => dato.libre === 'todos');
    const { desde, hasta } = this.tramo();
    return {
      dia,
      lineas,
      visibles: lineas.filter(diceAlgo),
      deTodos,
      nombre: this.describir(dia, lineas, deTodos),
      libre: this.libreEn(lineas),
      sonido: 'elegir',
      pulsada: dia >= desde && dia <= hasta,
      clases: this.clases(lineas, deTodos),
    };
  }

  private clases(lineas: readonly Linea[], deTodos: boolean): string {
    if (deTodos) return 'libre';
    if (lineas.some(({ previsto }) => previsto)) return 'toca';
    return lineas.some(({ toca }) => toca) ? '' : 'no-toca';
  }

  /** Si el día es libre para lo que se está viendo: para todos o para el elegido. */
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
    this.elegido.set(valor === '' ? null : Number(valor));
  }

  protected pasar(primero: string): void {
    this.pedido = primero;
    void this.peticion.ejecutar(() => this.cargar());
  }

  /** Sobre un objetivo se va a él; en el resto del día, se elige. Con Mayús, hasta ese día. */
  protected atender({ dia, mayus, origen }: Pulsacion): void {
    const objetivo = origen.closest<HTMLElement>('[data-objetivo]')?.dataset['objetivo'];
    if (mayus) this.eleccion.update(({ uno }) => ({ uno, otro: dia }));
    else if (objetivo) this.ir.emit(Number(objetivo));
    else this.eleccion.set({ uno: dia, otro: dia });
    if (mayus || !objetivo) {
      afterNextRender(() => this.ensenarDetalle(dia), { injector: this.inyector });
    }
  }

  /** Con muchos objetivos el detalle no cabe: baja hasta él, sin perder de vista el día. */
  private ensenarDetalle(dia: string): void {
    const casilla = this.elemento.querySelector<HTMLElement>(`[data-dia="${dia}"]`);
    const detalle = this.elemento.querySelector<HTMLElement>('app-detalle-dias');
    const pagina = this.elemento.closest('main');
    if (!casilla || !detalle || !pagina) return;
    const alto = detalle.getBoundingClientRect().bottom - casilla.getBoundingClientRect().top;
    const behavior = quieto() ? 'auto' : 'smooth';
    // Los 48 px son el margen que `main` deja arriba y abajo.
    if (alto <= pagina.clientHeight - 48) detalle.scrollIntoView({ block: 'nearest', behavior });
    else casilla.scrollIntoView({ block: 'start', behavior });
  }

  /** Marca los días elegidos como libres, o los quita de donde lo fueran. */
  protected marcar(libres: boolean): void {
    const { desde, hasta } = this.tramo();
    const donde = libres ? [this.elegido()] : this.dondeSonLibres();
    this.cambiar(async () => {
      for (const objetivo of donde) {
        await this.datos.marcarLibres(objetivo, desde, hasta, libres);
      }
    });
  }

  /** Vacío es en todos. Viendo uno solo, unos días pueden ser libres para él y otros para todos. */
  private dondeSonLibres(): (number | null)[] {
    const clases = new Set(this.elegidas().map(({ libre }) => libre));
    return [
      ...(clases.has('todos') ? [null] : []),
      ...(clases.has('este') ? [this.elegido()] : []),
    ];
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
