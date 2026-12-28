import { Component, computed, input } from '@angular/core';
import { rellenar } from '../../formato';
import { TEXTOS } from '../../textos';
import { Unidad, arriba, cantidad, progreso } from './frases';
import { Situacion } from './tipos';

/**
 * La barra de un objetivo, con una marca donde se debería ir hoy.
 *
 * Es propia porque la de spartan/ui no admite ni la marca ni pasar del 100 %. Al pasarse, la
 * barra entera es lo hecho y la marca señala dónde estaba la meta.
 */
@Component({
  selector: 'app-barra-objetivo',
  template: `
    <div
      class="barra"
      role="progressbar"
      aria-valuemin="0"
      [class.cumplida]="cumplida()"
      [attr.aria-label]="nombre()"
      [attr.aria-valuemax]="situacion().meta"
      [attr.aria-valuenow]="valor()"
      [attr.aria-valuetext]="texto()"
      [style.--color]="color()"
    >
      <span class="relleno" [style.transform]="'scaleX(' + parte() + ')'"></span>
    </div>
    @if (marca(); as marca) {
      <span class="marca" [style.left.%]="marca" [title]="ayuda()"></span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      padding-block: 4px;
    }
    .barra {
      height: 12px;
      overflow: hidden;
      border-radius: 6px;
      background: var(--heat-0);
      box-shadow: inset 0 0 0 1px var(--border);
    }
    .relleno {
      display: block;
      height: 100%;
      background: var(--color);
      transform-origin: left;
      transition: transform 460ms var(--firme);
    }
    .cumplida .relleno {
      background: var(--prize);
    }
    .marca {
      position: absolute;
      top: 0;
      width: 4px;
      height: 20px;
      margin-left: -2px;
      border: 1px solid var(--card);
      border-radius: 2px;
      background: var(--foreground);
    }
  `,
})
export class BarraObjetivo {
  readonly nombre = input.required<string>();
  readonly situacion = input.required<Situacion>();
  readonly unidad = input.required<Unidad>();
  readonly color = input.required<string>();

  protected readonly cumplida = computed(() => this.situacion().hecho >= this.situacion().meta);
  /** Lo que vale la barra llena. */
  private readonly tope = computed(() => Math.max(this.situacion().hecho, this.situacion().meta));
  protected readonly parte = computed(() => Math.max(0, this.situacion().hecho) / this.tope());
  protected readonly valor = computed(() =>
    Math.min(Math.max(0, this.situacion().hecho), this.situacion().meta),
  );
  protected readonly texto = computed(() => progreso(this.situacion(), 'ambos', this.unidad()));

  /** Dónde va la marca, en tanto por ciento. Sin plazo no hay con qué comparar. */
  protected readonly marca = computed(() => {
    const { hecho, meta, plazos } = this.situacion();
    if (hecho > meta) return (meta / hecho) * 100;
    // Al final del todo no dice nada: ahí ya está la meta.
    const marca = plazos[0]?.marca;
    return marca && marca < meta ? (marca / meta) * 100 : null;
  });

  protected readonly ayuda = computed(() => {
    const { hecho, meta, plazos } = this.situacion();
    if (hecho > meta)
      return `${TEXTOS.objetivos.formulario.meta}: ${cantidad(meta, this.unidad())}`;
    const marca = cantidad(arriba(plazos[0]?.marca ?? 0), this.unidad());
    return rellenar(TEXTOS.objetivos.marca, { marca });
  });
}
