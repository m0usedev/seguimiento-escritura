import { Component, computed, effect, inject, signal } from '@angular/core';
import { conMillares, duracion, fechaYHora, hora } from '../../formato';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { CifrasSesion } from '../campos/cifras-sesion';
import { DatosService, DetalleSesion, Etiqueta, FichaSesion } from '../datos.service';

/** Las últimas sesiones, solo para consultarlas. */
@Component({
  selector: 'app-historial',
  imports: [CifrasSesion],
  templateUrl: './historial.html',
  styleUrl: './historial.css',
})
export class Historial {
  private readonly datos = inject(DatosService);
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.historial;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
  protected readonly duracion = duracion;
  protected readonly fechaYHora = fechaYHora;
  protected readonly hora = hora;
  protected readonly peticion = new Peticion();

  protected readonly sesiones = signal<FichaSesion[] | null>(null);
  protected readonly abierta = signal<{ id: number; detalle: DetalleSesion } | null>(null);
  private readonly etiquetas = signal<Etiqueta[]>([]);
  private readonly situacion = computed(() => this.nucleo.sesion().situacion);

  constructor() {
    // Se carga al abrir y otra vez cuando termina una sesión.
    effect(() => {
      this.situacion();
      void this.peticion.ejecutar(async () => {
        this.etiquetas.set(await this.datos.etiquetas());
        this.sesiones.set(await this.datos.historial());
      });
    });
  }

  /** Los nombres de las etiquetas de una sesión. */
  protected nombres(ficha: FichaSesion): string {
    return this.etiquetas()
      .filter(({ id }) => ficha.etiquetas.includes(id))
      .map(({ nombre }) => nombre)
      .join(', ');
  }

  /** Abre o cierra el detalle de una sesión. */
  protected alternar(id: number): void {
    if (this.abierta()?.id === id) {
      this.abierta.set(null);
      return;
    }
    void this.peticion.ejecutar(async () => {
      this.abierta.set({ id, detalle: await this.datos.detalle(id) });
    });
  }

  /** «10:31 – 10:40 · 9:00». Todo lo de una sesión finalizada tiene final. */
  protected tramo(inicio: number, fin: number | null): string {
    const final = fin ?? inicio;
    return `${hora(inicio)} – ${hora(final)} · ${duracion(final - inicio)}`;
  }
}
