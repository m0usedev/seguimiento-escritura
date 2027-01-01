import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import {
  diaConNombre,
  diaDeLaSemana,
  diaYMes,
  diasDelMes,
  fechaCorta,
  hoy,
  masDias,
  nombreDelMes,
  primeroDe,
  rellenar,
} from '../formato';
import { animar } from '../movimiento/animar';
import { FLECHAS } from '../movimiento/flechas';
import { NucleoService } from '../nucleo.service';
import { colorDe } from '../objetivos/estados';
import { unidadDe } from '../objetivos/frases';
import { DiaConLineas, Linea, diceAlgo, enFilas, enPalabras, linea } from '../objetivos/lineas';
import { MesLeido, ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { Peticion } from '../peticion';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';

/** Lo más importante de un día, que es lo único que cabe en él. */
type Marca = 'limite' | 'todos' | 'este' | 'toca';

/** Un día del mes, tal como se ve. */
interface Casilla extends DiaConLineas {
  dia: string;
  /** Todo lo que se sabe de él, para quien no ve la pantalla y al dejar el ratón encima. */
  nombre: string;
  marca: Marca | null;
  /** Si hay trabajo previsto. Se tiñe aunque su icono sea otro. */
  toca: boolean;
  deTodos: boolean;
}

/** El dibujo de cada marca, en un cuadro de 24. */
const DIBUJOS: Record<Marca, string> = {
  limite: 'M5 21V4h13l-3 4.5L18 13H5',
  todos: 'M3 12a9 9 0 0 1 18 0zM12 12v6a2 2 0 0 0 4 0M12 3V2',
  este: 'M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1a3 3 0 0 1 0 6h-1M8 2v3M13 2v3',
  toca: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
};

/**
 * El mes en el widget, con lo que toca cada día en todos los objetivos en marcha. Al pulsar un
 * día sale debajo su detalle. Solo se mira: los días se cambian en la ventana principal.
 *
 * Es propio porque `app-mes` lleva piezas de spartan, que el widget no carga.
 */
@Component({
  selector: 'app-calendario-pequeno',
  templateUrl: './calendario-pequeno.html',
  styleUrl: './calendario-pequeno.css',
})
export class CalendarioPequeno {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly inyector = inject(Injector);
  private readonly nucleo = inject(NucleoService);
  private readonly servicio = inject(ObjetivosDelWidget);
  private readonly sonido = inject(SonidoService);
  private readonly rejilla = viewChild.required<ElementRef<HTMLElement>>('rejilla');

  /** Cambia cuando hay que volver a leer el mes. */
  readonly version = input(0);

  protected readonly textos = TEXTOS.mes;
  protected readonly deDias = TEXTOS.objetivos.libres;
  protected readonly dibujos = DIBUJOS;
  /** Qué significa cada icono, en el orden en el que se lee. */
  protected readonly leyenda = (['toca', 'limite', 'este', 'todos'] as const).map((marca) => ({
    marca,
    texto: TEXTOS.widgetObjetivos.leyenda[marca],
  }));
  protected readonly peticion = new Peticion();

  /** Se vuelve a mirar con cada versión: el widget sigue abierto de un día para otro. */
  protected readonly hoy = computed(() => {
    this.version();
    return hoy();
  });
  /** El primer día del mes que se ve. Cada medianoche vuelve al actual. */
  protected readonly primero = linkedSignal(() => primeroDe(this.hoy()));
  protected readonly titulo = computed(() => nombreDelMes(this.primero()));
  private readonly leido = signal<MesLeido | null>(null);
  private readonly ofuscada = computed(() => this.nucleo.sesion().ofuscada);

  /** Los días del mes. Mientras no se ha leído, solo con su número. */
  protected readonly casillas = computed(() => {
    const leido = this.leido();
    const lineas = leido?.primero === this.primero() ? this.lineasDe(leido) : [];
    return diasDelMes(this.primero()).map((dia) =>
      this.casilla(
        dia,
        lineas.filter(({ dato }) => dato.dia === dia),
      ),
    );
  });

  /** El día del que se ve el detalle. Al cambiar de mes se cierra. */
  private readonly elegido = linkedSignal<string, string | null>({
    source: this.primero,
    computation: () => null,
  });
  protected readonly elegida = computed(
    () => this.casillas().find(({ dia }) => dia === this.elegido()) ?? null,
  );
  protected readonly filas = computed(() => {
    const elegida = this.elegida();
    return elegida ? enFilas([elegida]) : [];
  });

  /** El día en el que se ha estado con el teclado. */
  private readonly visitado = signal<string | null>(null);
  /** Al que se entra con el tabulador. Los demás se alcanzan desde él con las flechas. */
  protected readonly entrada = computed(() => {
    const candidatos = [this.visitado(), this.hoy()];
    const esDelMes = (dia: string | null) => !!dia && primeroDe(dia) === this.primero();
    return candidatos.find(esDelMes) ?? this.primero();
  });

  constructor() {
    effect(() => {
      this.version();
      const primero = this.primero();
      void this.peticion.ejecutar(() => this.leer(primero));
    });
  }

  private async leer(primero: string): Promise<void> {
    const leido = await this.servicio.leerMes(primero);
    // Si mientras tanto se ha pasado a otro mes, este ya no hace falta.
    if (primero === this.primero()) this.leido.set(leido);
  }

  // --- Lo que se enseña de cada día ---

  /** Cada objetivo en cada día del mes. */
  private lineasDe({ objetivos, meses }: MesLeido): Linea[] {
    return meses.flatMap(({ objetivo: id, dias }) => {
      const objetivo = objetivos.find((uno) => uno.id === id);
      if (!objetivo) return [];
      const uno = {
        objetivo,
        unidad: unidadDe(objetivo),
        color: colorDe(objetivo),
        ofuscado: objetivo.en_la_sesion && this.ofuscada(),
      };
      return dias.map((dato) => linea(uno, dato, this.hoy()));
    });
  }

  private casilla(dia: string, lineas: Linea[]): Casilla {
    const deTodos = lineas.some(({ dato }) => dato.libre === 'todos');
    const toca = !deTodos && lineas.some(({ previsto }) => previsto);
    return {
      dia,
      lineas,
      visibles: lineas.filter((una) => diceAlgo(una, false)),
      nombre: this.describir(dia, lineas, deTodos),
      marca: dia < this.hoy() ? null : this.marca(lineas, deTodos, toca),
      toca,
      deTodos,
    };
  }

  private marca(lineas: readonly Linea[], deTodos: boolean, toca: boolean): Marca | null {
    if (lineas.some(({ esLimite }) => esLimite)) return 'limite';
    if (deTodos) return 'todos';
    if (toca) return 'toca';
    return lineas.some(({ dato }) => dato.libre === 'este') ? 'este' : null;
  }

  /** La fecha y una línea por objetivo: «Novela: 500 palabras. Cumplido». */
  private describir(dia: string, lineas: readonly Linea[], deTodos: boolean): string {
    const suyas = lineas
      .map((una) => ({ nombre: una.objetivo.nombre, datos: enPalabras(una) }))
      .filter(({ datos }) => datos)
      .map(({ nombre, datos }) => `${nombre}: ${datos}`);
    return [fechaCorta(dia), ...(deTodos ? [this.deDias.libreTodos] : []), ...suyas].join('\n');
  }

  protected conNombre(dia: string): string {
    return diaConNombre(dia);
  }

  /** El nombre del botón que lo abre en la aplicación. */
  protected paraAbrir(dia: string): string {
    return rellenar(TEXTOS.widgetObjetivos.abrirDia, { dia: diaYMes(dia) });
  }

  /** En qué columna va un día: 1 si es lunes. */
  protected columna(dia: string): number {
    return diaDeLaSemana(dia) + 1;
  }

  // --- Lo que se puede hacer ---

  /** Va al mes anterior o al siguiente. */
  protected ir(sentido: 1 | -1): void {
    const dias = diasDelMes(this.primero());
    this.pasar(primeroDe(masDias(sentido === 1 ? dias[dias.length - 1] : dias[0], sentido)));
  }

  /** Enseña otro mes, que llega desde el lado del tiempo en el que está. */
  private pasar(primero: string): void {
    const desde = primero > this.primero() ? 32 : -32;
    this.primero.set(primero);
    afterNextRender(
      () =>
        void animar(
          this.rejilla().nativeElement,
          [{ opacity: 0.01, transform: `translateX(${desde}px)` }, { transform: 'none' }],
          460,
        ),
      { injector: this.inyector },
    );
  }

  /** Abre el detalle de un día, o lo cierra si es el que estaba abierto. */
  protected pulsar(dia: string): void {
    this.visitado.set(dia);
    this.elegido.update((elegido) => (elegido === dia ? null : dia));
  }

  /** Abre la ventana principal en el calendario, con ese día elegido. */
  protected abrir(dia: string): void {
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo: 'dia', id: dia }));
  }

  /** Pasar el ratón por los días suena, más agudo cuanto más avanza la semana. */
  protected sonar({ pointerType }: PointerEvent, dia: string): void {
    if (pointerType === 'mouse') this.sonido.tocar('dia', diaDeLaSemana(dia));
  }

  /** Las flechas pasan de un día a otro, también de otro mes. */
  protected atenderTecla(suceso: KeyboardEvent, dia: string): void {
    const pasos = FLECHAS[suceso.key];
    if (!pasos) return;
    suceso.preventDefault();
    const destino = masDias(dia, pasos);
    this.visitado.set(destino);
    if (primeroDe(destino) !== this.primero()) this.pasar(primeroDe(destino));
    afterNextRender(
      () => this.elemento.querySelector<HTMLElement>(`[data-dia="${destino}"]`)?.focus(),
      { injector: this.inyector },
    );
  }
}
