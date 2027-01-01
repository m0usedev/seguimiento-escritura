import {
  Component,
  DestroyRef,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { rellenar } from '../formato';
import { NucleoService } from '../nucleo.service';
import { BarraObjetivo } from '../objetivos/barra-objetivo';
import { ElegirObjetivos } from '../objetivos/elegir-objetivos';
import { COLOR_DE_ESTADO } from '../objetivos/estados';
import { Unidad, paraHoy, progreso } from '../objetivos/frases';
import { ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { Objetivo } from '../objetivos/tipos';
import { Peticion } from '../peticion';
import { TEXTOS } from '../textos';
import { Marco } from './marco';

/**
 * Los objetivos en el widget: sus barras o, al editar, la lista para elegirlos y ordenarlos.
 * Solo los sigue mientras está a la vista.
 */
@Component({
  selector: 'app-vista-objetivos',
  imports: [BarraObjetivo, ElegirObjetivos],
  templateUrl: './vista-objetivos.html',
  styleUrl: './vista-objetivos.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    // Por si el equipo ha estado suspendido al cambiar de día.
    '(window:focus)': 'refrescar()',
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
  // Calculados aparte: la sesión avisa cada segundo, y así solo se redibuja si cambia algo de esto.
  private readonly situacion = computed(() => this.nucleo.sesion().situacion);
  protected readonly conSesion = computed(() => this.situacion() !== 'ninguna');
  private readonly ofuscada = computed(() => this.nucleo.sesion().ofuscada);

  constructor() {
    // Al ponerse a la vista y al empezar o acabar una sesión.
    effect(() => {
      this.situacion();
      this.refrescar();
    });
    const refrescar = () => this.refrescar();
    for (const escucha of [
      this.servicio.alCambiar(refrescar),
      this.servicio.alGuardar(refrescar),
    ]) {
      this.destruccion.onDestroy(() => void escucha.then((dejar) => dejar()));
    }
    this.esperarMedianoche();
  }

  protected refrescar(): void {
    void this.refresco.ejecutar(() => this.servicio.leer());
  }

  /** Con el día cambia lo que toca. Un solo aviso, a las doce. */
  private esperarMedianoche(): void {
    const ahora = new Date();
    const manana = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
    const espera = setTimeout(() => {
      this.refrescar();
      this.esperarMedianoche();
    }, manana.getTime() - ahora.getTime());
    this.destruccion.onDestroy(() => clearTimeout(espera));
  }

  // --- Lo que se enseña de cada uno ---

  protected unidad({ medida, nombre_campo }: Objetivo): Unidad {
    return { medida, campo: nombre_campo ?? undefined };
  }

  protected color({ color, color_proyecto }: Objetivo): string {
    return color ?? color_proyecto ?? 'var(--primary)';
  }

  protected progreso(objetivo: Objetivo): string {
    return progreso(objetivo.situacion, objetivo.formato, this.unidad(objetivo));
  }

  protected paraHoy(objetivo: Objetivo): string | null {
    return paraHoy(objetivo.situacion, objetivo, this.unidad(objetivo));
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
