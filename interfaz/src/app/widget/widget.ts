import { Component, OnInit, inject } from '@angular/core';
import { conMillares } from '../formato';
import { NucleoService } from '../nucleo.service';
import { Peticion } from '../peticion';
import { TEXTOS } from '../textos';

/** Widget del escritorio: proyecto, avance de la sesión, si se cuenta y un botón. */
@Component({
  selector: 'app-widget',
  templateUrl: './widget.html',
  styleUrl: './widget.css',
})
export class Widget implements OnInit {
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.widget;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
  protected readonly sesion = this.nucleo.sesion;
  protected readonly peticion = new Peticion();

  ngOnInit(): void {
    void this.peticion.ejecutar(() => this.nucleo.conectar());
  }

  /** Inicia la sesión si no hay ninguna, o la finaliza. */
  protected alternarSesion(): void {
    void this.peticion.ejecutar(() =>
      this.sesion().activa ? this.nucleo.finalizar() : this.nucleo.iniciar(),
    );
  }

  protected abrirPrincipal(): void {
    void this.peticion.ejecutar(() => this.nucleo.abrirPrincipal());
  }
}
