import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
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
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideCoffee,
  lucideFlag,
  lucideLayers,
  lucidePenLine,
  lucideTarget,
  lucideUmbrella,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmInputImports } from '@spartan-ng/helm/input';
import {
  diaYMes,
  diasDelMes,
  diasEntre,
  fechaCorta,
  hoy,
  masDias,
  primeroDe,
  rellenar,
} from '../../formato';
import { quieto } from '../../movimiento/animar';
import { Peticion } from '../../peticion';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Arrastre } from '../comun/arrastre';
import { Cargando } from '../comun/cargando';
import { ofrecerDeshacer } from '../comun/deshacer';
import { Fallo } from '../comun/fallo';
import { Mes, MesEnCuadricula, Pulsacion } from '../comun/mes';
import { ViajeConTeclas } from '../comun/viaje-con-teclas';
import { Campo, DatosService } from '../datos.service';
import { Compartidas } from './compartidas';
import { CasillaDeTodos, DetalleDias, SobreObjetivo } from './detalle-dias';
import { sinReparto } from '../../objetivos/frases';
import { EnCalendario, Linea, diceAlgo, enPalabras, linea } from '../../objetivos/lineas';
import { Libre, MesDeObjetivo, Vuelta } from '../../objetivos/tipos';

/** Un mes ya leído, de un objetivo o de todos. */
interface Leido {
  primero: string;
  alcance: number | null;
  meses: MesDeObjetivo[];
}

/**
 * Un mes con lo hecho y lo que toca cada día, de todos los objetivos o de uno solo. Debajo, el
 * detalle de los días elegidos. Al arrastrar un día se cambia por otro, y desde el detalle se
 * lleva un solo objetivo.
 */
