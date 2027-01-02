import {
  Component,
  DestroyRef,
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
import { HlmToasterImports } from '@spartan-ng/helm/sonner';
import { FrenoTeclado } from '../freno-teclado.service';
import { celebrar } from '../movimiento/celebrar';
import { Edicion, NucleoService } from '../nucleo.service';
import { atenderNumeros } from '../numeros';
import { Peticion } from '../peticion';
import { PreferenciasService } from '../preferencias.service';
import { sonarBoton, sonarCampo, sonarOpcion } from '../sonido-controles';
import { SonidoService } from '../sonido.service';
import { zoomDeTeclas } from '../zoom';
import { Ajustes } from './ajustes/ajustes';
import { APARTADOS, Apartado, BarraLateral } from './barra-lateral/barra-lateral';
import { BarraSesion } from './barra-sesion/barra-sesion';
import { Fallo } from './comun/fallo';
import { Objetivos } from './objetivos/objetivos';
import { Panel } from './panel/panel';
import { Papelera } from './papelera/papelera';
import { EdicionService } from './edicion.service';
import { Proyectos } from './proyectos/proyectos';
import { Sesiones } from './sesiones/sesiones';

/** En qué apartado se abre cada cosa que se pide desde el widget. */
const APARTADO_DE: Record<Edicion['tipo'], Apartado> = {
  plantilla: 'proyectos',
  proyecto: 'proyectos',
  objetivo: 'objetivos',
  objetivo_en_widget: 'objetivos',
  dia: 'objetivos',
};

/** Ventana principal: los apartados a la izquierda, la sesión arriba y uno visible cada vez. */
@Component({
  selector: 'app-principal',
  imports: [
    Ajustes,
    BarraLateral,
    BarraSesion,
    Fallo,
    HlmToasterImports,
    Objetivos,
    Panel,
    Papelera,
    Proyectos,
    Sesiones,
  ],
  templateUrl: './principal.html',
  styleUrl: './principal.css',
  host: {
    '(document:click)': 'sonar($event)',
    '(document:change)': 'sonarCampo($event)',
    '(document:input)': 'sonarCampo($event)',
    '(document:focusin)': 'sonarOpcion($event)',
    '(document:pointerover)': 'sonarOpcion($event)',
    '(document:keydown)': 'atenderTecla($event)',
    '(document:keyup)': 'freno.frenar($event)',
  },
})
export class Principal implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly sonido = inject(SonidoService);
  private readonly preferencias = inject(PreferenciasService);
  private readonly edicion = inject(EdicionService);
  private readonly inyector = inject(Injector);
  protected readonly freno = inject(FrenoTeclado);
  private readonly barra = viewChild.required(BarraSesion);
  private readonly contenido = viewChild.required<ElementRef<HTMLElement>>('contenido');

  protected readonly peticion = new Peticion();
  protected readonly conWidget = this.nucleo.conWidget;
  protected readonly silencio = computed(() => this.preferencias.actuales().silencio);

  protected readonly actual = signal<Apartado>('panel');
  /** Hacia dónde se mueve el contenido: 1 si el apartado nuevo está más abajo, o -1. */
  protected readonly sentido = signal(1);
  /** Si se está configurando una sesión a mano. */
  protected readonly aMano = signal(false);

  private readonly situacion = computed(() => this.nucleo.sesion().situacion);

  constructor() {
    inject(DestroyRef).onDestroy(atenderNumeros(this.sonido));
    effect(() => {
      const situacion = this.situacion();
      // Ya ha empezado una sesión: no hay nada más que configurar.
      if (situacion !== 'ninguna') this.aMano.set(false);
      // «Finalizar» en el widget abre esta ventana para enseñar el resumen.
      if (situacion === 'resumen') this.actual.set('sesiones');
    });
  }

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => {
      await this.nucleo.conectar();
      await this.nucleo.alPremiar((recompensa) => {
        // Si la ventana se acaba de abrir, la cifra que bota todavía no está pintada.
        const cifra = () => this.barra().avance()?.nativeElement;
        afterNextRender(() => celebrar(recompensa, cifra(), this.sonido), {
          injector: this.inyector,
        });
      });
      await this.nucleo.seguirWidget();
      await this.nucleo.alPedirInicio(() => this.ir('sesiones'));
      await this.nucleo.alPedirEdicion(() => {
        void this.peticion.ejecutar(() => this.recogerEdicion());
      });
      // Si se ha pedido con esta ventana cerrada, el aviso ya ha pasado.
      await this.recogerEdicion();
    });
  }

  /** Abre lo que se ha pedido editar en el widget, si hay algo. */
  private async recogerEdicion(): Promise<void> {
    const edicion = await this.nucleo.recogerEdicion();
    if (edicion) this.editar(edicion);
  }

  /** Va a su apartado, que abre lo pedido. Las plantillas de un proyecto están en su tarjeta. */
  protected editar(edicion: Edicion): void {
    this.aMano.set(false);
    this.ir(APARTADO_DE[edicion.tipo]);
    this.edicion.pedida.set(edicion);
  }

  protected ir(apartado: Apartado): void {
    this.sentido.set(APARTADOS.indexOf(apartado) < APARTADOS.indexOf(this.actual()) ? -1 : 1);
    this.actual.set(apartado);
    this.contenido().nativeElement.scrollTop = 0;
  }

  protected alternarWidget(): void {
    void this.peticion.ejecutar(() =>
      this.conWidget() ? this.nucleo.quitarWidget() : this.nucleo.mostrarWidget(),
    );
  }

  protected alternarSilencio(): void {
    void this.peticion.ejecutar(() => this.preferencias.cambiar({ silencio: !this.silencio() }));
  }

  protected configurarAMano(): void {
    this.ir('sesiones');
    this.aMano.set(true);
  }

  /** Ctrl con +, - o 0 cambia el zoom, como en un navegador. */
  protected atenderTecla(suceso: KeyboardEvent): void {
    if (this.freno.frenar(suceso)) return;
    const zoom = zoomDeTeclas(suceso, this.preferencias.actuales().zoom_principal);
    if (zoom === null) return;
    suceso.preventDefault();
    void this.peticion.ejecutar(() => this.preferencias.cambiar({ zoom_principal: zoom }));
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
}
