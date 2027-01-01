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
import { diasEntre, hoy, masDias } from '../../formato';
import { TEXTOS } from '../../textos';
import { Aplicacion, Campo, DatosService, Plantilla, Proyecto } from '../datos.service';
import { CampoFecha } from '../comun/campo-fecha';
import { Info } from '../comun/info';
import { leerFormulario } from '../formularios';
import { SelectorEtiquetas } from '../selector-etiquetas/selector-etiquetas';
import { EstadoObjetivo } from './estado-objetivo';
import { Unidad } from '../../objetivos/frases';
import { leerObjetivo } from './leer-objetivo';
import { PlanObjetivo } from './plan-objetivo';
import { FichaObjetivo, Medida, Plazo, Situacion } from '../../objetivos/tipos';

/** La parte del formulario que se quiere cambiar al abrirlo desde un consejo. */
export type Enfocado = 'meta' | 'plazos' | 'semana';

/** Lo que se espera sin que cambie nada antes de calcular el plan. */
const ANTES_DE_PROBAR = 150;

/** Los plazos que se pueden combinar, menos la fecha, que se rellena de otra forma. */
const PLAZOS = ['horas', 'sesiones', 'dias_escritura'] as const;

/** Lo que mide cada plazo: no puede ser lo mismo que mide la meta. */
const IGUAL_QUE: Record<(typeof PLAZOS)[number], Medida> = {
  horas: 'tiempo',
  sesiones: 'sesiones',
  dias_escritura: 'dias',
};

/**
 * El formulario de un objetivo. Con cada cambio se vuelve a leer entero: así solo salen los
 * campos que hacen falta y se ve cómo quedaría el plan antes de guardar.
 */
@Component({
  selector: 'app-formulario-objetivo',
  imports: [
    CampoFecha,
    EstadoObjetivo,
    HlmButtonImports,
    HlmInputImports,
    Info,
    PlanObjetivo,
    SelectorEtiquetas,
  ],
  templateUrl: './formulario-objetivo.html',
  styleUrl: './formulario-objetivo.css',
})
export class FormularioObjetivo implements OnInit {
  private readonly datos = inject(DatosService);
  private readonly inyector = inject(Injector);
  private readonly destruccion = inject(DestroyRef);
  private readonly formulario = viewChild.required<ElementRef<HTMLFormElement>>('formulario');

  /** El que se está editando. Vacío si es nuevo. */
  readonly numero = input<number | null>(null);
  /** Lo que sale relleno al abrirse. */
  readonly ficha = input.required<FichaObjetivo>();
  readonly proyectos = input.required<readonly Proyecto[]>();
  readonly campos = input.required<readonly Campo[]>();
  readonly plantillas = input.required<readonly Plantilla[]>();
  readonly aplicaciones = input.required<readonly Aplicacion[]>();
  readonly enfocar = input<Enfocado | null>(null);
  readonly ocupado = input(false);
  readonly guardar = output<FichaObjetivo>();
  readonly cancelar = output();

  protected readonly textos = TEXTOS.objetivos.formulario;
  protected readonly comun = TEXTOS.comun;
  protected readonly medidas = Object.entries(this.textos.medidas);
  protected readonly periodos = Object.entries(TEXTOS.objetivos.periodos);
  protected readonly formatos = Object.entries(this.textos.formatos);
  protected readonly nombresDePlazo = {
    horas: { casilla: this.textos.conHoras, campo: this.textos.horas },
    sesiones: { casilla: this.textos.conSesiones, campo: this.textos.sesiones },
    dias_escritura: { casilla: this.textos.conDias, campo: this.textos.diasQueEscribas },
  };

  /**
   * Con lo que se abrió. Se guarda aparte porque la ficha llega otra vez cada vez que se
   * guarda lo que se está escribiendo, y no debe pisar lo que se esté rellenando.
   */
  protected inicial!: FichaObjetivo;
  /** Si ya cuenta solo una parte: entonces los filtros se abren a la vista. */
  protected conFiltros = false;
  /** Lo rellenado ahora mismo. */
  protected readonly actual = signal<FichaObjetivo | null>(null);
  /** Los plazos marcados, aunque todavía no tengan ninguna cifra. */
  protected readonly marcados = signal<readonly string[]>([]);
  protected readonly situacion = signal<Situacion | null>(null);
  /** Por qué no se puede calcular el plan con lo que hay. */
  protected readonly motivo = signal<string | null>(null);
  private espera: ReturnType<typeof setTimeout> | undefined;

