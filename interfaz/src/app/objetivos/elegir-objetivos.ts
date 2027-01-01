import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { rellenar } from '../formato';
import { NucleoService } from '../nucleo.service';
import { Peticion } from '../peticion';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';
import { Elegible, Elemento, ObjetivosDelWidget } from './objetivos-del-widget.service';
import { OrdenDeLista, llevado } from './orden-de-lista';

/**
 * La lista para elegir qué enseña el widget, objetivos y calendario, y en qué orden. La usan él
 * mismo y los ajustes, así que lleva su propio aspecto.
 *
 * Los elegidos van primero. Se ordenan arrastrándolos por el asa o, desde ella, con las flechas
 * del teclado. Cada cambio se guarda al momento. El asa pone sus propios sonidos, y por eso su
 * clic no sigue hacia arriba.
 *
 * El lápiz de cada objetivo abre en la ventana principal qué datos suyos se ven.
 */
@Component({
  selector: 'app-elegir-objetivos',
  templateUrl: './elegir-objetivos.html',
  styleUrl: './elegir-objetivos.css',
})
export class ElegirObjetivos implements OnInit {
  private readonly servicio = inject(ObjetivosDelWidget);
  private readonly nucleo = inject(NucleoService);
  private readonly destruccion = inject(DestroyRef);

  protected readonly textos = TEXTOS.elegirObjetivos;
  protected readonly peticion = new Peticion();
  protected readonly filas = signal<Elegible[] | null>(null);
  /** Si hay algo más que el calendario, que sale siempre. */
  protected readonly hayObjetivos = computed(() => this.filas()?.some(({ id }) => id !== null));
  /** Solo se ordenan los elegidos, que van delante. */
  protected readonly orden = new OrdenDeLista({
    elemento: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    sonido: inject(SonidoService),
    inyector: inject(Injector),
    cuantas: () => this.cuantosElegidos(),
    llevar: (desde, hasta) => this.cambiar(llevado(this.filas() ?? [], desde, hasta)),
  });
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
    if (this.porGuardar || this.orden.viaje()) return;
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
    this.orden.deslizar(() => this.filas.set(filas));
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

  private cuantosElegidos(): number {
    return (this.filas() ?? []).filter(({ elegido }) => elegido).length;
  }

  protected conTecla(suceso: KeyboardEvent, desde: number): void {
    const nombre = this.filas()?.[desde].nombre ?? '';
    const hasta = this.orden.conTecla(suceso, desde);
    if (hasta === null) return;
    const datos = { nombre, puesto: hasta + 1, total: this.cuantosElegidos() };
    this.anuncio.set(rellenar(this.textos.movido, datos));
  }

  /** Abre en la ventana principal qué datos suyos enseña el widget. */
  protected editar(id: number): void {
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo: 'objetivo_en_widget', id }));
  }

  /** El nombre del asa, con el de lo que mueve. */
  protected nombreDelAsa({ nombre }: Elegible): string {
    return rellenar(this.textos.mover, { nombre });
  }

  protected nombreDelLapiz({ nombre }: Elegible): string {
    return rellenar(this.textos.editar, { nombre });
  }
}
