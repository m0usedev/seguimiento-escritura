import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { conMillares } from '../formato';
import { FrenoTeclado } from '../freno-teclado.service';
import { marcadorDe } from '../marcador';
import { celebrar } from '../movimiento/celebrar';
import { Cifra } from '../movimiento/cifra';
import { NucleoService } from '../nucleo.service';
import { Peticion } from '../peticion';
import { PreferenciasService } from '../preferencias.service';
import { sonarBoton, sonarCampo } from '../sonido-controles';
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
    '(click)': 'sonar($event)',
    '(change)': 'sonarCampo($event)',
    '(document:keydown)': 'atenderTecla($event)',
    '(document:keyup)': 'freno.frenar($event)',
  },
})
export class Widget implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly inyector = inject(Injector);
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
  /** Si la chincheta está puesta. */
  protected readonly fijado = signal(false);

  /** La sesión se ha parado sola al cumplir la meta: hay que decidir si seguir. */
  protected readonly cumplida = computed(() => this.sesion().cumplida);

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => {
      await this.nucleo.conectar();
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

  /** Al pulsar en cualquier parte. Si falla, quizá la sesión no se pause: no molesta. */
  protected usar(): void {
    this.nucleo.usarWidget().catch((error: unknown) => console.error(error));
  }

  protected sonar(suceso: Event): void {
    sonarBoton(this.sonido, suceso);
  }

  protected sonarCampo(suceso: Event): void {
    sonarCampo(this.sonido, suceso);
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

  protected cambiarFijado(): void {
    const fijado = !this.fijado();
    void this.peticion.ejecutar(async () => {
      await this.nucleo.fijar(fijado);
      this.fijado.set(fijado);
    });
  }

  protected editarPlantilla(id: number): void {
    void this.peticion.ejecutar(() => this.nucleo.editarPlantilla(id));
  }

  protected elegirPlantilla(suceso: Event): void {
    const valor = (suceso.target as HTMLSelectElement).value;
    void this.peticion.ejecutar(() => this.nucleo.elegirPlantilla(valor ? Number(valor) : null));
  }
}
