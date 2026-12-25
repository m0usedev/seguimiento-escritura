import { Component, computed, input } from '@angular/core';
import { duracion } from '../../formato';
import { TEXTOS } from '../../textos';
import { TiempoPorPrograma } from '../datos.service';

const textos = TEXTOS.reparto;

/** En qué se ha ido el tiempo de una sesión, en el resumen y en el historial. */
@Component({
  selector: 'app-reparto',
  template: `
    @for (grupo of grupos(); track grupo.titulo) {
      <h3>{{ grupo.titulo }}</h3>
      <ul>
        @for (parte of grupo.partes; track parte.nombre) {
          <li>{{ parte.nombre }} · {{ parte.tiempo }} · {{ parte.porcentaje }}</li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
      flex-basis: 100%;
    }
    h3 {
      margin: 0 0 4px;
      color: #51625c;
      font-size: 13px;
      font-weight: 600;
    }
    ul {
      margin-bottom: 12px;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class Reparto {
  readonly partes = input.required<readonly TiempoPorPrograma[]>();

  /** Lo trabajado y lo que ha estado en pausa. El porcentaje es de toda la sesión. */
  protected readonly grupos = computed(() => {
    const total = this.partes().reduce((suma, { segundos }) => suma + segundos, 0);
    const grupo = (titulo: string, trabajando: boolean) => ({
      titulo,
      partes: this.partes()
        .filter((parte) => parte.trabajando === trabajando)
        .map(({ nombre, segundos }) => ({
          nombre: nombrePrograma(nombre),
          tiempo: duracion(segundos),
          porcentaje: enPorcentaje(segundos, total),
        })),
    });
    return [grupo(textos.trabajando, true), grupo(textos.enPausa, false)].filter(
      ({ partes }) => partes.length,
    );
  });
}

/**
 * El nombre de un programa. Lo que no es un programa llega con una marca, como
 * «@bloqueo». Están en `crates/nucleo/src/reparto.rs`.
 */
export function nombrePrograma(nombre: string | null): string {
  const marcas: Record<string, string> = textos.marcas;
  return marcas[nombre ?? '@otro'] ?? nombre;
}

function enPorcentaje(parte: number, total: number): string {
  const porcentaje = Math.round((parte * 100) / total);
  return porcentaje ? `${porcentaje} %` : textos.menosDeUno;
}
