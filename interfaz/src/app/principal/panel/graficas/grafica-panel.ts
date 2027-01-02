import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { hoy } from '../../../formato';
import { Cifra } from '../../../movimiento/cifra';
import { NucleoService } from '../../../nucleo.service';
import { SonidoService } from '../../../sonido.service';
import { TEXTOS } from '../../../textos';
import { Campo } from '../../datos.service';
import { nombrarDias } from '../frases-del-panel';
import { PanelService } from '../panel.service';
import { Filtros, SIN_FILTROS } from '../tipos';
import { sonVarias } from './circular';
import {
  conUnidad,
  decirFechas,
  esDeTiempo,
  nombrarMedida,
  queEsElTotal,
  redondear,
} from './frases-de-graficas';
import { Lienzo } from './lienzo';
import { TablaGrafica } from './tabla-grafica';
import { Elemento, Fechas, FichaGrafica, Punto, Serie } from './tipos';

/** Lo que se está viendo: los datos con la ficha y los días con los que se pidieron. */
interface Leido {
  ficha: FichaGrafica;
  dias: readonly string[];
  serie: Serie;
}

/**
 * Una gráfica del panel: pide sus datos y los enseña dibujados, en tabla o como una cifra. Al pulsar
 * una barra, un punto o una fila enseña solo ese elemento y las sesiones de las que sale.
 */
@Component({
  selector: 'app-grafica-panel',
  imports: [Cifra, HlmButtonImports, Lienzo, TablaGrafica],
  templateUrl: './grafica-panel.html',
  styleUrl: './grafica-panel.css',
})
export class GraficaPanel {
  private readonly panel = inject(PanelService);
  private readonly sesion = inject(NucleoService).sesion;
  private readonly sonido = inject(SonidoService);
  private readonly inyector = inject(Injector);
  private readonly caja = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly ficha = input.required<FichaGrafica>();
  /** Los de la barra, que se suman a los suyos. */
  readonly filtros = input.required<Filtros>();
  readonly fechas = input.required<Fechas>();
  /** Los elegidos en un calendario, que mandan sobre las fechas. */
  readonly dias = input.required<readonly string[]>();
  /** Sube cuando hay que volver a leerla. */
  readonly version = input(0);
  /** Los propios, para decir cómo se llama el que mide. */
  readonly campos = input<readonly Campo[]>([]);
  /** Lo que mide y sus filtros. */
  readonly nota = input('');

  /** La ficha, que solo cambia si hay que volver a leer: al estirarla o pintarla, no. */
  private readonly loQueCuenta = computed(() => this.ficha(), { equal: cuentanLoMismo });
  /** Con una desvinculada, tocar la barra no cambia nada. */
  private readonly losSuyos = computed(() =>
    this.loQueCuenta().desvinculada ? SIN_FILTROS : this.filtros(),
  );

  protected readonly textos = TEXTOS.panel.graficas;
  protected readonly fallo = signal<string | null>(null);
  /** Si se ha pedido ver en tabla una que se dibuja. No se guarda. */
  protected readonly enTabla = signal(false);
  private readonly leido = signal<Leido | null>(null);
  private vez = 0;
  /** El que se ha pulsado. Al medir otra cosa, los elementos ya no son los mismos. */
  private readonly elegido = linkedSignal<FichaGrafica, { clave: string | null } | null>({
    source: this.loQueCuenta,
    computation: () => null,
  });
  /** Lo que hay detrás del que se ha pulsado, cuando llega. */
  protected readonly elemento = signal<Elemento | null>(null);

