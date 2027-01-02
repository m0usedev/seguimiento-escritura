import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { conMillares, rellenar } from '../../../formato';
import { TEXTOS } from '../../../textos';
import { Tinta, cuantosCaben, dibujar, vaTumbada } from './dibujo';
import { Motor, crearMotor } from './motor';
import { FichaGrafica, Serie } from './tipos';

/**
 * Donde ECharts pinta una gráfica. Se carga con `@defer`, para que la librería no pese hasta que
 * hace falta. Se repinta al cambiar los datos, el tamaño o el tema.
 */
@Component({
  selector: 'app-lienzo',
  template: `
    <div class="lienzo" #lienzo></div>
    @if (faltan(); as faltan) {
      <p class="ayuda">{{ faltan }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    /* Lo de dentro no lo estira: así se mide el sitio que hay, y no el que pide */
    .lienzo {
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
  `,
})
export class Lienzo {
  readonly ficha = input.required<FichaGrafica>();
  readonly serie = input.required<Serie>();

  private readonly lienzo = viewChild.required<ElementRef<HTMLElement>>('lienzo');
  private readonly sitio = signal<{ ancho: number; alto: number } | null>(null);
  private readonly aspecto = signal(leerAspecto());
  private motor: Motor | null = null;
  /** De qué forma era lo último que se pintó: al cambiar de forma se empieza de cero. */
  private forma = '';

  /** Dice cuántas no caben. */
  protected readonly faltan = computed(() => {
    const sitio = this.sitio();
    const todos = this.serie().puntos.length;
    const faltan = sitio ? todos - cuantosCaben(this.ficha(), todos, sitio.alto) : 0;
    if (!faltan) return null;
    const { faltan: varias, unaMas } = TEXTOS.panel.graficas;
    return faltan === 1 ? unaMas : rellenar(varias, { cuantas: conMillares(faltan) });
  });

  constructor() {
    const medidor = new ResizeObserver(([{ contentRect }]) => {
      const [ancho, alto] = [Math.floor(contentRect.width), Math.floor(contentRect.height)];
      if (ancho && alto) this.sitio.set({ ancho, alto });
    });
    afterNextRender(() => medidor.observe(this.lienzo().nativeElement));
    // `ventana.ts` pone en la página las clases del tema y del movimiento reducido.
    const vigia = new MutationObserver(() => this.aspecto.set(leerAspecto()));
    vigia.observe(document.documentElement, { attributeFilter: ['class'] });
    effect(() => this.pintar());
    inject(DestroyRef).onDestroy(() => {
      medidor.disconnect();
      vigia.disconnect();
      this.motor?.dispose();
    });
  }

  private pintar(): void {
    const [ficha, serie, sitio] = [this.ficha(), this.serie(), this.sitio()];
    const { tinta, quieto } = this.aspecto();
    if (!sitio) return;
    if (this.motor) this.motor.resize({ width: sitio.ancho, height: sitio.alto });
    else this.motor = crearMotor(this.lienzo().nativeElement, sitio.ancho, sitio.alto);
    const forma = `${ficha.tipo} ${vaTumbada(ficha)}`;
    this.motor.setOption(dibujar(ficha, serie, tinta, sitio, quieto), forma !== this.forma);
    this.forma = forma;
  }
}

function leerAspecto(): { tinta: Tinta; quieto: boolean } {
  const raiz = document.documentElement;
  const estilo = getComputedStyle(raiz);
  const de = (nombre: string) => estilo.getPropertyValue(nombre).trim();
  return {
    tinta: {
      serie: de('--chart-1'),
      texto: de('--foreground'),
      apagado: de('--muted-foreground'),
      borde: de('--border'),
      tarjeta: de('--card'),
      letra: de('--letra'),
    },
    quieto: raiz.classList.contains('quieto'),
  };
}
