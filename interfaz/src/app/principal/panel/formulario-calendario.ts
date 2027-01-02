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
import { rellenar } from '../../formato';
import { TEXTOS } from '../../textos';
import { Info } from '../comun/info';
import { Campo, Plantilla, Proyecto } from '../datos.service';
import { COLOR_INICIAL, leerFormulario } from '../formularios';
import { ElegirDatos } from './elegir-datos';
import { FiltrosPanel } from './filtros-panel';
import { DE_FABRICA, MEDIDAS, leerCalendario } from './leer-calendario';
import { FichaCalendario, Filtros, MedidaDeDia } from './tipos';

/** Lo que se espera sin que cambie nada antes de repintar el calendario. */
const ANTES_DE_REPINTAR = 150;

/** Lo que mide un calendario. Con cada cambio avisa, y el calendario de encima se repinta. */
@Component({
  selector: 'app-formulario-calendario',
  imports: [ElegirDatos, FiltrosPanel, HlmButtonImports, HlmInputImports, Info],
  templateUrl: './formulario-calendario.html',
  styleUrl: './formulario-calendario.css',
})
export class FormularioCalendario implements OnInit {
  private readonly inyector = inject(Injector);
  private readonly formulario = viewChild.required<ElementRef<HTMLFormElement>>('formulario');

  readonly ficha = input.required<FichaCalendario>();
  readonly proyectos = input.required<readonly Proyecto[]>();
  readonly plantillas = input.required<readonly Plantilla[]>();
  readonly campos = input.required<readonly Campo[]>();
  readonly objetivos = input.required<ReadonlyMap<number, string>>();
  readonly ocupado = input(false);
  /** Lo rellenado hasta ahora, sin guardar. */
  readonly cambio = output<FichaCalendario>();
  readonly guardar = output<FichaCalendario>();
  readonly cancelar = output();

  protected readonly textos = TEXTOS.panel.formulario;
  protected readonly comun = TEXTOS.comun;
  protected readonly medidas = MEDIDAS;
  protected readonly niveles = [1, 2, 3, 4];
  protected readonly combinaciones = Object.entries(this.textos.combinaciones);

  /** Con lo que se abrió: lo que llega después es lo que se está rellenando. */
  protected inicial!: FichaCalendario;
  protected readonly actual = signal<FichaCalendario | null>(null);
  protected readonly filtros = signal<Filtros | null>(null);
  protected readonly opciones = computed(() => [...this.objetivos()]);
  private espera: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.espera));
  }

  ngOnInit(): void {
    this.inicial = this.ficha();
    this.actual.set(this.inicial);
    this.filtros.set(this.inicial.filtros);
    const nombre = () => {
      const formulario = this.formulario().nativeElement;
      formulario.scrollIntoView({ block: 'nearest' });
      formulario.querySelector<HTMLElement>('[name=nombre]')?.focus({ preventScroll: true });
    };
    afterNextRender(nombre, { injector: this.inyector });
  }

  protected mide(medida: MedidaDeDia): boolean {
    return !!this.actual()?.medidas.some((una) => una.medida === medida);
  }

  protected umbral(medida: MedidaDeDia, nivel: number): number {
    const suya = this.inicial.medidas.find((una) => una.medida === medida);
    return (suya?.umbrales ?? DE_FABRICA[medida])[nivel - 1];
  }

  protected objetivoInicial(): number | null {
    return this.inicial.medidas.find(({ medida }) => medida === 'objetivo')?.objetivo ?? null;
  }

  protected nombreDe(medida: MedidaDeDia, nivel: number): string {
    const suyo = rellenar(this.textos.nivel, { nivel });
    return `${this.textos.nombres[medida]}, ${suyo}`;
  }

  protected rotulo(nivel: number): string {
    return rellenar(this.textos.nivel, { nivel });
  }

  protected cambiarFiltros(filtros: Filtros): void {
    this.filtros.set(filtros);
    this.leer();
  }

  /** Lee el formulario ya y otra vez cuando estén pintados los campos que dependen de lo marcado. */
  protected leer(): void {
    const leerlo = () => {
      this.actual.set(this.rellenado(new FormData(this.formulario().nativeElement)));
      clearTimeout(this.espera);
      this.espera = setTimeout(() => {
        const actual = this.actual();
        if (actual) this.cambio.emit(actual);
      }, ANTES_DE_REPINTAR);
    };
    leerlo();
    afterNextRender(leerlo, { injector: this.inyector });
  }

  protected enviar(suceso: SubmitEvent): void {
    clearTimeout(this.espera);
    this.guardar.emit(this.rellenado(leerFormulario(suceso)));
  }

  /** La vista se cambia en el propio calendario: manda la última que haya llegado. */
  private rellenado(campos: FormData): FichaCalendario {
    const base = { ...this.inicial, vista: this.ficha().vista };
    const filtros = this.filtros() ?? base.filtros;
    return leerCalendario(campos, base, filtros, this.campos(), COLOR_INICIAL);
  }
}
