import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Renglon } from './resumir';

/**
 * Los datos de unos días, en columnas. Van en su orden y solo se ven los que caben enteros en el
 * sitio que le den. El que no cabe deja su hueco a los siguientes, y vuelve si crece. Sirve para cualquier tarjeta del panel.
 */
@Component({
  selector: 'app-datos-de-tramo',
  template: `
    @for (renglon of renglones(); track renglon.nombre) {
      <div class="dato" role="listitem">
        <span class="nombre" [title]="renglon.nombre">{{ renglon.nombre }}</span>
        @if (renglon.lista; as lista) {
          @for (parte of lista; track $index) {
            <span class="parte" [class.ofuscado]="ofuscado()">
              <span class="de" [title]="parte.nombre">{{ parte.nombre }}</span>
              <b>{{ parte.valor }}</b>
            </span>
          }
          @if (renglon.resto; as resto) {
            <span class="nombre">{{ resto }}</span>
          }
        } @else {
          <b class="valor" [class.ofuscado]="ofuscado()">{{ renglon.valor }}</b>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: 1;
      flex-flow: column wrap;
      align-content: flex-start;
      gap: 8px 24px;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      font-variant-numeric: tabular-nums;
    }
    .dato {
      display: grid;
      width: 144px;
    }
    .nombre {
      overflow: hidden;
      color: var(--muted-foreground);
      font-size: 12px;
      line-height: 16px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .valor {
      font-weight: 600;
      line-height: 20px;
    }
    .parte {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      line-height: 18px;
    }
    .parte b {
      font-weight: 600;
    }
    .de {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  host: { role: 'list' },
})
export class DatosDeTramo {
  readonly renglones = input.required<readonly Renglon[]>();
  /** Si las cifras no se pueden leer. */
  readonly ofuscado = input(false);

  private readonly medido = signal(0);

  constructor() {
    const caja = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const vigia = new ResizeObserver(() => this.medido.update((veces) => veces + 1));
    vigia.observe(caja);
    inject(DestroyRef).onDestroy(() => vigia.disconnect());
    afterRenderEffect(() => {
      this.renglones();
      this.medido();
      const sitio = caja.getBoundingClientRect();
      const datos = [...caja.children] as HTMLElement[];
      for (const dato of datos) dato.style.display = '';
      // De uno en uno: al quitar el que no cabe, los siguientes suben.
      for (const dato of datos) {
        const { right, bottom } = dato.getBoundingClientRect();
        const cabe = right <= sitio.right + 1 && bottom <= sitio.bottom + 1;
        if (!cabe) dato.style.display = 'none';
      }
    });
  }
}
