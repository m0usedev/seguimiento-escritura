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
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideX } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { rellenar } from '../../../formato';
import { TEXTOS } from '../../../textos';
import { Info } from '../../comun/info';
import { Conocido } from '../casar';
import { FiltrosPanel } from '../filtros-panel';
import {
  agrupacionesPara,
  ajustar,
  anadirMedida,
  calculosLibres,
  calculosPara,
  cuantasMedidas,
  formasPara,
  sirvePara,
} from './combinaciones';
import { nombrarMedida } from './frases-de-graficas';
import { Calculo, FichaGrafica, MedidaDeGrafica, MedidaGrafica, TipoGrafica } from './tipos';

/** Lo que se espera sin que cambie nada antes de repintar la gráfica. */
const ANTES_DE_REPINTAR = 150;

/**
 * Lo que enseña una gráfica. Con cada cambio avisa, y la gráfica de encima se repinta. Lo que se
 * puede elegir depende de lo demás, así que lo rellenado se lleva aquí y no se lee de la página.
 */
@Component({
  selector: 'app-formulario-grafica',
  imports: [FiltrosPanel, HlmButtonImports, HlmInputImports, Info, NgIcon],
  viewProviders: [provideIcons({ lucidePlus, lucideX })],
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
    .medida {
      padding: 12px 0;
      border-top: 1px solid var(--border);
    }
    .de-color {
      display: flex;
      align-items: center;
      gap: 4px;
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
      (medida) =>
        sirvePara(this.actual()?.tipo ?? 'ejes', medida) &&
        (medida !== 'campo' || this.campos().length > 0),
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

  protected readonly agrupaciones = ({ tipo, medidas }: FichaGrafica) =>
    agrupacionesPara(tipo, medidas);

  /** Vacío si solo hay una manera de dibujarla. */
  protected formas({ tipo, agrupacion }: FichaGrafica) {
    const formas = formasPara(agrupacion);
    return tipo === 'ejes' && formas.length > 1 ? formas : [];
  }

  /** Vacío si no hay nada que elegir. */
  protected calculos({ tipo, agrupacion }: FichaGrafica, { medida }: MedidaDeGrafica): Calculo[] {
    const calculos = calculosPara(tipo, medida, agrupacion);
    return calculos.length > 1 ? calculos : [];
  }

  /** Si otra de las medidas ya es esa misma con ese cálculo. */
  protected cogido(ficha: FichaGrafica, lugar: number, calculo: Calculo): boolean {
    return !this.libres(ficha, lugar, ficha.medidas[lugar]).includes(calculo);
  }

  /** Si no le queda ningún cálculo que no lleve ya otra. */
  protected agotada(ficha: FichaGrafica, lugar: number, medida: MedidaGrafica): boolean {
    if (medida === 'campo') return this.campoLibre(ficha, lugar) === null;
    return !this.libres(ficha, lugar, { medida, campo: null }).length;
  }

  protected campoAgotado(ficha: FichaGrafica, lugar: number, campo: number): boolean {
    return !this.libres(ficha, lugar, { medida: 'campo', campo }).length;
  }

  private libres(
    ficha: FichaGrafica,
    lugar: number,
    cual: Pick<MedidaDeGrafica, 'medida' | 'campo'>,
  ): Calculo[] {
    return calculosLibres(ficha, cual, sinLa(ficha.medidas, lugar));
  }

  /** El primero que se puede medir en ese sitio. */
  private campoLibre(ficha: FichaGrafica, lugar: number): number | null {
    return this.campos().find(({ id }) => !this.campoAgotado(ficha, lugar, id))?.id ?? null;
  }

  protected cabeOtra({ tipo, medidas }: FichaGrafica): boolean {
    return medidas.length < cuantasMedidas(tipo)[1];
  }

  protected sePuedeQuitar({ tipo, medidas }: FichaGrafica): boolean {
    return medidas.length > cuantasMedidas(tipo)[0];
  }

  /** «Medida 2», o a dónde va en una de dispersión. */
  protected rotulo({ tipo }: FichaGrafica, lugar: number): string {
    if (tipo === 'dispersion') return lugar ? this.textos.aLoAlto : this.textos.aLoAncho;
    return rellenar(this.textos.medidaNumero, { numero: lugar + 1 });
  }

  protected quitarla(una: MedidaDeGrafica): string {
    const cual = `«${nombrarMedida(una, this.conocido().campos)}»`;
    return rellenar(this.textos.quitar, { cual });
  }

  /** Si su color se ve: en una de dispersión, todos los puntos llevan el de la primera. */
  protected llevaColor({ tipo }: FichaGrafica, lugar: number): boolean {
    return tipo === 'ejes' || tipo === 'mapa_calor' || (tipo === 'dispersion' && lugar === 0);
  }

  /** El color con el que se está viendo, que el campo necesita escrito con cifras. */
  protected colorDe({ color }: MedidaDeGrafica, lugar: number): string {
    const suyo = `--chart-${lugar + 1}`;
    return color ?? getComputedStyle(document.documentElement).getPropertyValue(suyo).trim();
  }

  /** Cambia algo de la ficha y, con ello, lo que ya no valga. */
  protected poner(cambios: Partial<FichaGrafica>): void {
    const actual = this.actual();
    if (actual) this.cambiar(ajustar({ ...actual, ...cambios }));
  }

  /** Cambia algo de una de las medidas. */
  protected ponerEn(lugar: number, cambios: Partial<MedidaDeGrafica>): void {
    const actual = this.actual();
    if (!actual) return;
    const nueva = { ...actual.medidas[lugar], ...cambios };
    // La que se cambia se adapta a las demás, y no al revés.
    const libres = this.libres(actual, lugar, nueva);
    if (!libres.includes(nueva.calculo)) nueva.calculo = libres[0] ?? 'suma';
    this.poner({ medidas: actual.medidas.map((una, suyo) => (suyo === lugar ? nueva : una)) });
  }

  protected elegirMedida(lugar: number, suceso: Event): void {
    const actual = this.actual();
    if (!actual) return;
    const medida = this.valor(suceso) as MedidaGrafica;
    const campo = medida === 'campo' ? this.campoLibre(actual, lugar) : null;
    this.ponerEn(lugar, { medida, campo });
  }

  protected anadir(): void {
    const actual = this.actual();
    if (!actual) return;
    this.cambiar(anadirMedida(actual));
    this.enfocar(`[name=medida_${actual.medidas.length}]`);
  }

  protected quitar(lugar: number): void {
    const actual = this.actual();
    if (!actual) return;
    this.poner({ medidas: sinLa(actual.medidas, lugar) });
    // El botón que se ha pulsado ya no está.
    this.enfocar('.anadir');
  }

  private enfocar(selector: string): void {
    const suyo = () =>
      this.formulario().nativeElement.querySelector<HTMLElement>(selector)?.focus();
    afterNextRender(suyo, { injector: this.inyector });
  }

  private cambiar(ficha: FichaGrafica): void {
    this.actual.set(ficha);
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.cambio.emit(ficha), ANTES_DE_REPINTAR);
  }

  /** Lo elegido en un desplegable. Solo ofrece valores que valen. */
  protected elegir(cual: 'tipo' | 'agrupacion', suceso: Event): void {
    this.poner({ [cual]: this.valor(suceso) });
  }

  protected elegirEn(lugar: number, cual: 'calculo' | 'forma', suceso: Event): void {
    this.ponerEn(lugar, { [cual]: this.valor(suceso) });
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

function sinLa(medidas: readonly MedidaDeGrafica[], lugar: number): MedidaDeGrafica[] {
  return medidas.filter((_, suyo) => suyo !== lugar);
}
