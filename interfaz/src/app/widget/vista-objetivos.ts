import {
  Component,
  DestroyRef,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { hoy, rellenar } from '../formato';
import { NucleoService } from '../nucleo.service';
import { BarraObjetivo } from '../objetivos/barra-objetivo';
import { escribirDato } from '../objetivos/datos-widget';
import { ElegirObjetivos } from '../objetivos/elegir-objetivos';
import { COLOR_DE_ESTADO, colorDe } from '../objetivos/estados';
import { unidadDe } from '../objetivos/frases';
import { ESPERA_DEL_CALENDARIO } from '../objetivos/lineas';
import { ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { Objetivo } from '../objetivos/tipos';
import { Peticion } from '../peticion';
import { TEXTOS } from '../textos';
import { CalendarioPequeno } from './calendario-pequeno';
import { Marco } from './marco';

/**
 * Los objetivos en el widget: sus barras y el calendario o, al editar, la lista para elegirlos y ordenarlos.
 * Solo los sigue mientras está a la vista.
 */
@Component({
  selector: 'app-vista-objetivos',
  imports: [BarraObjetivo, CalendarioPequeno, ElegirObjetivos],
  templateUrl: './vista-objetivos.html',
  styleUrl: './vista-objetivos.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    // Por si el equipo ha estado suspendido al cambiar de día.
    '(window:focus)': 'refrescarTodo()',
  },
})
export class VistaObjetivos {
  private readonly nucleo = inject(NucleoService);
  private readonly servicio = inject(ObjetivosDelWidget);
  private readonly destruccion = inject(DestroyRef);

  /** Si se está eligiendo cuáles se ven. */
  readonly editando = input.required<boolean>();
  /** No hay ninguno y se quiere elegir. */
  readonly elegir = output();

  protected readonly peticion = inject(Marco).peticion;
  /** La de leerlos otra vez sola: aparte, para no desactivar los botones mientras se escribe. */
  private readonly refresco = new Peticion();
  protected readonly fallo = computed(() => {
    const sinGuardar = this.nucleo.sesion().fallo_al_guardar ? TEXTOS.sesion.falloAlGuardar : null;
    return this.peticion.fallo() ?? sinGuardar ?? this.refresco.fallo();
  });

  protected readonly textos = TEXTOS.widgetObjetivos;
  protected readonly estados = TEXTOS.objetivos.estados;
  protected readonly colores = COLOR_DE_ESTADO;

  protected readonly objetivos = this.servicio.objetivos;
  /** Las barras con el calendario en su sitio, que es el hueco vacío. */
  protected readonly piezas = computed<(Objetivo | null)[]>(() => {
    const piezas: (Objetivo | null)[] = [...(this.objetivos() ?? [])];
    const puesto = this.servicio.calendario();
    if (puesto !== null) piezas.splice(puesto, 0, null);
    return piezas;
  });
  /** Sube cada vez que el calendario tiene que volver a leerse. */
  protected readonly version = signal(0);
  /** La lectura del calendario que hay pendiente mientras se escribe. */
  private espera?: ReturnType<typeof setTimeout>;
  // Calculados aparte: la sesión avisa cada segundo, y así solo se redibuja si cambia algo de esto.
  private readonly situacion = computed(() => this.nucleo.sesion().situacion);
  protected readonly conSesion = computed(() => this.situacion() !== 'ninguna');
  private readonly ofuscada = computed(() => this.nucleo.sesion().ofuscada);

  constructor() {
    // Al ponerse a la vista y al empezar o acabar una sesión.
    effect(() => {
      this.situacion();
      this.refrescarTodo();
    });
    for (const escucha of [
      this.servicio.alCambiar(() => this.refrescarTodo()),
      this.servicio.alGuardar(() => this.refrescarAlEscribir()),
    ]) {
      this.destruccion.onDestroy(() => void escucha.then((dejar) => dejar()));
    }
    this.destruccion.onDestroy(() => clearTimeout(this.espera));
    this.esperarMedianoche();
  }

  private refrescar(): void {
    void this.refresco.ejecutar(() => this.servicio.leer());
  }

  /** Puede haber cambiado cualquier cosa: las barras y el calendario se leen ya. */
  protected refrescarTodo(): void {
    this.refrescar();
    this.releerCalendario();
  }

  /** Las barras avanzan con cada guardado. El calendario espera, porque leerlo cuesta más. */
  private refrescarAlEscribir(): void {
    this.refrescar();
    this.espera ??= setTimeout(() => this.releerCalendario(), ESPERA_DEL_CALENDARIO);
  }

  private releerCalendario(): void {
    clearTimeout(this.espera);
    this.espera = undefined;
    this.version.update((version) => version + 1);
  }

  /** Con el día cambia lo que toca. Un solo aviso, a las doce. */
  private esperarMedianoche(): void {
    const ahora = new Date();
    const manana = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
    const espera = setTimeout(() => {
      this.refrescarTodo();
      this.esperarMedianoche();
    }, manana.getTime() - ahora.getTime());
    this.destruccion.onDestroy(() => clearTimeout(espera));
  }

  // --- Lo que se enseña de cada uno ---

  protected readonly unidad = unidadDe;
  protected readonly color = colorDe;

  /** Los datos que se han elegido para él, sin los que ahora no tienen nada que decir. */
  protected datos(objetivo: Objetivo): { dato: string; texto: string }[] {
    return objetivo.datos_widget.flatMap((elegido) => {
      const texto = escribirDato(elegido, objetivo, this.unidad(objetivo), hoy());
      return texto ? [{ dato: elegido.dato, texto }] : [];
    });
  }

  /** Si la sesión abierta cuenta en él y se ha pedido no ver sus datos. */
  protected ofuscado({ en_la_sesion }: Objetivo): boolean {
    return en_la_sesion && this.ofuscada();
  }

  /** El nombre de un botón para el lector de pantalla, con el del objetivo. */
  protected conNombre(texto: string, { nombre }: Objetivo): string {
    return rellenar(texto, { nombre });
  }

  // --- Los botones ---

  protected abrir({ id }: Objetivo): void {
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo: 'objetivo', id }));
  }

  protected empezar({ id }: Objetivo): void {
    void this.peticion.ejecutar(() => this.servicio.iniciar(id));
  }
}
