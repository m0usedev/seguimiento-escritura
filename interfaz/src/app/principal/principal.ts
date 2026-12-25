import {
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HlmToasterImports } from '@spartan-ng/helm/sonner';
import { NucleoService } from '../nucleo.service';
import { Peticion } from '../peticion';
import { PreferenciasService } from '../preferencias.service';
import { sonarBoton } from '../sonido-botones';
import { SonidoService } from '../sonido.service';
import { zoomDeTeclas } from '../zoom';
import { Ajustes } from './ajustes/ajustes';
import { APARTADOS, Apartado, BarraLateral } from './barra-lateral/barra-lateral';
import { BarraSesion } from './barra-sesion/barra-sesion';
import { Fallo } from './comun/fallo';
import { Papelera } from './papelera/papelera';
import { Proyectos } from './proyectos/proyectos';
import { Sesiones } from './sesiones/sesiones';

/** Ventana principal: los apartados a la izquierda, la sesión arriba y uno visible cada vez. */
@Component({
  selector: 'app-principal',
  imports: [
    Ajustes,
    BarraLateral,
    BarraSesion,
    Fallo,
    HlmToasterImports,
    Papelera,
    Proyectos,
    Sesiones,
  ],
  templateUrl: './principal.html',
  styleUrl: './principal.css',
  host: {
    '(document:click)': 'sonar($event)',
    '(document:keydown)': 'cambiarZoom($event)',
  },
})
export class Principal implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly sonido = inject(SonidoService);
  private readonly preferencias = inject(PreferenciasService);
  private readonly contenido = viewChild.required<ElementRef<HTMLElement>>('contenido');

  protected readonly peticion = new Peticion();

  protected readonly actual = signal<Apartado>('sesiones');
  /** Hacia dónde se mueve el contenido: 1 si el apartado nuevo está más abajo, o -1. */
  protected readonly sentido = signal(1);
  /** Si se está configurando una sesión a mano. */
  protected readonly aMano = signal(false);

  private readonly situacion = computed(() => this.nucleo.sesion().situacion);

  constructor() {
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
      await this.nucleo.alPedirInicio(() => this.ir('sesiones'));
    });
  }

  protected ir(apartado: Apartado): void {
    this.sentido.set(APARTADOS.indexOf(apartado) < APARTADOS.indexOf(this.actual()) ? -1 : 1);
    this.actual.set(apartado);
    this.contenido().nativeElement.scrollTop = 0;
  }

  protected configurarAMano(): void {
    this.ir('sesiones');
    this.aMano.set(true);
  }

  /** Ctrl con +, - o 0, como en un navegador. */
  protected cambiarZoom(suceso: KeyboardEvent): void {
    const zoom = zoomDeTeclas(suceso, this.preferencias.actuales().zoom_principal);
    if (zoom === null) return;
    suceso.preventDefault();
    void this.peticion.ejecutar(() => this.preferencias.cambiar({ zoom_principal: zoom }));
  }

  protected sonar(suceso: Event): void {
    sonarBoton(this.sonido, suceso);
  }
}
