import { Injectable, inject, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Ventana } from './preferencias.service';
import { VENTANA } from './ventana';

/** El proyecto de la sesión o de la próxima. */
export interface ProyectoElegido {
  id: number;
  nombre: string;
  color: string;
}

export type MetaPrincipal = 'palabras' | 'tiempo' | 'ninguna';

export type Situacion = 'ninguna' | 'activa' | 'en_pausa' | 'resumen' | 'interrumpida';

/** Cómo está la sesión. Coincide con `Vista` en `src-tauri/src/vista.rs`. */
export interface VistaSesion {
  situacion: Situacion;
  numero: number | null;
  contando: boolean;
  /** Hora desde la que contar, en segundos desde 1970. Vacía si el tiempo está parado. */
  corre_desde: number | null;
  trabajado_s: number;
  escritas: number;
  borradas: number;
  avance: number;
  meta_minutos: number | null;
  meta_palabras: number | null;
  /** La de la barra y el premio. Si está sin rellenar, manda la otra, salvo con «ninguna». */
  meta_principal: MetaPrincipal;
  /** Se ha parado sola al cumplir la meta y espera a que se decida si seguir. */
  cumplida: boolean;
  /** El tiempo y las palabras se enseñan desenfocados, para que no distraigan. */
  ofuscada: boolean;
  /** Si los logros de esta sesión salen en la pantalla. */
  logros: boolean;
  pausa: 'manual' | 'salida' | 'suspension' | null;
  salido_a: string | null;
  fin: number | null;
  fin_editable: boolean;
  proyecto: ProyectoElegido | null;
  plantilla: { id: number; nombre: string } | null;
  /** Los que se pueden elegir. Solo llegan sin sesión. */
  proyectos: ProyectoElegido[];
  /** Las que se pueden elegir. También solo sin sesión. */
  plantillas: { id: number; nombre: string }[];
  fallo_al_guardar: boolean;
}

/** Se ha cumplido la meta principal. Coincide con `VistaRecompensa` en `src-tauri/src/vista.rs`. */
export interface Recompensa {
  /** Ya ha sonado una alarma: solo se celebra con la vista. */
  en_silencio: boolean;
  /** La que la celebra. */
  ventana: Ventana;
}

export const SIN_SESION: VistaSesion = {
  situacion: 'ninguna',
  numero: null,
  contando: false,
  corre_desde: null,
  trabajado_s: 0,
  escritas: 0,
  borradas: 0,
  avance: 0,
  meta_minutos: null,
  meta_palabras: null,
  meta_principal: 'palabras',
  cumplida: false,
  ofuscada: false,
  logros: true,
  pausa: null,
  salido_a: null,
  fin: null,
  fin_editable: false,
  proyecto: null,
  plantilla: null,
  proyectos: [],
  plantillas: [],
  fallo_al_guardar: false,
};

/** Algo que se quiere editar o ver. Coincide con `Edicion` en `src-tauri/src/estado.rs`. */
export type Edicion =
  | { tipo: 'plantilla' | 'proyecto' | 'objetivo' | 'objetivo_en_widget'; id: number }
  /** Un día no tiene número: se pide con su fecha, como «2026-12-24». */
  | { tipo: 'dia'; id: string };

/** La sesión: la sigue en directo y permite manejarla. Los cambios llegan como avisos. */
@Injectable({ providedIn: 'root' })
export class NucleoService {
  private readonly ventana = inject(VENTANA);
  private readonly vista = signal<VistaSesion>(SIN_SESION);

  /** Estado de la sesión, siempre al día. */
  readonly sesion = this.vista.asReadonly();

  private readonly widgetAbierto = signal<boolean | null>(null);

  /** Si el widget está abierto. Vacío hasta que se pregunta, con `seguirWidget`. */
  readonly conWidget = this.widgetAbierto.asReadonly();

  /** Empieza a recibir los avisos del núcleo y pide el estado actual. */
  async conectar(): Promise<void> {
    // Primero se escucha y después se pregunta, para no perder un cambio entre medias.
    await listen<VistaSesion>('sesion', (aviso) => this.vista.set(aviso.payload));
    this.vista.set(await invoke<VistaSesion>('consultar_sesion'));
  }

