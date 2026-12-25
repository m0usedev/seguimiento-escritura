import { Component, OnInit, inject, signal } from '@angular/core';
import { conMillares } from '../formato';
import { marcadorDe } from '../marcador';
import { NucleoService } from '../nucleo.service';
import { Peticion } from '../peticion';
import { TEXTOS } from '../textos';

/** Lo que se pide al pulsar cada botón. */
type Orden = 'abrirPrincipal' | 'abrirResumen' | 'iniciar' | 'pausar' | 'seguir';

/** Widget del escritorio: proyecto, tiempo, avance, metas y los botones de la sesión. */
@Component({
  selector: 'app-widget',
  templateUrl: './widget.html',
  styleUrl: './widget.css',
})
export class Widget implements OnInit {
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.widget;
  protected readonly comun = TEXTOS.comun;
  protected readonly deSesion = TEXTOS.sesion;
  protected readonly conMillares = conMillares;
  protected readonly sesion = this.nucleo.sesion;
  protected readonly marcador = marcadorDe(this.sesion);
  protected readonly peticion = new Peticion();
  /** Si la chincheta está puesta. */
  protected readonly fijado = signal(false);

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => {
      await this.nucleo.conectar();
      this.fijado.set(await this.nucleo.fijado());
    });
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

  protected pasarPlantilla(adelante: boolean): void {
    void this.peticion.ejecutar(() => this.nucleo.pasarPlantilla(adelante));
  }
}
