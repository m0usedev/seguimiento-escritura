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
  untracked,
  viewChild,
} from '@angular/core';
import { rellenar } from '../formato';
import { Marcador } from '../marcador';
import { NucleoService } from '../nucleo.service';
import { ESPERA_DEL_CALENDARIO } from '../objetivos/lineas';
import { ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { Objetivo } from '../objetivos/tipos';
import { Peticion } from '../peticion';
import { ajustarGrupo, quitar, separar } from '../pizarra/mover';
import { columnasALaVista, panelesDe, pesoDe, visiblesDe } from '../pizarra/pizarra';
import { Grupo, Pagina as Hoja, Panel, Pizarra } from '../pizarra/tipos';
import { TEXTOS } from '../textos';
import { Arrastre } from './arrastre';
import { CalendarioPequeno } from './calendario-pequeno';
import { Marco } from './marco';
import { MenuMover } from './menu-mover';
import { PanelObjetivo } from './panel-objetivo';
import { Tablero } from './tablero';
import { VistaSesion } from './vista-sesion';

/**
 * Una pestaña del widget: sus columnas, con los grupos y los paneles de cada una. Al editar, cada
 * cosa lleva sus mandos. Solo se siguen los datos de lo que está a la vista.
 */
@Component({
  selector: 'app-pagina',
  imports: [CalendarioPequeno, MenuMover, PanelObjetivo, VistaSesion],
  templateUrl: './pagina.html',
  styleUrl: './pagina.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    // Por si el equipo ha estado suspendido al cambiar de día.
    '(window:focus)': 'refrescarTodo()',
  },
})
export class Pagina {
  private readonly nucleo = inject(NucleoService);
  private readonly servicio = inject(ObjetivosDelWidget);
  private readonly destruccion = inject(DestroyRef);
  private readonly marco = inject(Marco);
  protected readonly tablero = inject(Tablero);
  protected readonly arrastre = inject(Arrastre);

  readonly pagina = input.required<Hoja>();
  /** Lo que se escribe de la sesión. Viene de fuera porque la pestaña usa el mismo. */
  readonly marcador = input.required<Marcador>();
  readonly verSesion = output();
  /** El panel de la sesión, si está en esta pestaña. */
  readonly vistaSesion = viewChild(VistaSesion);

  protected readonly textos = TEXTOS.pizarra;
  protected readonly editando = this.tablero.editando;
  protected readonly columnas = computed(() => columnasALaVista(this.pagina()));
  protected readonly pesoDe = pesoDe;
  protected readonly visiblesDe = visiblesDe;

  /** La de leer otra vez sola: aparte, para no desactivar los botones mientras se escribe. */
  private readonly refresco = new Peticion();
  protected readonly fallo = computed(() => {
    // La sesión ya lo dice en su panel, si está a la vista
    const callado = this.conPanel('sesion') || !this.nucleo.sesion().fallo_al_guardar;
    return (
      this.marco.peticion.fallo() ??
      this.tablero.peticion.fallo() ??
      (callado ? null : TEXTOS.sesion.falloAlGuardar) ??
      this.refresco.fallo()
    );
  });

  private readonly objetivos = computed(
    () => new Map((this.servicio.objetivos() ?? []).map((uno) => [uno.id, uno])),
  );
  /** Sube cada vez que el calendario tiene que volver a leerse. */
  protected readonly version = signal(0);
  /** La lectura del calendario que hay pendiente mientras se escribe. */
  private espera?: ReturnType<typeof setTimeout>;
  // Calculados aparte: la sesión avisa cada segundo, y así solo se relee si cambia algo de esto.
  private readonly situacion = computed(() => this.nucleo.sesion().situacion);
  private readonly conObjetivos = computed(() => this.conPanel('objetivo'));

  constructor() {
    // Al abrir la pestaña, al poner objetivos en ella y al empezar o acabar una sesión.
    effect(() => {
      this.situacion();
      this.conObjetivos();
      untracked(() => this.refrescarTodo());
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

  private conPanel(tipo: Panel['tipo']): boolean {
    return panelesDe(this.pagina()).some((panel) => panel.tipo === tipo && !panel.oculto);
  }

  // --- Ponerse al día ---

  private refrescar(): void {
    if (this.conObjetivos()) void this.refresco.ejecutar(() => this.servicio.leer());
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

  // --- Lo que se enseña ---

  /** El objetivo de un panel. Vacío hasta que se leen. */
  protected objetivoDe(panel: Panel): Objetivo | undefined {
    return panel.tipo === 'objetivo' ? this.objetivos().get(panel.objetivo) : undefined;
  }

  /** Un panel suelto se mueve con su grupo, que es solo él. */
  protected cargaDe(grupo: Grupo, panel: Panel): { grupo: number } | { panel: number } {
    return visiblesDe(grupo).length > 1 ? { panel: panel.id } : { grupo: grupo.id };
  }

  protected conNombre(texto: string, nombre: string): string {
    return rellenar(texto, { nombre });
  }

  // --- Los mandos ---

  /** Vacío vuelve al nombre que le pone la interfaz. */
  protected nombrar(grupo: Grupo, suceso: Event): void {
    const nombre = (suceso.target as HTMLInputElement).value.trim() || null;
    this.cambiar((pizarra) => ajustarGrupo(pizarra, grupo.id, { nombre }));
  }

  protected ponerEnFila(grupo: Grupo): void {
    this.cambiar((pizarra) => ajustarGrupo(pizarra, grupo.id, { en_fila: !grupo.en_fila }));
  }

  protected separar(grupo: Grupo): void {
    this.cambiar((pizarra) => separar(pizarra, grupo.id));
  }

  protected quitar(panel: Panel): void {
    this.cambiar((pizarra) => quitar(pizarra, panel.id));
  }

  private cambiar(cambio: (pizarra: Pizarra) => Pizarra): void {
    const pizarra = this.tablero.pizarra();
    if (pizarra) this.tablero.cambiar(cambio(pizarra));
  }

  /** Abre en la ventana principal qué datos del objetivo se ven. */
  protected elegirDatos(panel: Panel): void {
    if (panel.tipo !== 'objetivo') return;
    const id = panel.objetivo;
    void this.marco.peticion.ejecutar(() => this.nucleo.editar({ tipo: 'objetivo_en_widget', id }));
  }
}