  /** Avisa cuando se cumple la meta principal y le toca celebrarlo a esta ventana. */
  async alPremiar(celebrar: (recompensa: Recompensa) => void): Promise<void> {
    await listen<Recompensa>('recompensa', ({ payload }) => {
      if (payload.ventana === this.ventana) celebrar(payload);
    });
    // Si la ventana se ha abierto precisamente para celebrarla, el aviso ya ha pasado.
    const pendiente = await invoke<Recompensa | null>('recoger_recompensa');
    if (pendiente) celebrar(pendiente);
  }

  /** Inicia con la plantilla elegida. Sin proyecto, el núcleo abre la ventana principal. */
  iniciar(): Promise<void> {
    return invoke('iniciar_sesion');
  }

  pausar(): Promise<void> {
    return invoke('pausar_sesion');
  }

  /** Reanuda, continúa una sesión interrumpida o reabre la recién finalizada. */
  seguir(): Promise<void> {
    return invoke('seguir_sesion');
  }

  /** Desenfoca los datos de la sesión en las dos ventanas, o los vuelve a enseñar. */
  ofuscar(ofuscar: boolean): Promise<void> {
    return invoke('ofuscar_sesion', { ofuscar });
  }

  /** Enseña en la pantalla los logros de esta sesión, o los calla. Se guardan siempre. */
  mostrarLogros(mostrar: boolean): Promise<void> {
    return invoke('mostrar_logros', { mostrar });
  }

  /** Finaliza la sesión, que queda guardada, y abre su resumen en la ventana principal. */
  abrirResumen(): Promise<void> {
    return invoke('abrir_resumen');
  }

  /** Elige el proyecto de las próximas sesiones. */
  elegirProyecto(id: number): Promise<void> {
    return invoke('elegir_proyecto', { id });
  }

  /** Elige la plantilla de la próxima sesión, o ninguna. Si tiene proyecto, elige también ese. */
  elegirPlantilla(id: number | null): Promise<void> {
    return invoke('elegir_plantilla', { id });
  }

  /** Si el widget está siempre por encima de las demás ventanas. */
  fijado(): Promise<boolean> {
    return invoke('consultar_fijado');
  }

  fijar(fijado: boolean): Promise<void> {
    return invoke('fijar_widget', { fijado });
  }

  /**
   * Avisa de que se ha pulsado el widget, porque Windows no siempre lo hace. Con una sesión
   * en marcha, estar en él cuenta como una salida.
   */
  usarWidget(): Promise<void> {
    return invoke('usar_widget');
  }

  /** Empieza a seguir si el widget está abierto: se quita también desde él y desde su menú. */
  async seguirWidget(): Promise<void> {
    await listen<boolean>('widget', (aviso) => this.widgetAbierto.set(aviso.payload));
    this.widgetAbierto.set(await invoke<boolean>('consultar_widget'));
  }

  /** Dice cuánto ocupa el widget de alto, para que su ventana mida lo mismo. */
  medirWidget(alto: number): Promise<void> {
    return invoke('medir_widget', { alto });
  }

  /** Abre el widget y lo pone delante. */
  mostrarWidget(): Promise<void> {
    return invoke('mostrar_widget');
  }

  /** Quita el widget. La sesión sigue en marcha. */
  quitarWidget(): Promise<void> {
    return invoke('quitar_widget');
  }

  /** Abre la ventana principal o, si ya lo estaba, la trae delante como esté. */
  abrirPrincipal(): Promise<void> {
    return invoke('abrir_principal');
  }

  /** Abre la ventana principal por su primer apartado. */
  abrirInicio(): Promise<void> {
    return invoke('abrir_inicio');
  }

  /**
   * Abre la ventana principal con el formulario de un proyecto o de una plantilla, o con la
   * tarjeta de un objetivo o lo que enseña de él el widget.
   */
  editar(edicion: Edicion): Promise<void> {
    return invoke('editar', { edicion });
  }

  /** Lo que se ha pedido editar desde el widget. Solo se puede recoger una vez. */
  recogerEdicion(): Promise<Edicion | null> {
    return invoke('recoger_edicion');
  }

  /** Avisa cuando se ha pedido editar algo. */
  async alPedirEdicion(recoger: () => void): Promise<void> {
    await listen('editar', recoger);
  }

  /** Avisa cuando se pide desde fuera que la ventana principal vuelva al inicio. */
  async alPedirInicio(ir: () => void): Promise<void> {
    await listen('ir_al_inicio', ir);
  }
}