  protected readonly activos = computed(() =>
    this.proyectos().filter(({ id, archivado }) => !archivado || id === this.inicial.proyecto),
  );
  protected readonly suyos = computed(() =>
    this.campos().filter(({ proyecto_id }) => proyecto_id === this.actual()?.proyecto),
  );
  /** Las plantillas del proyecto o, sin ninguno, las generales. */
  protected readonly plantillasSuyas = computed(() =>
    this.plantillas().filter(
      ({ proyecto_id }) => proyecto_id === (this.actual()?.proyecto ?? null),
    ),
  );
  protected readonly deEscritura = computed(() =>
    this.aplicaciones().filter(({ papel }) => papel === 'escritura'),
  );
  /** Los plazos que no miden lo mismo que la meta. */
  protected readonly plazosPosibles = computed(() =>
    PLAZOS.filter((tipo) => IGUAL_QUE[tipo] !== this.actual()?.medida),
  );
  protected readonly unidad = computed<Unidad>(() => {
    const medida = this.actual()?.medida ?? 'avance';
    const elegido = this.actual()?.campo;
    return { medida, campo: this.suyos().find(({ id }) => id === elegido)?.nombre };
  });
  /** El ritmo por hora solo se pide mientras no se pueda calcular. */
  protected readonly pideRitmo = computed(() => {
    const { medida } = this.unidad();
    const tiene = medida !== 'tiempo' && medida !== 'sesiones' && medida !== 'dias';
    return tiene && !!this.situacion()?.habitual.a_mano;
  });

  constructor() {
    this.destruccion.onDestroy(() => clearTimeout(this.espera));
  }

  ngOnInit(): void {
    this.inicial = this.ficha();
    this.actual.set(this.inicial);
    const { plantilla, aplicacion } = this.inicial;
    this.conFiltros = plantilla !== null || aplicacion !== null;
    this.marcados.set(this.inicial.plazos.map(({ tipo }) => casillaDe(tipo)));
    void this.probar();
    afterNextRender(() => this.senalar(), { injector: this.inyector });
  }

  /** Lleva a la vista y al foco lo que se ha venido a cambiar. */
  private senalar(): void {
    const donde = this.enfocar();
    const caja = donde && this.formulario().nativeElement.querySelector(`[data-parte=${donde}]`);
    if (!caja) return;
    caja.scrollIntoView({ block: 'center' });
    caja.querySelector('input')?.focus();
  }

  // --- Lo que vale cada campo al abrirse ---

  protected valorDe(tipo: Plazo['tipo']): number | string {
    return this.inicial.plazos.find((plazo) => plazo.tipo === tipo)?.valor ?? '';
  }

  protected ritmoInicial(): Plazo | undefined {
    return this.inicial.plazos.find(({ tipo }) => tipo.startsWith('ritmo'));
  }

  protected marcado(casilla: string): boolean {
    return this.marcados().includes(casilla);
  }

  /** La meta con la que se abrió. Al pasar de palabras a tiempo, o al revés, ya no vale. */
  protected metaInicial(esTiempo: boolean): number | '' {
    return esTiempo === (this.inicial.medida === 'tiempo') ? this.inicial.meta : '';
  }

  /** La meta de tiempo, repartida en horas y minutos. De primeras se propone una hora. */
  protected tiempoInicial(): { horas: number; minutos: number } {
    const minutos = this.metaInicial(true) || 60;
    return { horas: Math.floor(minutos / 60), minutos: minutos % 60 };
  }

  // --- Al cambiar algo ---

  /** Un ritmo fijo va solo: al marcarlo se quitan los demás plazos, y al revés. */
  protected marcarPlazo(casilla: string, puesta: boolean): void {
    const otros = this.marcados().filter((otro) => otro !== casilla);
    const compatibles = casilla === 'ritmo' ? [] : otros.filter((otro) => otro !== 'ritmo');
    this.marcados.set(puesta ? [...compatibles, casilla] : otros);
  }

  /** Pone la fecha que hay dentro de unos días. */
  protected ponerDias(fecha: CampoFecha, dias: string): void {
    if (Number(dias) > 0) fecha.poner(masDias(hoy(), Number(dias)));
  }

  /** Los días que faltan hasta la fecha elegida. */
  protected diasHasta(): number | string {
    const fecha = this.actual()?.plazos.find(({ tipo }) => tipo === 'fecha');
    const dias = fecha ? diasEntre(hoy(), String(fecha.valor)) : 0;
    return dias > 0 ? dias : '';
  }

  /** Lee el formulario cuando ya se han pintado los campos que dependen de lo cambiado. */
  protected leer(): void {
    const leerlo = () => {
      const campos = new FormData(this.formulario().nativeElement);
      this.actual.set(leerObjetivo(campos, this.inicial));
      clearTimeout(this.espera);
      this.espera = setTimeout(() => void this.probar(), ANTES_DE_PROBAR);
    };
    leerlo();
    afterNextRender(leerlo, { injector: this.inyector });
  }

  /** Pide el plan que saldría. Si no se puede calcular, el núcleo dice qué falta. */
  private async probar(): Promise<void> {
    const ficha = this.actual();
    if (!ficha) return;
    try {
      const situacion = await this.datos.probarObjetivo(this.numero(), ficha);
      if (ficha !== this.actual()) return;
      this.situacion.set(situacion);
      this.motivo.set(null);
    } catch (error) {
      if (ficha === this.actual()) this.motivo.set(String(error));
    }
  }

  protected enviar(suceso: SubmitEvent): void {
    this.guardar.emit(leerObjetivo(leerFormulario(suceso), this.inicial));
  }
}

/** Con qué casilla se marca un plazo: los dos ritmos comparten la misma. */
function casillaDe(tipo: Plazo['tipo']): string {
  return tipo.startsWith('ritmo') ? 'ritmo' : tipo;
}
