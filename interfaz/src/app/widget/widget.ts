import { Component, OnInit, inject, signal } from '@angular/core';
import { NucleoService } from '../nucleo.service';
import { TEXTOS } from '../textos';

/** Widget del escritorio: palabras de la sesión, si se está contando y un botón. */
@Component({
  selector: 'app-widget',
  templateUrl: './widget.html',
  styleUrl: './widget.css',
})
export class Widget implements OnInit {
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.widget;
  protected readonly sesion = this.nucleo.sesion;
  protected readonly ocupado = signal(false);
  protected readonly fallo = signal(false);

  ngOnInit(): void {
    void this.ejecutar(() => this.nucleo.conectar());
  }

  /** Inicia la sesión si no hay ninguna, o la finaliza. */
  protected alternarSesion(): Promise<void> {
    return this.ejecutar(() =>
      this.sesion().activa ? this.nucleo.finalizar() : this.nucleo.iniciar(),
    );
  }

  /** Lanza una petición al núcleo, bloquea el botón mientras dura y enseña el fallo. */
  private async ejecutar(peticion: () => Promise<void>): Promise<void> {
    this.ocupado.set(true);
    this.fallo.set(false);
    try {
      await peticion();
    } catch (error) {
      console.error(error);
      this.fallo.set(true);
    } finally {
      this.ocupado.set(false);
    }
  }
}
