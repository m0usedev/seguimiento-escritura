import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { conMillares } from '../formato';
import { FrenoTeclado } from '../freno-teclado.service';
import { marcadorDe } from '../marcador';
import { esperarAnimaciones } from '../movimiento/animar';
import { celebrar } from '../movimiento/celebrar';
import { Cifra } from '../movimiento/cifra';
import { Edicion, NucleoService } from '../nucleo.service';
import { Peticion } from '../peticion';
import { PreferenciasService } from '../preferencias.service';
import { sonarBoton, sonarCampo, sonarOpcion } from '../sonido-controles';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';
import { zoomDeTeclas } from '../zoom';

/** Lo que se pide al pulsar cada botón. */
type Orden =
  | 'abrirInicio'
  | 'abrirPrincipal'
  | 'abrirResumen'
  | 'iniciar'
  | 'pausar'
  | 'quitarWidget'
  | 'seguir';

/** Widget del escritorio: proyecto, tiempo, avance, metas y los botones de la sesión. */
@Component({
  selector: 'app-widget',
  imports: [Cifra],
  templateUrl: './widget.html',
  styleUrl: './widget.css',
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
export class Widget implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly inyector = inject(Injector);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly sonido = inject(SonidoService);
  private readonly preferencias = inject(PreferenciasService);
  /** La cifra del avance, que es la que bota. */
  private readonly avance = viewChild<ElementRef<HTMLElement>>('avance');

  protected readonly freno = inject(FrenoTeclado);
  protected readonly textos = TEXTOS.widget;
  protected readonly comun = TEXTOS.comun;
  protected readonly deSesion = TEXTOS.sesion;
  protected readonly conMillares = conMillares;
  protected readonly sesion = this.nucleo.sesion;
  protected readonly marcador = marcadorDe(this.sesion);
  protected readonly peticion = new Peticion();
  /** Si no, es que lo están quitando: la página tiene un momento para desaparecer. */
  protected readonly conWidget = this.nucleo.conWidget;
  /** Si sus piezas están llegando a su sitio, que solo pasa al aparecer. */
  protected readonly montando = signal(true);
  /** Si están callados todos los sonidos, también los de la aplicación. */
  protected readonly silencio = computed(() => this.preferencias.actuales().silencio);
  /** Lo que deja ver de detrás. */
  protected readonly opacidad = computed(() => this.preferencias.actuales().opacidad_widget / 100);
  /** Lo mismo, con el ratón encima. Es igual si no se ha pedido otra cosa. */
  protected readonly opacidadEncima = computed(() => {
    const { cambiar_opacidad_encima, opacidad_widget_encima } = this.preferencias.actuales();
    return cambiar_opacidad_encima ? opacidad_widget_encima / 100 : this.opacidad();
  });
  /** Si la chincheta está puesta. */
  protected readonly fijado = signal(false);

  /** La sesión se ha parado sola al cumplir la meta: hay que decidir si seguir. */
  protected readonly cumplida = computed(() => this.sesion().cumplida);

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

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => {
      // Con los datos puestos, que son los que dicen qué piezas hay. Si fallan, sin ellos.
      await this.nucleo.conectar().finally(() => this.acabarMontaje());
      await this.nucleo.seguirWidget();
      await this.nucleo.alPremiar((recompensa) => {
        // Cuando ya se haya pintado la cifra nueva, que es la que bota.
        const cifra = () => this.avance()?.nativeElement;
        afterNextRender(() => celebrar(recompensa, cifra(), this.sonido), {
          injector: this.inyector,
        });
      });
      this.fijado.set(await this.nucleo.fijado());
    });
  }

  /** Espera a que todas las piezas estén en su sitio. Las que lleguen después no se montan. */
  private acabarMontaje(): void {
    afterNextRender(
      () =>
        void esperarAnimaciones(this.elemento.nativeElement).then(() => this.montando.set(false)),
      { injector: this.inyector },
    );
  }

  /** Al pulsar en cualquier parte. Si falla, quizá la sesión no se pause: no molesta. */
  protected usar(): void {
    this.nucleo.usarWidget().catch((error: unknown) => console.error(error));
  }

  /** Bloqueado no se arrastra: quien lo mueve es Tauri, que escucha este aviso más arriba. */
  protected sujetar(suceso: Event): void {
    if (this.preferencias.actuales().bloquear_widget) suceso.stopPropagation();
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

  protected pedir(orden: Orden): void {
    void this.peticion.ejecutar(() => this.nucleo[orden]());
  }

  protected alternarSilencio(): void {
    void this.peticion.ejecutar(() => this.preferencias.cambiar({ silencio: !this.silencio() }));
  }

  protected ofuscar(): void {
    void this.peticion.ejecutar(() => this.nucleo.ofuscar(!this.sesion().ofuscada));
  }

  protected cambiarFijado(): void {
    const fijado = !this.fijado();
    void this.peticion.ejecutar(async () => {
      await this.nucleo.fijar(fijado);
      this.fijado.set(fijado);
    });
  }

  protected elegirProyecto(suceso: Event): void {
    const id = Number((suceso.target as HTMLSelectElement).value);
    void this.peticion.ejecutar(() => this.nucleo.elegirProyecto(id));
  }

  protected editar(tipo: Edicion['tipo'], id: number): void {
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo, id }));
  }

  protected elegirPlantilla(suceso: Event): void {
    const valor = (suceso.target as HTMLSelectElement).value;
    void this.peticion.ejecutar(() => this.nucleo.elegirPlantilla(valor ? Number(valor) : null));
  }
}
