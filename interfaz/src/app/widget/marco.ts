import {
  Directive,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FrenoTeclado } from '../freno-teclado.service';
import { esperarAnimaciones } from '../movimiento/animar';
import { NucleoService } from '../nucleo.service';
import { Peticion } from '../peticion';
import { PreferenciasService } from '../preferencias.service';
import { sonarBoton, sonarCampo, sonarOpcion } from '../sonido-controles';
import { SonidoService } from '../sonido.service';
import { zoomDeTeclas } from '../zoom';

/**
 * Lo que hace el widget enseñe lo que enseñe: aparecer y desaparecer, la chincheta, el candado,
 * el silencio, la opacidad, los sonidos y las teclas del zoom. Su aspecto está en `marco.css`.
 */
@Directive({
  host: {
    '(pointerdown)': 'usar()',
    '(mousedown)': 'sujetar($event)',
    '(click)': 'sonar($event)',
    '(change)': 'sonarCampo($event)',
    '(focusin)': 'sonarOpcion($event)',
    '(pointerover)': 'sonarOpcion($event)',
    '(document:keydown)': 'atenderTecla($event)',
    '(document:keyup)': 'freno.frenar($event)',
  },
})
export class Marco {
  private readonly nucleo = inject(NucleoService);
  private readonly inyector = inject(Injector);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly sonido = inject(SonidoService);
  private readonly preferencias = inject(PreferenciasService);
  protected readonly freno = inject(FrenoTeclado);

  readonly peticion = new Peticion();
  /** Si no, es que lo están quitando: la página tiene un momento para desaparecer. */
  readonly conWidget = this.nucleo.conWidget;
  /** Si sus piezas están llegando a su sitio, que solo pasa al aparecer. */
  readonly montando = signal(true);
  /** Lo que deja ver de detrás. */
  readonly opacidad = computed(() => this.preferencias.actuales().opacidad_widget / 100);
  /** Lo mismo, con el ratón encima. Es igual si no se ha pedido otra cosa. */
  readonly opacidadEncima = computed(() => {
    const { cambiar_opacidad_encima, opacidad_widget_encima } = this.preferencias.actuales();
    return cambiar_opacidad_encima ? opacidad_widget_encima / 100 : this.opacidad();
  });
  /** Si no se puede arrastrar. */
  readonly bloqueado = computed(() => this.preferencias.actuales().bloquear_widget);
  /** Si están callados todos los sonidos, también los de la aplicación. */
  readonly silencio = computed(() => this.preferencias.actuales().silencio);
  /** Si la chincheta está puesta. */
  readonly fijado = signal(false);

  constructor() {
    // Si se vuelve a pedir mientras se iba, se monta otra vez.
    let yendose = false;
    effect(() => {
      const conWidget = this.conWidget();
      if (conWidget && yendose) {
        this.montando.set(true);
        this.acabarMontaje();
      }
      yendose = conWidget === false;
    });
  }

  /** Lee los datos, que son los que dicen qué piezas hay, y aparece. Si fallan, sin ellos. */
  async aparecer(leer: () => Promise<void>): Promise<void> {
    await leer().finally(() => this.acabarMontaje());
    await this.nucleo.seguirWidget();
    this.fijado.set(await this.nucleo.fijado());
  }

  /** Espera a que todas las piezas estén en su sitio. Las que lleguen después no se montan. */
  private acabarMontaje(): void {
    afterNextRender(
      () =>
        void esperarAnimaciones(this.elemento.nativeElement).then(() => this.montando.set(false)),
      { injector: this.inyector },
    );
  }

  cambiarFijado(): void {
    const fijado = !this.fijado();
    void this.peticion.ejecutar(async () => {
      await this.nucleo.fijar(fijado);
      this.fijado.set(fijado);
    });
  }

  /** Deja de poder arrastrarse, o vuelve a poderse. Es el mismo bloqueo de los ajustes. */
  cambiarBloqueo(): void {
    const bloquear_widget = !this.bloqueado();
    void this.peticion.ejecutar(() => this.preferencias.cambiar({ bloquear_widget }));
  }

  /** Calla todos los sonidos, los del widget y los de la aplicación, o los devuelve. */
  cambiarSilencio(): void {
    const silencio = !this.silencio();
    void this.peticion.ejecutar(() => this.preferencias.cambiar({ silencio }));
  }

  quitar(): void {
    void this.peticion.ejecutar(() => this.nucleo.quitarWidget());
  }

  /** Al pulsar en cualquier parte. Si falla, quizá la sesión no se pause: no molesta. */
  protected usar(): void {
    this.nucleo.usarWidget().catch((error: unknown) => console.error(error));
  }

  /** Bloqueado no se arrastra: quien lo mueve es Tauri, que escucha este aviso más arriba. */
  protected sujetar(suceso: Event): void {
    if (this.bloqueado()) suceso.stopPropagation();
  }

  protected sonar(suceso: Event): void {
    sonarBoton(this.sonido, suceso);
  }

  protected sonarCampo(suceso: Event): void {
    sonarCampo(this.sonido, suceso);
  }

  protected sonarOpcion(suceso: Event): void {
    sonarOpcion(this.sonido, suceso);
  }

  /** Ctrl con +, - o 0 cambia su tamaño, como en un navegador. */
  protected atenderTecla(suceso: KeyboardEvent): void {
    if (this.freno.frenar(suceso)) return;
    const zoom = zoomDeTeclas(suceso, this.preferencias.actuales().zoom_widget);
    if (zoom === null) return;
    suceso.preventDefault();
    void this.peticion.ejecutar(() => this.preferencias.cambiar({ zoom_widget: zoom }));
  }
}
