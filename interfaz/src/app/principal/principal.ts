import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { NucleoService } from '../nucleo.service';
import { Peticion } from '../peticion';
import { TEXTOS } from '../textos';
import { Aplicaciones } from './aplicaciones/aplicaciones';
import { Copias } from './copias/copias';
import { Historial } from './historial/historial';
import { Plantillas } from './plantillas/plantillas';
import { Proyectos } from './proyectos/proyectos';
import { ApartadoSesion } from './sesion/sesion';

const APARTADOS = [
  'sesion',
  'historial',
  'plantillas',
  'proyectos',
  'aplicaciones',
  'copias',
] as const;
type Apartado = (typeof APARTADOS)[number];

/** Ventana principal, con un apartado visible cada vez. */
@Component({
  selector: 'app-principal',
  imports: [Aplicaciones, ApartadoSesion, Copias, Historial, Plantillas, Proyectos],
  templateUrl: './principal.html',
  styleUrl: './principal.css',
})
export class Principal implements OnInit {
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.principal;
  protected readonly peticion = new Peticion();
  protected readonly apartados = APARTADOS;
  protected readonly actual = signal<Apartado>('sesion');

  private readonly situacion = computed(() => this.nucleo.sesion().situacion);
  /** Con una sesión sin finalizar no se cambia de proyecto ni de aplicaciones. */
  protected readonly bloqueado = computed(
    () =>
      this.situacion() !== 'ninguna' &&
      (this.actual() === 'proyectos' || this.actual() === 'aplicaciones'),
  );

  constructor() {
    // «Finalizar» en el widget abre esta ventana para rellenar el resumen.
    effect(() => {
      if (this.situacion() === 'resumen') this.actual.set('sesion');
    });
  }

  ngOnInit(): void {
    void this.peticion.ejecutar(() => this.nucleo.conectar());
  }
}
