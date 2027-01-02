import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { hoy } from '../../../formato';
import { Cifra } from '../../../movimiento/cifra';
import { NucleoService } from '../../../nucleo.service';
import { TEXTOS } from '../../../textos';
import { nombrarDias } from '../frases-del-panel';
import { PanelService } from '../panel.service';
import { Filtros, SIN_FILTROS } from '../tipos';
import { conUnidad, decirFechas, esDeTiempo, queEsElTotal, redondear } from './frases-de-graficas';
import { Lienzo } from './lienzo';
import { TablaGrafica } from './tabla-grafica';
import { Fechas, FichaGrafica, Serie } from './tipos';

/** Lo que se está viendo: los datos con la ficha y los días con los que se pidieron. */
interface Leido {
  ficha: FichaGrafica;
  dias: readonly string[];
  serie: Serie;
}

/** Una gráfica del panel: pide sus datos y los enseña dibujados, en tabla o como una cifra. */
@Component({
  selector: 'app-grafica-panel',
  imports: [Cifra, HlmButtonImports, Lienzo, TablaGrafica],
  templateUrl: './grafica-panel.html',
  styleUrl: './grafica-panel.css',
})
export class GraficaPanel {
  private readonly panel = inject(PanelService);
  private readonly sesion = inject(NucleoService).sesion;

  readonly ficha = input.required<FichaGrafica>();
  /** Los de la barra, que se suman a los suyos. */
  readonly filtros = input.required<Filtros>();
  readonly fechas = input.required<Fechas>();
  /** Los elegidos en un calendario, que mandan sobre las fechas. */
  readonly dias = input.required<readonly string[]>();
  /** Sube cuando hay que volver a leerla. */
  readonly version = input(0);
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

  protected readonly visto = computed(() => {
    const leido = this.leido();
    if (!leido) return null;
    const { serie, dias } = leido;
    // El nombre y el color son los de ahora: no hace falta volver a leer para cambiarlos.
    const ficha = { ...leido.ficha, nombre: this.ficha().nombre, color: this.ficha().color };
    const { tipo, medida } = ficha;
    return {
      ficha,
      serie,
      seDibuja: tipo !== 'cifra' && tipo !== 'tabla',
      hay: tipo === 'cifra' ? serie.total !== null : serie.puntos.some(({ valor }) => valor),
      total: conUnidad(serie.total, medida),
      queEs: queEsElTotal(ficha),
      fechas: dias.length ? nombrarDias(dias) : decirFechas(serie, hoy()),
      repiteSesiones: ficha.agrupacion === 'etiqueta' && tipo !== 'cifra',
    };
  });
  /** La cifra de rodillos y lo que lleva detrás. El tiempo se escribe entero. */
  protected readonly cifra = computed(() => {
    const visto = this.visto();
    const total = visto?.serie.total ?? null;
    if (!visto || total === null || esDeTiempo(visto.ficha.medida)) return null;
    const [, ...unidad] = visto.total.split(' ');
    return { valor: redondear(total, visto.ficha.medida), unidad: unidad.join(' ') };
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
    const cifra = this.tapada() ? this.textos.tapada : `${visto.total} ${visto.queEs}.`;
    return `${this.nota()}. ${visto.fechas}. ${cifra}`;
  });

  constructor() {
    effect(() => {
      const pedido = [this.loQueCuenta(), this.losSuyos(), this.fechas(), this.dias()] as const;
      this.version();
      void untracked(() => this.leer(...pedido));
    });
    // Una respuesta que llegue después ya no interesa.
    inject(DestroyRef).onDestroy(() => this.vez++);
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
    } catch (error) {
      if (vez === this.vez) this.fallo.set(String(error));
    }
  }
}

/** Si dos fichas dan los mismos datos. */
function cuentanLoMismo(una: FichaGrafica, otra: FichaGrafica): boolean {
  const loQueCuenta = (ficha: FichaGrafica) =>
    JSON.stringify({ ...ficha, nombre: '', color: null, ancho: 0, alto: 0 });
  return loQueCuenta(una) === loQueCuenta(otra);
}
