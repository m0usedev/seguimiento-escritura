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
import { NombreSonido, SonidoService } from '../sonido.service';
import { Ajustes } from './ajustes/ajustes';
import { APARTADOS, Apartado, BarraLateral } from './barra-lateral/barra-lateral';
import { BarraSesion } from './barra-sesion/barra-sesion';
import { BorradoService } from './borrado.service';
import { Fallo } from './comun/fallo';
import { Proyectos } from './proyectos/proyectos';
import { Sesiones } from './sesiones/sesiones';

/** Ventana principal: los apartados a la izquierda, la sesión arriba y uno visible cada vez. */
@Component({
  selector: 'app-principal',
  imports: [Ajustes, BarraLateral, BarraSesion, Fallo, HlmToasterImports, Proyectos, Sesiones],
  templateUrl: './principal.html',
  styleUrl: './principal.css',
  host: {
    '(document:click)': 'sonar($event)',
    '(window:pagehide)': 'terminarBorrados()',
  },
})
export class Principal implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly sonido = inject(SonidoService);
  private readonly borrado = inject(BorradoService);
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
    void this.peticion.ejecutar(() => this.nucleo.conectar());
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

  /** Lo borrado hace menos de seis segundos se borra ya, porque se cierra la ventana. */
  protected terminarBorrados(): void {
    void this.borrado.terminarTodo();
  }

  /** El sonido de cualquier botón. `data-sonido` dice cuál; si no, el de pulsar. */
  protected sonar(suceso: Event): void {
    const boton = (suceso.target as Element).closest<HTMLElement>(
      'button, summary, input[role=switch]',
    );
    if (!boton) return;
    const nombre = (boton.dataset['sonido'] ?? 'pulsar') as NombreSonido;
    // En una fila de pestañas, cada una suena más aguda que la anterior.
    const pestanas = [...(boton.parentElement?.querySelectorAll('[data-sonido=pestana]') ?? [])];
    this.sonido.tocar(nombre, Math.max(0, pestanas.indexOf(boton)));
  }
}
