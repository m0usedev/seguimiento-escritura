import { Component, input } from '@angular/core';
import { conMillares, duracion, hora } from '../../formato';
import { TEXTOS } from '../../textos';
import { ListaLogros } from '../comun/lista-logros';
import { DetalleSesion, FichaSesion } from '../datos.service';
import { CifrasSesion } from './cifras-sesion';
import { Reparto, nombrePrograma } from './reparto';

/** Todo lo de una sesión, al abrirla en el historial o en el panel. */
@Component({
  selector: 'app-detalle-sesion',
  imports: [CifrasSesion, ListaLogros, Reparto],
  templateUrl: './detalle-sesion.html',
  styles: `
    :host {
      display: block;
    }
    .lista {
      margin-bottom: 12px;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class DetalleDeSesion {
  readonly ficha = input.required<FichaSesion>();
  readonly detalle = input.required<DetalleSesion>();

  protected readonly textos = TEXTOS.historial;
  protected readonly conMillares = conMillares;
  protected readonly nombrePrograma = nombrePrograma;

  /** «10:31 – 10:40 · 9:00». Todo lo de una sesión finalizada tiene final. */
  protected tramo(inicio: number, fin: number | null): string {
    const final = fin ?? inicio;
    return `${hora(inicio)} – ${hora(final)} · ${duracion(final - inicio)}`;
  }
}
