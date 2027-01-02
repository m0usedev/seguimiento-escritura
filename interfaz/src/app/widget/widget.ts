import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { marcadorDe } from '../marcador';
import { animar } from '../movimiento/animar';
import { celebrar } from '../movimiento/celebrar';
import { Indicador } from '../movimiento/indicador';
import { NucleoService, VistaSesion as Sesion } from '../nucleo.service';
import { ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { cambiar, ordenarPaginas } from '../pizarra/mover';
import { PizarraService } from '../pizarra/pizarra.service';
import { Pagina as Hoja } from '../pizarra/tipos';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';
import { Arrastre } from './arrastre';
import { Bandeja } from './bandeja';
import { Marco } from './marco';
import { Pagina } from './pagina';
import { Tablero } from './tablero';
import { Tirador } from './tirador';
import { trasSesion } from './vistas';

/**
 * Widget del escritorio. Arriba, la cabecera; abajo, las pestañas; y en medio, lo que se haya
 * puesto en la que está abierta. Cambiar de pestaña no toca la sesión.
 */
@Component({
  selector: 'app-widget',
  imports: [Bandeja, Indicador, Pagina, Tirador],
  templateUrl: './widget.html',
  styleUrls: ['./marco.css', './widget.css'],
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [Marco],
  providers: [Tablero, Arrastre],
})
export class Widget implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly objetivos = inject(ObjetivosDelWidget);
  private readonly servicio = inject(PizarraService);
  private readonly inyector = inject(Injector);
  private readonly destruccion = inject(DestroyRef);
  private readonly sonido = inject(SonidoService);
  private readonly placa = viewChild.required<ElementRef<HTMLElement>>('pagina');
  private readonly cuerpo = viewChild.required<ElementRef<HTMLElement>>('cuerpo');
  private readonly contenido = viewChild.required<ElementRef<HTMLElement>>('contenido');
  private readonly abierta = viewChild(Pagina);

  protected readonly marco = inject(Marco);
  protected readonly tablero = inject(Tablero);
  protected readonly arrastre = inject(Arrastre);
  protected readonly textos = TEXTOS.widget;
  protected readonly dePizarra = TEXTOS.pizarra;
  protected readonly sesion = this.nucleo.sesion;
  protected readonly marcador = marcadorDe(this.sesion);
  protected readonly conSesion = computed(() => this.sesion().situacion !== 'ninguna');

  /** Si ya se sabe cómo está la sesión. Hasta entonces no se elige qué enseñar. */
  protected readonly conectado = signal(false);
  /** Todo lo que cambia el sitio o el tamaño de las pestañas, para mover el fondo de la elegida. */
  protected readonly indicador = computed(() => {
    const nombres = this.tablero.paginas().map(({ id, nombre }) => `${id} ${nombre}`);
    return [this.tablero.pagina()?.id, this.tablero.editando(), ...nombres].join('|');
  });

  constructor() {
    afterNextRender(() => this.seguirMedida());
    this.seguirSesion();
    this.animarCambios();
  }

  ngOnInit(): void {
    void this.marco.peticion.ejecutar(async () => {
      await this.marco.aparecer(() => this.leer());
      const escucha = await this.objetivos.alCambiar(() => this.releer());
      this.destruccion.onDestroy(escucha);
      await this.servicio.alPedirEdicion(() => void this.recogerEdicion());
      await this.recogerEdicion();
      await this.nucleo.alPremiar((recompensa) => {
        // Cuando ya se haya pintado la cifra nueva, que es la que bota.
        afterNextRender(() => celebrar(recompensa, this.queBota(), this.sonido), {
          injector: this.inyector,
        });
      });
    });
  }

  /** Lee lo que hace falta para enseñar cualquier pestaña. */
  private async leer(): Promise<void> {
    // Si fallan los objetivos, su pestaña los pide otra vez y lo dice. Lo demás sale igual.
    const objetivos = this.objetivos.leer().catch((error: unknown) => console.error(error));
    const todo = [this.nucleo.conectar(), this.servicio.leer(), objetivos];
    await Promise.all(todo).finally(() => this.conectado.set(true));
  }

  /** Ha cambiado algún objetivo: puede haber paneles que ahora se ocultan, o que vuelven. */
  private releer(): void {
    void this.tablero.peticion.ejecutar(async () => {
      await this.servicio.leer();
      if (this.tablero.editando()) await this.servicio.leerOpciones();
    });
  }

  /** Abre la pestaña de la sesión al empezarla, y vuelve a la de antes al acabarla. */
  private seguirSesion(): void {
    let antes: Sesion | null = null;
    effect(() => {
      if (!this.conectado()) return;
      const ahora = this.sesion();
      const que = trasSesion(antes, ahora);
      const primera = !antes;
      antes = ahora;
      if (!que) return;
      untracked(() => {
        if (que === 'volver') return this.tablero.volver();
        // Una que se empieza acaba con la edición. Al abrirse, puede haberse pedido editar.
        if (!primera) this.tablero.editando.set(false);
        this.tablero.abrirSesion();
      });
    });
  }

  /** Lo nuevo llega desde el lado de su pestaña. */
  private animarCambios(): void {
    let antes = -1;
    let ultima = -1;
    effect(() => {
      const abierta = this.tablero.pagina();
      const puesto = abierta ? untracked(this.tablero.paginas).indexOf(abierta) : -1;
      const id = abierta?.id ?? -1;
      const [idAntes, puestoAntes] = [ultima, antes];
      ultima = id;
      antes = puesto;
      // Al aparecer, cada pieza ya llega por su cuenta.
      if (id === idAntes || untracked(this.marco.montando)) return;
      const desde = puesto > puestoAntes ? 32 : -32;
      afterNextRender(
        () =>
          void animar(
            this.contenido().nativeElement,
            [{ opacity: 0.01, transform: `translateX(${desde}px)` }, { transform: 'none' }],
            340,
          ),
        { injector: this.inyector },
      );
    });
  }

  /** La cifra del avance; si no está a la vista, su pestaña; y si no hay ninguna, la placa. */
  private queBota(): HTMLElement {
    const suya = this.tablero.paginaSesion()?.id;
    const placa = this.placa().nativeElement;
    return (
      this.abierta()?.vistaSesion()?.avance()?.nativeElement ??
      placa.querySelector<HTMLElement>(`[data-pagina="${suya}"]`) ??
      placa
    );
  }

  /** Cada vez que lo de dentro ocupa otra cosa, la ventana cambia de alto. */
  private seguirMedida(): void {
    const contenido = this.contenido().nativeElement;
    const cuerpo = this.cuerpo().nativeElement;
    const vigia = new ResizeObserver(() => {
      if (!this.conectado()) return;
      // La cabecera, las pestañas y los huecos, más lo que mediría el contenido entero.
      const resto = this.placa().nativeElement.clientHeight - cuerpo.clientHeight;
      this.nucleo
        .medirWidget(Math.ceil(resto + contenido.offsetHeight))
        .catch((error: unknown) => console.error(error));
    });
    vigia.observe(contenido);
    // También si aparecen o se van las pestañas, que le quitan sitio
    vigia.observe(cuerpo);
    this.destruccion.onDestroy(() => vigia.disconnect());
  }

  protected abrir(donde: 'abrirInicio' | 'abrirPrincipal'): void {
    void this.marco.peticion.ejecutar(() => this.nucleo[donde]());
  }

  /** Enseña la sesión en marcha: en su pestaña o, si no está en ninguna, en la aplicación. */
  protected irALaSesion(): void {
    if (!this.tablero.abrirSesion()) this.abrir('abrirPrincipal');
  }

  // --- Editar ---

  protected editar(activar: boolean): void {
    this.tablero.editando.set(activar);
    if (activar) void this.tablero.peticion.ejecutar(() => this.servicio.leerOpciones());
  }

  /** Si se ha pedido desde los ajustes, se abre editando. */
  private async recogerEdicion(): Promise<void> {
    if (await this.servicio.recogerEdicion()) this.editar(true);
  }

  /** Con el ratón, las pestañas solo se mueven al editar. */
  protected cogerPestana(suceso: PointerEvent, { id, nombre }: Hoja): void {
    if (this.tablero.editando()) this.arrastre.coger(suceso, { pagina: id }, nombre);
  }

  /** Con las flechas, también. */
  protected conTecla(suceso: KeyboardEvent, { id }: Hoja): void {
    const paso = { ArrowLeft: -1, ArrowRight: 1 }[suceso.key];
    const pizarra = this.tablero.pizarra();
    if (!paso || !pizarra || !this.tablero.editando()) return;
    suceso.preventDefault();
    const { paginas } = pizarra;
    const puesto = paginas.findIndex((una) => una.id === id) + paso;
    if (puesto < 0 || puesto >= paginas.length) return;
    const antesDe = paginas[paso < 0 ? puesto : puesto + 1]?.id;
    const boton = suceso.currentTarget as HTMLElement;
    this.tablero.cambiar(ordenarPaginas(pizarra, id, antesDe));
    this.sonido.tocar('hueco');
    afterNextRender(() => boton.focus(), { injector: this.inyector });
  }

  /** Una pestaña no puede quedarse sin nombre: en blanco, conserva el que tenía. */
  protected nombrar(suceso: Event): void {
    const campo = suceso.target as HTMLInputElement;
    const pizarra = this.tablero.pizarra();
    const abierta = this.tablero.pagina();
    if (!pizarra || !abierta) return;
    const nombre = campo.value.trim() || abierta.nombre;
    campo.value = nombre;
    const paginas = pizarra.paginas.map((una) => (una === abierta ? { ...una, nombre } : una));
    this.tablero.cambiar({ ...pizarra, paginas });
  }

  protected borrarPestana(): void {
    const pizarra = this.tablero.pizarra();
    const abierta = this.tablero.pagina();
    if (!pizarra || !abierta) return;
    this.tablero.cambiar(
      cambiar(pizarra, (nueva) => {
        nueva.paginas = nueva.paginas.filter(({ id }) => id !== abierta.id);
      }),
    );
  }

  /** La mitad del widget: desde ahí, la etiqueta de lo que se arrastra va al otro lado. */
  protected mitad(): number {
    return innerWidth / 2;
  }
}