@Component({
  selector: 'app-calendario-objetivos',
  imports: [
    Cargando,
    Compartidas,
    DetalleDias,
    Fallo,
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
      lucideLayers,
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
  private readonly sonido = inject(SonidoService);
  private readonly alDestruir = inject(DestroyRef);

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
  /** Ha terminado de leer, bien o mal: ya ocupa su sitio. */
  readonly leidoYa = output();

  protected readonly textos = TEXTOS.objetivos.libres;
  protected readonly peticion = new Peticion();
  private readonly cuadricula = viewChild(MesEnCuadricula);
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
  /** El objetivo que se está llevando a otro día con el teclado, y dónde caería. */
  protected readonly viaje = signal<{ objetivo: number; uno: string; otro: string } | null>(null);
  /** El objetivo que se ha cogido con el ratón. */
  private cogido = 0;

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

  private readonly arrastre = new Arrastre(this.elemento, {
    alCoger: () => this.sonido.tocar('coger'),
    alPasar: () => this.sonido.tocar('hueco'),
    alSoltar: (uno, otro) => {
      this.sonido.tocar('soltar');
      if (otro) this.llevar(this.cogido, uno, otro);
    },
  });
  private readonly teclas = new ViajeConTeclas({
    alPasar: (dias) => this.pasarViaje(dias),
    alSoltar: () => this.soltarViaje(),
    alCancelar: () => this.cancelarViaje(),
  });

  constructor() {
    this.alDestruir.onDestroy(() => {
      this.arrastre.cancelar();
      this.teclas.cancelar();
    });
    effect(() => {
      this.version();
      this.elegido();
      void this.peticion.ejecutar(() => this.cargar()).then(() => this.leidoYa.emit());
    });
  }

  private casilla(dia: string, lineas: Linea[]): CasillaDeTodos {
    const deTodos = lineas.some(({ dato }) => dato.libre === 'todos');
    const { desde, hasta } = this.tramo();
    return {
      dia,
      lineas,
      visibles: lineas.filter((una) => diceAlgo(una, this.unoSolo())),
      deTodos,
      nombre: this.describir(dia, lineas, deTodos),
      libre: this.libreEn(lineas),
      sonido: 'elegir',
      pulsada: dia >= desde && dia <= hasta,
      clases: this.clases(lineas, deTodos) + (dia === this.viaje()?.otro ? ' destino' : ''),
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
    const suyas = lineas.map((una) => {
      const datos = enPalabras(una);
      if (this.unoSolo()) return datos;
      return datos ? `${una.objetivo.nombre}: ${datos}` : '';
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

  /** Enseña un día que se ha pedido en el widget, sea del mes que sea. */
  async verDia(dia: string): Promise<void> {
    this.pedido = primeroDe(dia);
    this.eleccion.set({ uno: dia, otro: dia });
    const leido = await this.peticion.ejecutar(() => this.cargar());
    // Mientras se leía se ha podido pasar de mes o salir del apartado.
    if (!leido || this.pedido !== primeroDe(dia) || this.alDestruir.destroyed) return;
    afterNextRender(
      () => {
        this.cuadricula()?.enfocar(dia);
        this.ensenarDetalle(dia);
      },
      { injector: this.inyector },
    );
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

  // --- Llevar algo a otro día ---

  protected mover(uno: string, otro: string): void {
    const mover = () => this.datos.moverDia(this.elegido(), uno, otro);
    this.cambiarConVuelta(mover, this.textos.cambiados);
  }

  protected quitar(objetivo: number): void {
    const { desde } = this.tramo();
    this.cambiarConVuelta(() => this.datos.quitarDelDia(objetivo, desde), this.textos.quitado);
  }

  protected devolver(objetivo: number): void {
    const { desde } = this.tramo();
    this.cambiarConVuelta(() => this.datos.devolverAlDia(objetivo, desde), this.textos.devuelto);
  }

  private llevar(objetivo: number, uno: string, otro: string): void {
    const llevar = () => this.datos.moverObjetivo(objetivo, uno, otro);
    this.cambiarConVuelta(llevar, rellenar(this.textos.llevado, { dia: diaYMes(otro) }));
  }

  /** Se ha pulsado un objetivo del detalle: puede que se vaya a arrastrar a otro día. */
  protected coger({ objetivo, suceso }: SobreObjetivo<PointerEvent>): void {
    this.cogido = objetivo;
    this.arrastre.preparar(suceso, this.tramo().desde);
  }

  protected irDesdeElDetalle(objetivo: number): void {
    if (!this.arrastre.acabaDeSoltar()) this.ir.emit(objetivo);
  }

  protected teclear({ objetivo, suceso }: SobreObjetivo<KeyboardEvent>): void {
    if (this.viaje()) return;
    const { desde } = this.tramo();
    this.viaje.set({ objetivo, uno: desde, otro: desde });
    if (!this.teclas.empezar(suceso)) this.viaje.set(null);
  }

  protected llevandoA(dia: string): string {
    return rellenar(this.textos.llevando, { dia: diaYMes(dia) });
  }

  private pasarViaje(dias: number): void {
    const viaje = this.viaje();
    if (!viaje) return;
    const otro = masDias(viaje.otro, dias);
    this.sonido.tocar('hueco');
    this.viaje.set({ ...viaje, otro });
    if (primeroDe(otro) !== this.pedido) this.pasar(primeroDe(otro));
  }

  private soltarViaje(): void {
    const viaje = this.viaje();
    this.viaje.set(null);
    if (!viaje) return;
    this.sonido.tocar('soltar');
    this.cuadricula()?.enfocar(viaje.otro);
    if (viaje.uno === viaje.otro) return;
    this.eleccion.set({ uno: viaje.otro, otro: viaje.otro });
    this.llevar(viaje.objetivo, viaje.uno, viaje.otro);
  }

  private cancelarViaje(): void {
    const viaje = this.viaje();
    this.viaje.set(null);
    if (viaje && !this.alDestruir.destroyed) this.cuadricula()?.enfocar(viaje.uno);
  }

  /** Cambia algo y ofrece deshacerlo, si es que había algo que cambiar. */
  private cambiarConVuelta(accion: () => Promise<Vuelta>, hecho: string): void {
    this.cambiar(async () => {
      const vuelta = await accion();
      if (!vuelta.libre_de_todos && !vuelta.objetivos.length) {
        toast(this.textos.sinCambios);
        return;
      }
      ofrecerDeshacer(hecho, async () => {
        await this.datos.deshacerDias(vuelta);
        // Se puede deshacer desde otro apartado, y entonces ya no hay nada que volver a leer.
        if (!this.alDestruir.destroyed) this.cambio.emit();
      });
    });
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
