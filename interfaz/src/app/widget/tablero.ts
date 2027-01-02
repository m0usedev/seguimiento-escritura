import {
  ElementRef,
  Injectable,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { rellenar } from '../formato';
import { animar } from '../movimiento/animar';
import { Carga, Destino, Lado, destinoDeFlecha, grupoDe, mover } from '../pizarra/mover';
import { claveDe, nombreDeGrupo, numero, paginaDeLaSesion, visiblesDe } from '../pizarra/pizarra';
import { PizarraService } from '../pizarra/pizarra.service';
import { Contenido, Grupo, Panel, Pizarra } from '../pizarra/tipos';
import { Peticion } from '../peticion';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';

/** Lo que mueve cada flecha del teclado. */
export const LADO_DE_FLECHA: Record<string, Lado | undefined> = {
  ArrowLeft: 'izquierda',
  ArrowRight: 'derecha',
  ArrowUp: 'arriba',
  ArrowDown: 'abajo',
};

/**
 * La pizarra tal como se usa en el widget: qué pestaña está abierta, si se está editando y los
 * cambios que se hacen. Cada cambio se enseña y se guarda al momento.
 */
@Injectable()
export class Tablero {
  private readonly servicio = inject(PizarraService);
  private readonly inyector = inject(Injector);
  private readonly sonido = inject(SonidoService);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** La de guardar: aparte, para no desactivar los botones de la sesión. */
  readonly peticion = new Peticion();
  readonly pizarra = this.servicio.actual;
  readonly paginas = computed(() => this.pizarra()?.paginas ?? []);
  readonly editando = signal(false);
  /** Lo que lee el lector de pantalla al mover algo. */
  readonly anuncio = signal('');

  /** La pestaña elegida. Si ya no existe, se ve la primera. */
  private readonly elegida = signal<number | null>(null);
  readonly pagina = computed(() => {
    const paginas = this.paginas();
    return paginas.find(({ id }) => id === this.elegida()) ?? paginas.at(0);
  });
  readonly paginaSesion = computed(() => {
    const pizarra = this.pizarra();
    return pizarra ? paginaDeLaSesion(pizarra) : undefined;
  });
  /** La que había al abrir la de la sesión, para volver. */
  private anterior: number | null = null;

  /** El nombre de todo lo que se puede poner. Solo se sabe al editar. */
  private readonly nombres = computed(
    () => new Map(this.servicio.opciones().map((una) => [claveDe(una), una.nombre])),
  );

  // --- Las pestañas ---

  abrir(pagina: number): void {
    this.elegida.set(pagina);
    this.anterior = null;
  }

  /** Abre la pestaña de la sesión. Devuelve si hay alguna que la tenga. */
  abrirSesion(): boolean {
    const suya = this.paginaSesion();
    const abierta = this.pagina();
    if (!suya) return false;
    if (abierta && abierta !== suya) this.anterior = abierta.id;
    this.elegida.set(suya.id);
    return true;
  }

  /** Vuelve a la pestaña en la que se estaba antes de la sesión, si no se ha cambiado desde entonces. */
  volver(): void {
    if (this.anterior !== null) this.abrir(this.anterior);
  }

  /** Estrena una pestaña en blanco. */
  anadirPagina(): void {
    const pizarra = this.pizarra();
    if (!pizarra) return;
    const nombre = rellenar(TEXTOS.pizarra.pestanaNueva, { numero: pizarra.paginas.length + 1 });
    const nueva = { id: numero(), nombre, columnas: [] };
    this.cambiar({ ...pizarra, paginas: [...pizarra.paginas, nueva] });
    this.abrir(nueva.id);
  }

  // --- Los cambios ---

  /** Enseña la pizarra nueva, desliza cada panel a su sitio y la guarda. */
  cambiar(nueva: Pizarra): void {
    if (nueva === this.pizarra()) return;
    const antes = this.sitios();
    afterNextRender(() => this.deslizar(antes), { injector: this.inyector });
    void this.peticion.ejecutar(() => this.servicio.guardar(nueva));
  }

  /** Lleva algo a su sitio y abre la pestaña en la que ha quedado. */
  llevar(carga: Carga, destino: Destino): void {
    const pizarra = this.pizarra();
    if (!pizarra) return;
    const antes = new Set(pizarra.paginas.map(({ id }) => id));
    const nueva = mover(pizarra, carga, destino);
    if (nueva === pizarra) return;
    this.cambiar(nueva);
    if ('dentro' in destino) this.abrir(destino.dentro);
    const estrenada = nueva.paginas.find(({ id }) => !antes.has(id));
    if (estrenada) this.abrir(estrenada.id);
  }

  /** Mueve con las flechas, y el foco va detrás. */
  conFlecha(suceso: KeyboardEvent, carga: Carga): void {
    const lado = LADO_DE_FLECHA[suceso.key];
    const pizarra = this.pizarra();
    if (!lado || !pizarra) return;
    suceso.preventDefault();
    const destino = destinoDeFlecha(pizarra, carga, lado, suceso.shiftKey);
    const grupo = grupoDe(pizarra, carga);
    if (!destino || !grupo) return;
    const nombre = this.nombreDe(carga);
    // Se busca después por uno de sus paneles, que siempre conserva su número
    const panel = 'panel' in carga ? carga.panel : grupo.paneles[0].id;
    const deGrupo = 'grupo' in carga && visiblesDe(grupo).length > 1;
    this.llevar(carga, destino);
    this.sonido.tocar('hueco');
    const { lados, juntado } = TEXTOS.pizarra;
    const donde = 'lado' in destino ? lados[destino.lado] : suceso.shiftKey ? juntado : lados[lado];
    this.anuncio.set(`${nombre}: ${donde}`);
    afterNextRender(() => this.enfocar(panel, deGrupo), { injector: this.inyector });
  }

  /** Devuelve el foco al asa de un panel o a la de su grupo. */
  private enfocar(panel: number, deGrupo: boolean): void {
    const suyo = this.elemento.querySelector(`[data-panel="${panel}"]`);
    const caja = deGrupo ? suyo?.closest('.grupo') : suyo;
    caja?.querySelector<HTMLElement>('.asa')?.focus();
  }

  /** Dónde se ve cada panel. */
  private sitios(): Map<string, DOMRect> {
    const paneles = [...this.elemento.querySelectorAll<HTMLElement>('[data-panel]')];
    return new Map(paneles.map((uno) => [uno.dataset['panel'] ?? '', uno.getBoundingClientRect()]));
  }

  private deslizar(antes: Map<string, DOMRect>): void {
    for (const panel of this.elemento.querySelectorAll<HTMLElement>('[data-panel]')) {
      const estaba = antes.get(panel.dataset['panel'] ?? '');
      if (!estaba) continue;
      const esta = panel.getBoundingClientRect();
      const [x, y] = [estaba.left - esta.left, estaba.top - esta.top];
      if (!x && !y) continue;
      void animar(panel, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], 280);
    }
  }

  // --- Los nombres ---

  nombreDe(carga: Carga): string {
    if ('nuevo' in carga) return this.nombreDeContenido(carga.nuevo);
    const pizarra = this.pizarra();
    const grupo = pizarra && grupoDe(pizarra, carga);
    if (!grupo) return '';
    if ('grupo' in carga) return this.nombreDeLoSuelto(grupo);
    return this.nombreDeContenido(grupo.paneles.find(({ id }) => id === carga.panel) as Panel);
  }

  /** El de un grupo o, si solo tiene un panel, el del panel. */
  nombreDeLoSuelto(grupo: Grupo): string {
    const [primero, otro] = visiblesDe(grupo);
    return otro || !primero ? nombreDeGrupo(grupo) : this.nombreDeContenido(primero);
  }

  nombreDeContenido(contenido: Contenido): string {
    const propios: Partial<Record<Contenido['tipo'], string>> = TEXTOS.pizarra.paneles;
    return propios[contenido.tipo] ?? this.nombres().get(claveDe(contenido)) ?? '';
  }
}
