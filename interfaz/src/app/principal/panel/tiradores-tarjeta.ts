import { Component, input, output } from '@angular/core';
import { rellenar } from '../../formato';
import { TEXTOS } from '../../textos';
import { Silueta, Tirador } from './estirar-tarjeta';
import { FichaDeTarjeta } from './lista-de-tarjetas';
import { Tamano } from './tamanos';

/** Los bordes y la esquina de los que se tira para estirar una tarjeta, y la silueta que sale. */
@Component({
  selector: 'app-tiradores-tarjeta',
  template: `
    <div class="tirador lado" (pointerdown)="desde($event, 'lado')"></div>
    <div class="tirador pie" (pointerdown)="desde($event, 'pie')"></div>
    <button
      type="button"
      class="tirador esquina"
      data-sonido="ninguno"
      [attr.aria-label]="rotulo()"
      [title]="rotulo()"
      (pointerdown)="desde($event, 'esquina')"
      (keydown)="tecla.emit($event)"
    ></button>
    @if (silueta(); as silueta) {
      <div
        class="silueta"
        [style.width.px]="silueta.mideAncho"
        [style.height.px]="silueta.mideAlto"
      >
        <span>{{ tamano(silueta) }}</span>
      </div>
    }
  `,
  styleUrl: './tiradores-tarjeta.css',
})
export class TiradoresTarjeta {
  readonly ficha = input.required<FichaDeTarjeta>();
  /** Solo mientras se estira esta. */
  readonly silueta = input<Silueta | null>(null);
  readonly tirar = output<{ suceso: PointerEvent; tirador: Tirador }>();
  readonly tecla = output<KeyboardEvent>();

  private readonly textos = TEXTOS.panel;

  protected desde(suceso: PointerEvent, tirador: Tirador): void {
    this.tirar.emit({ suceso, tirador });
  }

  protected rotulo(): string {
    const { nombre } = this.ficha();
    return rellenar(this.textos.tamano, { nombre, tamano: this.tamano(this.ficha()) });
  }

  /** «Mediano» o «mediano de ancho, pequeño de alto». */
  protected tamano({ ancho, alto }: Tamano): string {
    const [a, b] = [this.textos.iguales[ancho - 1], this.textos.iguales[alto - 1]];
    return ancho === alto ? a : rellenar(this.textos.distintos, { ancho: a, alto: b });
  }
}
