import { Component, ViewEncapsulation, computed, inject, input, output } from '@angular/core';
import { rellenar } from '../formato';
import { Carga } from '../pizarra/mover';
import { TEXTOS } from '../textos';
import { Tablero } from './tablero';

/** El menú «⋯» de un grupo o de un panel: lo mismo que se hace arrastrando, sin arrastrar. */
@Component({
  selector: 'app-menu-mover',
  template: `
    <select
      class="menu"
      [attr.aria-label]="conNombre(textos.menu)"
      [title]="conNombre(textos.menu)"
      (change)="elegir($event)"
    >
      <button type="button">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12h.01M12 12h.01M19 12h.01" />
        </svg>
      </button>
      <option value="" hidden selected></option>
      @if (grupo() !== null) {
        <option value="sacar">{{ textos.sacar }}</option>
      }
      @if (enFila() !== null) {
        <option value="fila">{{ enFila() ? textos.apilar : textos.enFila }}</option>
        <option value="separar">{{ textos.separar }}</option>
      }
      @for (pagina of otras(); track pagina.id) {
        <option [value]="pagina.id">{{ aPestana(pagina.nombre) }}</option>
      }
      <option value="nueva">{{ textos.aPestanaNueva }}</option>
    </select>
  `,
  styleUrl: './menu-mover.css',
  encapsulation: ViewEncapsulation.None,
})
export class MenuMover {
  private readonly tablero = inject(Tablero);

  /** Lo que mueve. */
  readonly carga = input.required<Carga>();
  readonly nombre = input.required<string>();
  /** El grupo del que se puede sacar, si es un panel que está en uno. */
  readonly grupo = input<number | null>(null);
  /** Si el grupo va en fila. Vacío si es un panel. */
  readonly enFila = input<boolean | null>(null);
  readonly fila = output();
  readonly separar = output();

  protected readonly textos = TEXTOS.pizarra;
  protected readonly otras = computed(() => {
    const abierta = this.tablero.pagina();
    return this.tablero.paginas().filter((pagina) => pagina !== abierta);
  });

  protected conNombre(texto: string): string {
    return rellenar(texto, { nombre: this.nombre() });
  }

  protected aPestana(nombre: string): string {
    return rellenar(this.textos.aPestana, { nombre });
  }

  protected elegir(suceso: Event): void {
    const campo = suceso.target as HTMLSelectElement;
    const { value } = campo;
    // Es un menú: no se queda nada elegido
    campo.value = '';
    const grupo = this.grupo();
    if (value === 'fila') this.fila.emit();
    else if (value === 'separar') this.separar.emit();
    else if (value === 'sacar' && grupo !== null) {
      this.tablero.llevar(this.carga(), { lado: 'abajo', de: grupo });
    } else if (value === 'nueva') this.aNueva();
    else if (value) this.tablero.llevar(this.carga(), { dentro: Number(value) });
  }

  /** La pestaña nueva se llama como lo que se lleva. */
  private aNueva(): void {
    this.tablero.llevar(this.carga(), { paginaNueva: this.nombre() });
  }
}
