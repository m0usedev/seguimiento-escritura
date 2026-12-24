import { Component, OnInit, inject, signal } from '@angular/core';
import { NucleoService } from '../nucleo.service';
import { Peticion } from '../peticion';
import { TEXTOS } from '../textos';
import { Aplicaciones } from './aplicaciones/aplicaciones';
import { Copias } from './copias/copias';
import { Proyectos } from './proyectos/proyectos';

type Apartado = 'proyectos' | 'aplicaciones' | 'copias';

/** Ventana principal, con un apartado visible cada vez. */
@Component({
  selector: 'app-principal',
  imports: [Aplicaciones, Copias, Proyectos],
  templateUrl: './principal.html',
  styleUrl: './principal.css',
})
export class Principal implements OnInit {
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.principal;
  protected readonly sesion = this.nucleo.sesion;
  protected readonly peticion = new Peticion();
  protected readonly apartados: readonly Apartado[] = ['proyectos', 'aplicaciones', 'copias'];
  protected readonly actual = signal<Apartado>('proyectos');

  ngOnInit(): void {
    void this.peticion.ejecutar(() => this.nucleo.conectar());
  }
}
