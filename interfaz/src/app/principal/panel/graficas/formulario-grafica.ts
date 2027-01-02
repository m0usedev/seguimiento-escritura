import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { TEXTOS } from '../../../textos';
import { Info } from '../../comun/info';
import { COLOR_INICIAL } from '../../formularios';
import { Conocido } from '../casar';
import { FiltrosPanel } from '../filtros-panel';
import { agrupacionesPara, ajustar, calculosPara, esProporcion } from './combinaciones';
import { FichaGrafica, MedidaGrafica, TipoGrafica } from './tipos';

/** Lo que se espera sin que cambie nada antes de repintar la gráfica. */
const ANTES_DE_REPINTAR = 150;

/**
 * Lo que enseña una gráfica. Con cada cambio avisa, y la gráfica de encima se repinta. Lo que se
 * puede elegir depende de lo demás, así que lo rellenado se lleva aquí y no se lee de la página.
 */
@Component({
  selector: 'app-formulario-grafica',
  imports: [FiltrosPanel, HlmButtonImports, HlmInputImports, Info],
  templateUrl: './formulario-grafica.html',
  styles: `
    :host {
      display: block;
      margin-top: 16px;
    }
    fieldset {
      flex-basis: 100%;
      min-width: 0;
    }
  `,
})
export class FormularioGrafica implements OnInit {
  private readonly inyector = inject(Injector);
  private readonly formulario = viewChild.required<ElementRef<HTMLFormElement>>('formulario');

  /** Con lo que se abre. Lo que llega después es lo que se está rellenando. */
  readonly ficha = input.required<FichaGrafica>();
  readonly conocido = input.required<Conocido>();
  readonly ocupado = input(false);
  /** Lo rellenado hasta ahora, sin guardar. */
  readonly cambio = output<FichaGrafica>();
  readonly guardar = output<FichaGrafica>();
  readonly cancelar = output();

  private readonly graficas = TEXTOS.panel.graficas;
  protected readonly textos = this.graficas.formulario;
  protected readonly comun = TEXTOS.comun;
  protected readonly deCalendario = TEXTOS.panel.formulario;
  protected readonly nombres = this.graficas;
  protected readonly tipos = Object.keys(this.graficas.tipos) as TipoGrafica[];

  protected readonly actual = signal<FichaGrafica | null>(null);
  /** Los campos propios, con el proyecto del que son. */
  protected readonly campos = computed(() => {
    const { campos, proyectos } = this.conocido();
    return campos.map(({ id, nombre, proyecto_id }) => {
      const proyecto = proyectos.find((uno) => uno.id === proyecto_id);
      return { id, nombre: proyecto ? `${nombre} · ${proyecto.nombre}` : nombre };
    });
  });
  protected readonly medidas = computed(() =>
    (Object.keys(this.graficas.medidas) as MedidaGrafica[]).filter(
      (medida) => medida !== 'campo' || this.campos().length > 0,
    ),
  );
  private espera: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.espera));
  }

  ngOnInit(): void {
    this.actual.set(this.ficha());
    const nombre = () => {
      const formulario = this.formulario().nativeElement;
      formulario.scrollIntoView({ block: 'nearest' });
      formulario.querySelector<HTMLElement>('[name=nombre]')?.focus({ preventScroll: true });
    };
    afterNextRender(nombre, { injector: this.inyector });
  }

  protected agrupaciones({ tipo, medida }: FichaGrafica) {
    return agrupacionesPara(tipo, medida);
  }

  /** Vacío si no hay nada que elegir. */
  protected calculos({ tipo, medida, agrupacion }: FichaGrafica) {
    return esProporcion(medida) ? [] : calculosPara(tipo, medida, agrupacion);
  }

  /** Cambia algo de la ficha y, con ello, lo que ya no valga. */
  protected poner(cambios: Partial<FichaGrafica>): void {
    const actual = this.actual();
    if (!actual) return;
    this.actual.set(ajustar({ ...actual, ...cambios }, this.campos()[0]?.id ?? null));
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.cambio.emit(this.actual() ?? actual), ANTES_DE_REPINTAR);
  }

  /** Lo elegido en un desplegable. Solo ofrece valores que valen. */
  protected elegir(cual: 'tipo' | 'medida' | 'agrupacion' | 'calculo', suceso: Event): void {
    this.poner({ [cual]: this.valor(suceso) });
  }

  protected elegirCampo(suceso: Event): void {
    this.poner({ campo: Number(this.valor(suceso)) });
  }

  protected conColor(suceso: Event): void {
    this.poner({ color: this.marcada(suceso) ? COLOR_INICIAL : null });
  }

  protected valor(suceso: Event): string {
    return (suceso.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected marcada(suceso: Event): boolean {
    return (suceso.target as HTMLInputElement).checked;
  }

  protected enviar(suceso: SubmitEvent): void {
    suceso.preventDefault();
    clearTimeout(this.espera);
    const actual = this.actual();
    if (actual) this.guardar.emit(actual);
  }
}