  protected readonly visto = computed(() => {
    const leido = this.leido();
    if (!leido) return null;
    const { serie, dias } = leido;
    // El nombre, los colores y las formas son los de ahora: no hace falta volver a leer.
    const ficha = cuentanLoMismo(leido.ficha, this.ficha()) ? this.ficha() : leido.ficha;
    const { tipo, medidas } = ficha;
    const elegido = this.elegido();
    const nombres = medidas.map((una) => nombrarMedida(una, this.campos()));
    return {
      ficha,
      serie,
      nombres,
      seDibuja: tipo !== 'cifra' && tipo !== 'tabla',
      hay:
        tipo === 'cifra'
          ? serie.totales[0] !== null
          : serie.puntos.some(({ valores }) => valores.some(Boolean)),
      // Con varias hacen también de leyenda: dicen de qué color es cada una.
      totales: medidas.map((una, lugar) => ({
        nombre: medidas.length > 1 ? nombres[lugar] : null,
        color: tipo === 'ejes' && medidas.length > 1 ? colorDe(una.color, lugar) : null,
        forma: una.forma,
        cifra: conUnidad(serie.totales[lugar], una.medida),
        queEs: queEsElTotal(una),
      })),
      fechas: dias.length ? nombrarDias(dias) : decirFechas(serie, hoy()),
      repiteSesiones: ficha.agrupacion === 'etiqueta' && tipo !== 'cifra',
      elegido: (elegido && serie.puntos.find(({ clave }) => clave === elegido.clave)) ?? null,
    };
  });
  /** La cifra de rodillos y lo que lleva detrás. El tiempo se escribe entero. */
  protected readonly cifra = computed(() => {
    const visto = this.visto();
    const total = visto?.serie.totales[0] ?? null;
    if (!visto || total === null) return null;
    const { medida } = visto.ficha.medidas[0];
    if (esDeTiempo(medida)) return null;
    const [, ...unidad] = visto.totales[0].cifra.split(' ');
    return { valor: redondear(total, medida), unidad: unidad.join(' ') };
  });
  /** Lo de hoy no se puede leer, así que tampoco nada que lo incluya. */
  protected readonly tapada = computed(() => {
    const leido = this.leido();
    if (!leido || !this.sesion().ofuscada) return false;
    const { dias, serie } = leido;
    return dias.length ? dias.includes(hoy()) : serie.desde <= hoy() && hoy() <= serie.hasta;
  });
  /** Lo que lee el lector de pantalla en lugar del dibujo. */
  protected readonly resumen = computed(() => {
    const visto = this.visto();
    if (!visto) return '';
    const cifras = visto.totales.map(({ nombre, cifra, queEs }) =>
      nombre ? `${nombre}: ${cifra}.` : `${cifra} ${queEs}.`,
    );
    const dicho = this.tapada() ? this.textos.tapada : cifras.join(' ');
    return `${this.nota()}. ${visto.fechas}. ${dicho}`;
  });

  constructor() {
    effect(() => {
      const pedido = [this.loQueCuenta(), this.losSuyos(), this.fechas(), this.dias()] as const;
      this.version();
      void untracked(() => this.leer(...pedido));
    });
    effect((alRepetir) => {
      const elegido = this.elegido();
      const pedido = [this.loQueCuenta(), this.losSuyos(), this.fechas(), this.dias()] as const;
      this.version();
      if (!elegido) {
        this.elemento.set(null);
        return;
      }
      let vigente = true;
      alRepetir(() => (vigente = false));
      this.panel.elemento(...pedido, elegido.clave).then(
        (elemento) => vigente && this.elemento.set(elemento),
        (error: unknown) => vigente && this.fallo.set(String(error)),
      );
    });
    // Una respuesta que llegue después ya no interesa.
    inject(DestroyRef).onDestroy(() => this.vez++);
  }

  /** Se ha pulsado en el dibujo, que no es un botón y no suena solo. */
  protected elegirEnElDibujo(punto: Punto): void {
    this.sonido.tocar('abrir');
    // Solo se llega con el ratón, así que no hay foco que llevar a la tabla.
    if (sonVarias(this.ficha(), punto)) this.enTabla.set(true);
    else this.elegido.set({ clave: punto.clave });
  }

  protected elegir({ clave }: Punto): void {
    this.elegido.set({ clave });
    this.enfocarTabla();
  }

  protected verTablaEntera(): void {
    this.elegido.set(null);
    this.enTabla.set(true);
    this.enfocarTabla();
  }

  /** De la tabla, entera o no, a la gráfica, y al revés. */
  protected alternar(): void {
    this.enTabla.set(!this.enTabla() && !this.elegido());
    this.elegido.set(null);
  }

  /** Lo que se ha pulsado desaparece. Sin esto, con el teclado habría que empezar de nuevo. */
  private enfocarTabla(): void {
    const enfocar = () =>
      this.caja.nativeElement.querySelector<HTMLElement>('.hoja')?.focus({ preventScroll: true });
    afterNextRender(enfocar, { injector: this.inyector });
  }

  private async leer(
    ficha: FichaGrafica,
    filtros: Filtros,
    fechas: Fechas,
    dias: readonly string[],
  ): Promise<void> {
    const vez = ++this.vez;
    try {
      const serie = await this.panel.serie(ficha, filtros, fechas, dias);
      if (vez !== this.vez) return;
      this.leido.set({ ficha, dias, serie });
      this.fallo.set(null);
      // Con otras fechas, el que se había pulsado puede no estar.
      this.elegido.update((elegido) =>
        serie.puntos.some(({ clave }) => clave === elegido?.clave) ? elegido : null,
      );
    } catch (error) {
      if (vez === this.vez) this.fallo.set(String(error));
    }
  }
}

/** El color de una medida. Sin uno propio, el que le toca por su orden. */
function colorDe(color: string | null, lugar: number): string {
  return color ?? `var(--chart-${lugar + 1})`;
}

/** Si dos fichas dan los mismos datos. */
function cuentanLoMismo(una: FichaGrafica, otra: FichaGrafica): boolean {
  const loQueCuenta = ({ tipo, medidas, agrupacion, filtros, desvinculada }: FichaGrafica) =>
    JSON.stringify([
      tipo,
      medidas.map(({ medida, campo, calculo }) => [medida, campo, calculo]),
      agrupacion,
      filtros,
      desvinculada,
    ]);
  return loQueCuenta(una) === loQueCuenta(otra);
}
