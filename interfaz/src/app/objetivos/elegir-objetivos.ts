import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { rellenar } from '../formato';
import { animar } from '../movimiento/animar';
import { Peticion } from '../peticion';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';
import { Elegible, Elemento, ObjetivosDelWidget } from './objetivos-del-widget.service';

/** La fila que se está arrastrando. Los sitios se cuentan desde cero. */
interface Viaje {
  desde: number;
  hasta: number;
  /** Lo que mide una fila: todas son iguales. */
  alto: number;
  /** Dónde se cogió, medido desde el principio de la lista. */
  cogido: number;
  /** Lo que se ha movido. */
  y: number;
}

/**
 * La lista para elegir qué enseña el widget, objetivos y calendario, y en qué orden. La usan él
 * mismo y los ajustes, así que lleva su propio aspecto.
 *
 * Los elegidos van primero. Se ordenan arrastrándolos por el asa o, desde ella, con las flechas
 * del teclado. Cada cambio se guarda al momento. El asa pone sus propios sonidos, y por eso su
 * clic no sigue hacia arriba.
 */
@Component({
  selector: 'app-elegir-objetivos',
  templateUrl: './elegir-objetivos.html',
  styleUrl: './elegir-objetivos.css',
})
export class ElegirObjetivos implements OnInit {
  private readonly servicio = inject(ObjetivosDelWidget);
  private readonly sonido = inject(SonidoService);
  private readonly destruccion = inject(DestroyRef);
  private readonly inyector = inject(Injector);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly textos = TEXTOS.elegirObjetivos;
  protected readonly peticion = new Peticion();
  protected readonly filas = signal<Elegible[] | null>(null);
  /** Si hay algo más que el calendario, que sale siempre. */
  protected readonly hayObjetivos = computed(() => this.filas()?.some(({ id }) => id !== null));
  protected readonly viaje = signal<Viaje | null>(null);
  /** Lo que lee el lector de pantalla al mover uno con el teclado. */
  protected readonly anuncio = signal('');

  /** Se guarda de uno en uno, para que el último cambio sea siempre el que queda. */
  private cola: Promise<unknown> = Promise.resolve();
  private porGuardar = 0;

  ngOnInit(): void {
    void this.peticion.ejecutar(() => this.leer());
    const escucha = this.servicio.alCambiar(() => this.ponerAlDia());
    this.destruccion.onDestroy(() => void escucha.then((dejar) => dejar()));
  }

  private async leer(): Promise<void> {
    this.filas.set(await this.servicio.paraElegir());
  }

  /** Ha cambiado algún objetivo, quizá desde la otra ventana. Lo que se está moviendo manda. */
  private ponerAlDia(): void {
    if (this.porGuardar || this.viaje()) return;
    void this.peticion.ejecutar(() => this.leer());
  }

  /** Pone un elemento el último de los elegidos o, si ya estaba, lo quita. */
  protected marcar(fila: Elegible): void {
    const otras = (this.filas() ?? []).filter((una) => una !== fila);
    const elegidas = otras.filter(({ elegido }) => elegido);
    const nueva = { ...fila, elegido: !fila.elegido };
    this.cambiar([...elegidas, nueva, ...otras.filter(({ elegido }) => !elegido)]);
  }

  /** Enseña el orden nuevo, desliza cada fila a su sitio y lo guarda. */
  private cambiar(filas: Elegible[]): void {
    const antes = this.sitios();
    const activo = document.activeElement as HTMLElement | null;
    this.filas.set(filas);
    this.viaje.set(null);
    afterNextRender(
      () => {
        // Al cambiar de sitio, lo que tenía el foco lo pierde.
        if (activo && activo !== document.activeElement && this.elemento.contains(activo)) {
          activo.focus({ preventScroll: true });
        }
        for (const [fila, sitio] of this.sitios()) {
          const distancia = (antes.get(fila) ?? sitio) - sitio;
          if (!distancia) continue;
          void animar(
            fila,
            [{ transform: `translateY(${distancia}px)` }, { transform: 'none' }],
            460,
          );
        }
      },
      { injector: this.inyector },
    );
    this.guardar(filas.filter(({ elegido }) => elegido).map(({ id }) => id));
  }

