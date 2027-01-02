import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { conMillares, rellenar } from '../../../formato';
import { TEXTOS } from '../../../textos';
import { Sitio, Tinta, dibujar, dondeCaen, puntosQueSeVen, vaTumbada } from './dibujo';
import { unidadDe } from './frases-de-graficas';
import { Motor, crearMotor } from './motor';
import { FichaGrafica, Punto, Serie } from './tipos';

/** A qué distancia de un punto suelto se puede pulsar: el punto es más pequeño que un dedo. */
const CERCA = 16;

/**
 * Donde ECharts pinta una gráfica. Se carga con `@defer`, para que la librería no pese hasta que
 * hace falta. Se repinta al cambiar los datos, el tamaño o el tema.
 *
 * Al pulsar dice qué barra o qué punto es. Con el teclado se llega a lo mismo desde la tabla.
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
  /** Los de sus medidas. */
  readonly nombres = input.required<readonly string[]>();
  readonly pulsado = output<Punto>();

  private readonly lienzo = viewChild.required<ElementRef<HTMLElement>>('lienzo');
  private readonly sitio = signal<Sitio | null>(null);
  private readonly aspecto = signal(leerAspecto());
  private motor: Motor | null = null;
  /** De qué forma era lo último que se pintó: al cambiar de forma se empieza de cero. */
  private forma = '';

  /** Los que se dibujan, en su orden. */
  private readonly puntos = computed(() => {
    const sitio = this.sitio();
    return sitio ? puntosQueSeVen(this.ficha(), this.serie().puntos, sitio.alto) : [];
  });
  /** Dice cuántas barras no caben. */
  protected readonly faltan = computed(() => {
    const faltan = this.serie().puntos.length - this.puntos().length;
    if (!faltan || !this.sitio() || !vaTumbada(this.ficha())) return null;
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
    else this.motor = this.crear(sitio);
    const medidas = ficha.medidas.map((una) => `${una.forma} ${unidadDe(una)}`);
    const forma = [ficha.tipo, vaTumbada(ficha), ...medidas].join();
    const dibujo = dibujar(ficha, serie, this.nombres(), tinta, sitio, quieto);
    this.motor.setOption(dibujo, forma !== this.forma);
    this.forma = forma;
  }

  private crear({ ancho, alto }: Sitio): Motor {
    const motor = crearMotor(this.lienzo().nativeElement, ancho, alto);
    // Se escucha en todo el dibujo, y no en cada barra: una barra baja sería difícil de acertar.
    const todo = motor.getZr();
    todo.on('click', ({ offsetX, offsetY }) => {
      const punto = this.puntoEn(motor, offsetX, offsetY);
      if (punto) this.pulsado.emit(punto);
    });
    todo.on('mousemove', ({ offsetX, offsetY }) =>
      todo.setCursorStyle(this.puntoEn(motor, offsetX, offsetY) ? 'pointer' : 'default'),
    );
    return motor;
  }

  /** Lo que hay en un sitio del dibujo: vale toda la columna, o la fila si van tumbadas. */
  private puntoEn(motor: Motor, x: number, y: number): Punto | undefined {
    const [ficha, puntos, sitio] = [this.ficha(), this.puntos(), this.sitio()];
    if (!sitio) return undefined;
    if (vaTumbada(ficha)) return puntos[Math.floor((y / sitio.alto) * puntos.length)];
    if (!motor.containPixel({ gridIndex: 0 }, [x, y])) return undefined;
    if (ficha.tipo !== 'dispersion') {
      const [columna] = motor.convertFromPixel({ gridIndex: 0 }, [x, y]);
      return puntos[columna];
    }
    const lejos = dondeCaen(ficha, puntos).map((donde) => {
      const [suyaX, suyaY] = motor.convertToPixel({ gridIndex: 0 }, donde);
      return Math.hypot(suyaX - x, suyaY - y);
    });
    const menos = Math.min(...lejos);
    return menos <= CERCA ? puntos[lejos.indexOf(menos)] : undefined;
  }
}

function leerAspecto(): { tinta: Tinta; quieto: boolean } {
  const raiz = document.documentElement;
  const estilo = getComputedStyle(raiz);
  const de = (nombre: string) => estilo.getPropertyValue(nombre).trim();
  return {
    tinta: {
      series: [1, 2, 3, 4].map((cual) => de(`--chart-${cual}`)),
      texto: de('--foreground'),
      apagado: de('--muted-foreground'),
      borde: de('--border'),
      tarjeta: de('--card'),
      letra: de('--letra'),
    },
    quieto: raiz.classList.contains('quieto'),
  };
}
