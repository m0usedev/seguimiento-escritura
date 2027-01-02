import { Component, ViewEncapsulation, computed, inject, input, signal } from '@angular/core';
import { ANCHOS, anchoCercano } from '../pizarra/pizarra';
import { PreferenciasService } from '../preferencias.service';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';
import { Tablero } from './tablero';

/**
 * El borde del widget del que se tira para hacerlo más ancho o más estrecho, a saltos. Está en
 * los dos lados, porque crece hacia donde tiene sitio. Mientras se tira se ven los anchos que hay.
 */
@Component({
  selector: 'app-tirador',
  template: `
    @if (estirando()) {
      <p class="anchos" aria-hidden="true">
        @for (uno of anchos; track uno) {
          <span [class.puesto]="uno === ancho()">{{ uno }}</span>
        }
      </p>
    }
  `,
  styleUrl: './tirador.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    role: 'separator',
    'aria-orientation': 'vertical',
    tabindex: '0',
    '[attr.aria-label]': 'textos.ancho',
    '[attr.aria-valuenow]': 'ancho()',
    '[attr.aria-valuemin]': 'anchos[0]',
    '[attr.aria-valuemax]': 'anchos[anchos.length - 1]',
    '[title]': 'textos.ayudaAncho',
    '[class]': 'lado()',
    // Si no, al tirar de él se movería la ventana
    '(mousedown)': '$event.stopPropagation()',
    '(pointerdown)': 'coger($event)',
    '(pointermove)': 'mover($event)',
    '(pointerup)': 'soltar()',
    '(pointercancel)': 'dejar()',
    '(keydown)': 'conTecla($event)',
  },
})
export class Tirador {
  private readonly tablero = inject(Tablero);
  private readonly preferencias = inject(PreferenciasService);
  private readonly sonido = inject(SonidoService);

  readonly lado = input.required<'izquierda' | 'derecha'>();

  protected readonly textos = TEXTOS.pizarra;
  protected readonly anchos = ANCHOS;
  protected readonly ancho = computed(() => this.tablero.pizarra()?.ancho ?? ANCHOS[0]);
  /** Dónde se cogió, en la pantalla, y lo que medía el widget. */
  protected readonly estirando = signal<{ x: number; ancho: number } | null>(null);

  protected coger(suceso: PointerEvent): void {
    if (suceso.button !== 0) return;
    (suceso.currentTarget as HTMLElement).setPointerCapture(suceso.pointerId);
    this.estirando.set({ x: suceso.screenX, ancho: this.ancho() });
    this.sonido.tocar('coger');
  }

  /** Se mide en la pantalla, porque la ventana cambia de sitio y de tamaño mientras se tira. */
  protected mover(suceso: PointerEvent): void {
    const inicio = this.estirando();
    if (!inicio) return;
    const zoom = this.preferencias.actuales().zoom_widget / 100;
    const sentido = this.lado() === 'derecha' ? 1 : -1;
    this.poner(anchoCercano(inicio.ancho + ((suceso.screenX - inicio.x) * sentido) / zoom));
  }

  protected soltar(): void {
    if (this.estirando()) this.sonido.tocar('soltar');
    this.estirando.set(null);
  }

  /** Lo devuelve a como estaba. */
  protected dejar(): void {
    const inicio = this.estirando();
    this.estirando.set(null);
    if (inicio) this.poner(inicio.ancho);
  }

  protected conTecla(suceso: KeyboardEvent): void {
    if (suceso.key === 'Escape') return this.dejar();
    const paso = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[suceso.key];
    if (!paso) return;
    suceso.preventDefault();
    const nuevo = ANCHOS[ANCHOS.indexOf(this.ancho()) + paso];
    if (nuevo) this.poner(nuevo);
  }

  private poner(ancho: number): void {
    const pizarra = this.tablero.pizarra();
    if (!pizarra || pizarra.ancho === ancho) return;
    this.sonido.tocar('hueco');
    this.tablero.cambiar({ ...pizarra, ancho });
  }
}