  private guardar(elegidos: Elemento[]): void {
    this.porGuardar++;
    this.cola = this.cola.then(async () => {
      const guardado = await this.peticion.ejecutar(() => this.servicio.elegir(elegidos));
      this.porGuardar--;
      // Si no se ha podido, se enseña lo que hay de verdad, sin borrar el aviso.
      if (!guardado) await this.leer().catch((error: unknown) => console.error(error));
    });
  }

  /** Dónde se ve cada fila. */
  private sitios(): Map<Element, number> {
    const filas = [...this.elemento.querySelectorAll('li')];
    return new Map(filas.map((fila) => [fila, fila.getBoundingClientRect().top]));
  }

  // --- Ordenar ---

  private cuantosElegidos(): number {
    return (this.filas() ?? []).filter(({ elegido }) => elegido).length;
  }

  private llevar(desde: number, hasta: number): void {
    const filas = [...(this.filas() ?? [])];
    filas.splice(hasta, 0, ...filas.splice(desde, 1));
    this.cambiar(filas);
  }

  protected conTecla(suceso: KeyboardEvent, desde: number): void {
    if (suceso.key === 'Escape' && this.viaje()) {
      suceso.preventDefault();
      this.viaje.set(null);
      return;
    }
    const paso = { ArrowUp: -1, ArrowDown: 1 }[suceso.key];
    if (!paso || this.viaje()) return;
    suceso.preventDefault();
    const hasta = desde + paso;
    const total = this.cuantosElegidos();
    if (hasta < 0 || hasta >= total) return;
    const nombre = this.filas()?.[desde].nombre ?? '';
    this.llevar(desde, hasta);
    this.sonido.tocar('hueco');
    const datos = { nombre, puesto: String(hasta + 1), total: String(total) };
    this.anuncio.set(rellenar(this.textos.movido, datos));
  }

  protected coger(suceso: PointerEvent, desde: number): void {
    if (suceso.button !== 0) return;
    const asa = suceso.currentTarget as HTMLElement;
    // Así siguen llegando los avisos aunque el puntero se salga.
    asa.setPointerCapture(suceso.pointerId);
    const alto = asa.closest('li')?.offsetHeight ?? 0;
    this.viaje.set({ desde, hasta: desde, alto, cogido: this.enLaLista(suceso), y: 0 });
    this.sonido.tocar('coger');
  }

  protected mover(suceso: PointerEvent): void {
    const viaje = this.viaje();
    if (!viaje) return;
    const ultimo = this.cuantosElegidos() - 1;
    // Sin salirse de los elegidos.
    const arriba = -viaje.desde * viaje.alto;
    const abajo = (ultimo - viaje.desde) * viaje.alto;
    const y = Math.max(arriba, Math.min(abajo, this.enLaLista(suceso) - viaje.cogido));
    const hasta = viaje.desde + (viaje.alto ? Math.round(y / viaje.alto) : 0);
    this.viaje.set({ ...viaje, y, hasta });
    if (hasta === viaje.hasta) return;
    this.sonido.tocar('hueco');
    // Si la lista no cabe entera, se desplaza con él.
    this.elemento.querySelectorAll('li')[hasta].scrollIntoView({ block: 'nearest' });
  }

  protected soltar(): void {
    const viaje = this.viaje();
    if (!viaje) return;
    this.sonido.tocar('soltar');
    if (viaje.hasta === viaje.desde) this.viaje.set(null);
    else this.llevar(viaje.desde, viaje.hasta);
  }

  protected cancelar(): void {
    this.viaje.set(null);
  }

  /** La altura del puntero desde el principio de la lista, que puede haberse desplazado. */
  private enLaLista({ clientY }: PointerEvent): number {
    return clientY - (this.elemento.querySelector('ul')?.getBoundingClientRect().top ?? 0);
  }

  /** Cuánto se aparta cada fila mientras se arrastra otra. */
  protected desvio(fila: number): string | null {
    const viaje = this.viaje();
    if (!viaje) return null;
    const { desde, hasta, alto, y } = viaje;
    if (fila === desde) return `translateY(${y}px)`;
    if (fila > desde && fila <= hasta) return `translateY(${-alto}px)`;
    if (fila < desde && fila >= hasta) return `translateY(${alto}px)`;
    return null;
  }

  /** El nombre del asa, con el de lo que mueve. */
  protected nombreDelAsa({ nombre }: Elegible): string {
    return rellenar(this.textos.mover, { nombre });
  }
}
