import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { conMillares } from '../../formato';
import { bote, quieto } from '../../movimiento/animar';
import { rodar } from '../../movimiento/rodar';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { FichaSesion } from '../datos.service';

const textos = TEXTOS.recuento;

/**
 * El recuento de una sesión: las cifras aparecen de una en una, de lo pequeño a lo
 * importante, y termina con el avance. Solo adorna: la sesión ya está guardada, y un clic,
 * Intro o Escape lo completan al instante.
 */
@Component({
  selector: 'app-recuento',
  templateUrl: './recuento.html',
  styleUrl: './recuento.css',
  host: {
    '(document:click)': 'completar()',
    '(document:keydown.enter)': 'completar()',
    '(document:keydown.escape)': 'completar()',
  },
})
export class Recuento {
  private readonly sonido = inject(SonidoService);
  private readonly cifraTotal = viewChild<ElementRef<HTMLElement>>('cifra');

  readonly ficha = input.required<FichaSesion>();
  /** Los días seguidos escribiendo. Sin ellos no hay línea. */
  readonly racha = input<number | null>(null);

  protected readonly textos = textos;
  protected readonly conMillares = conMillares;

  /** Las cifras pequeñas, en el orden en que salen. */
  protected readonly lineas = computed(() => {
    const racha = this.racha();
    return [
      { nombre: textos.escritas, valor: this.ficha().escritas, signo: '' },
      { nombre: textos.borradas, valor: this.ficha().borradas, signo: '−' },
      { nombre: textos.minutos, valor: Math.round(this.ficha().trabajado_s / 60), signo: '' },
      ...(racha ? [{ nombre: textos.racha, valor: racha, signo: '' }] : []),
    ];
  });

  /** Por dónde va: cuántas líneas se ven, lo que marca la última y lo que marca el total. */
  protected readonly visibles = signal(0);
  protected readonly subiendo = signal(0);
  protected readonly total = signal<number | null>(null);
  protected readonly terminado = signal(false);

  constructor() {
    afterNextRender(() => void this.contar());
    inject(DestroyRef).onDestroy(() => this.terminado.set(true));
  }

  /** Dónde está la cifra del avance, para que salga volando desde ahí. */
  sitioDelTotal(): DOMRect | undefined {
    return this.cifraTotal()?.nativeElement.getBoundingClientRect();
  }

  protected completar(): void {
    this.terminado.set(true);
  }

  /** Lo que marca una línea: la última que ha salido todavía está subiendo. */
  protected cifraDe(linea: number, valor: number): number {
    return !this.terminado() && linea === this.visibles() - 1 ? this.subiendo() : valor;
  }

  /** Cuenta todo el recuento. Después de cada espera mira si ya se ha completado. */
  private async contar(): Promise<void> {
    const completado = () => this.terminado();
    if (quieto()) {
      this.completar();
      this.sonido.tocar('final');
      return;
    }
    for (const [i, { valor }] of this.lineas().entries()) {
      await esperar(170);
      if (completado()) return;
      this.subiendo.set(0);
      this.visibles.set(i + 1);
      // Cada línea empieza un tono más aguda que la anterior.
      const alSaltar = (salto: number) => this.sonido.tocar('paso', i + salto);
      const duracion = valor > 50 ? 420 : 200;
      await rodar(valor, duracion, (cifra) => this.subiendo.set(cifra), alSaltar, completado);
    }
    // Esta pausa crea la expectación.
    await esperar(320);
    if (completado()) return;
    const alSaltar = (salto: number) => this.sonido.tocar('paso', 2 + salto);
    const avance = this.ficha().avance;
    await rodar(avance, 700, (cifra) => this.total.set(cifra), alSaltar, completado);
    if (completado()) return;
    this.completar();
    this.sonido.tocar('final');
    const cifra = this.cifraTotal();
    if (cifra) await bote(cifra.nativeElement, 1.25);
  }
}

function esperar(tiempo: number): Promise<void> {
  return new Promise((seguir) => setTimeout(seguir, tiempo));
}
