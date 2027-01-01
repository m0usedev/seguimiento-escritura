import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { marcadorDe } from '../marcador';
import { animar } from '../movimiento/animar';
import { celebrar } from '../movimiento/celebrar';
import { Indicador } from '../movimiento/indicador';
import { NucleoService, VistaSesion as Sesion } from '../nucleo.service';
import { ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';
import { Marco } from './marco';
import { VistaObjetivos } from './vista-objetivos';
import { VistaSesion } from './vista-sesion';
import { Vista, vistaTras } from './vistas';

/**
 * Widget del escritorio. Arriba, la cabecera; abajo, las pestañas; y en medio, los objetivos o la
 * sesión. Cambiar de vista no toca la sesión.
 */
@Component({
  selector: 'app-widget',
  imports: [Indicador, VistaObjetivos, VistaSesion],
  templateUrl: './widget.html',
  styleUrls: ['./marco.css', './widget.css'],
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [Marco],
})
export class Widget implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly objetivos = inject(ObjetivosDelWidget);
  private readonly inyector = inject(Injector);
  private readonly destruccion = inject(DestroyRef);
  private readonly sonido = inject(SonidoService);
  private readonly pagina = viewChild.required<ElementRef<HTMLElement>>('pagina');
  private readonly cuerpo = viewChild.required<ElementRef<HTMLElement>>('cuerpo');
  private readonly contenido = viewChild.required<ElementRef<HTMLElement>>('contenido');
  private readonly pestanaSesion = viewChild.required<ElementRef<HTMLElement>>('pestanaSesion');
  private readonly vistaSesion = viewChild(VistaSesion);

  protected readonly marco = inject(Marco);
  protected readonly textos = TEXTOS.widget;
  protected readonly deObjetivos = TEXTOS.widgetObjetivos;
  protected readonly sesion = this.nucleo.sesion;
  protected readonly marcador = marcadorDe(this.sesion);
  protected readonly conSesion = computed(() => this.sesion().situacion !== 'ninguna');

  /** Si ya se sabe cómo está la sesión. Hasta entonces no se elige qué enseñar. */
  protected readonly conectado = signal(false);

  /** Lo que se ve. Se elige con las pestañas, y cambia sola cuando lo dice `vistaTras`. */
  protected readonly vista = linkedSignal<Sesion | null, Vista>({
    source: () => (this.conectado() ? this.sesion() : null),
    computation: (ahora, previo) =>
      (ahora && vistaTras(previo?.source ?? null, ahora)) ?? previo?.value ?? 'objetivos',
  });

  /** Si se está eligiendo qué objetivos se ven. Al cambiar de vista se acaba. */
  protected readonly editando = linkedSignal({ source: this.vista, computation: () => false });

  constructor() {
    afterNextRender(() => this.seguirMedida());
    effect(() => {
      const vista = this.vista();
      // Al aparecer, cada pieza ya llega por su cuenta.
      if (!untracked(this.marco.montando)) this.animarCambio(vista);
    });
  }

  ngOnInit(): void {
    void this.marco.peticion.ejecutar(async () => {
      await this.marco.aparecer(() => this.leer());
      await this.nucleo.alPremiar((recompensa) => {
        // Cuando ya se haya pintado la cifra nueva, que es la que bota. Si no está a la vista,
        // bota la pestaña de la sesión.
        const cifra = () => (this.vistaSesion()?.avance() ?? this.pestanaSesion()).nativeElement;
        afterNextRender(() => celebrar(recompensa, cifra(), this.sonido), {
          injector: this.inyector,
        });
      });
    });
  }

  /** Lee lo que hace falta para enseñar cualquiera de las dos vistas. */
  private async leer(): Promise<void> {
    // Si fallan los objetivos, su vista los pide otra vez y lo dice. La sesión sale igual.
    const objetivos = this.objetivos.leer().catch((error: unknown) => console.error(error));
    await Promise.all([this.nucleo.conectar(), objetivos]).finally(() => this.conectado.set(true));
  }

  /** Lo nuevo llega desde el lado de su pestaña. */
  private animarCambio(vista: Vista): void {
    const desde = vista === 'sesion' ? 32 : -32;
    afterNextRender(
      () =>
        void animar(
          this.contenido().nativeElement,
          [{ opacity: 0.01, transform: `translateX(${desde}px)` }, { transform: 'none' }],
          340,
        ),
      { injector: this.inyector },
    );
  }

  /** Cada vez que lo de dentro ocupa otra cosa, la ventana cambia de alto. */
  private seguirMedida(): void {
    const contenido = this.contenido().nativeElement;
    const vigia = new ResizeObserver(() => {
      if (!this.conectado()) return;
      // La cabecera, las pestañas y los huecos, más lo que mediría el contenido entero.
      const resto =
        this.pagina().nativeElement.clientHeight - this.cuerpo().nativeElement.clientHeight;
      this.nucleo
        .medirWidget(Math.ceil(resto + contenido.offsetHeight))
        .catch((error: unknown) => console.error(error));
    });
    vigia.observe(contenido);
    this.destruccion.onDestroy(() => vigia.disconnect());
  }

  protected abrir(donde: 'abrirInicio' | 'abrirPrincipal'): void {
    void this.marco.peticion.ejecutar(() => this.nucleo[donde]());
  }

  protected elegirProyecto(suceso: Event): void {
    const id = Number((suceso.target as HTMLSelectElement).value);
    void this.marco.peticion.ejecutar(() => this.nucleo.elegirProyecto(id));
  }
}
