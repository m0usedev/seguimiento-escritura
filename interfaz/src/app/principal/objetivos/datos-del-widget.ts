import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { hoy, rellenar } from '../../formato';
import { Dato, FORMAS, escribirDato } from '../../objetivos/datos-widget';
import { Unidad } from '../../objetivos/frases';
import { OrdenDeLista, llevado } from '../../objetivos/orden-de-lista';
import { Objetivo } from '../../objetivos/tipos';
import { Peticion } from '../../peticion';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { DatosService } from '../datos.service';

/** Un dato de la lista, se enseñe o no. */
interface Fila {
  dato: Dato;
  formato: string;
  elegido: boolean;
}

/**
 * Qué datos de un objetivo enseña el widget, en qué orden y de qué forma. Debajo de cada uno sale
 * cómo queda ahora mismo. Cada cambio se guarda al momento, como en la lista de los objetivos.
 */
@Component({
  selector: 'app-datos-del-widget',
  imports: [Fallo, HlmButtonImports, HlmInputImports],
  templateUrl: './datos-del-widget.html',
  styleUrls: ['../../objetivos/elegir-objetivos.css', './datos-del-widget.css'],
})
export class DatosDelWidget implements OnInit {
  readonly objetivo = input.required<Objetivo>();
  readonly unidad = input.required<Unidad>();
  readonly ofuscado = input.required<boolean>();
  readonly guardado = output();
  readonly cerrar = output();

  private readonly servicio = inject(DatosService);

  protected readonly textos = TEXTOS.datosDelWidget;
  protected readonly textosDeLista = TEXTOS.elegirObjetivos;
  protected readonly peticion = new Peticion();
  /** Primero los que se enseñan, en su orden. Solo se leen al abrir: después mandan los cambios. */
  protected readonly filas = signal<Fila[]>([]);
  /** Lo que lee el lector de pantalla al mover uno con el teclado. */
  protected readonly anuncio = signal('');

  protected readonly orden = new OrdenDeLista({
    elemento: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    sonido: inject(SonidoService),
    inyector: inject(Injector),
    cuantas: () => this.cuantosElegidos(),
    llevar: (desde, hasta) => this.cambiar(llevado(this.filas(), desde, hasta)),
  });

  /** Cómo queda cada fila, con lo que lleva ahora el objetivo. */
  protected readonly muestras = computed(() =>
    this.filas().map((fila) => escribirDato(fila, this.objetivo(), this.unidad(), hoy())),
  );

  /** Se guarda de uno en uno, para que el último cambio sea siempre el que queda. */
  private cola: Promise<unknown> = Promise.resolve();

  ngOnInit(): void {
    this.filas.set(this.leidas());
  }

  /** Los datos guardados y, detrás, los demás con su primera forma. */
  private leidas(): Fila[] {
    const elegidos = this.objetivo().datos_widget.map(({ dato, formato }) => ({
      dato: dato as Dato,
      formato,
      elegido: true,
    }));
    const otros = (Object.keys(FORMAS) as Dato[])
      .filter((dato) => !elegidos.some((uno) => uno.dato === dato))
      .map((dato) => ({ dato, formato: FORMAS[dato][0], elegido: false }));
    return [...elegidos, ...otros];
  }

  private cuantosElegidos(): number {
    return this.filas().filter(({ elegido }) => elegido).length;
  }

  /** Pone un dato el último de los elegidos o, si ya estaba, lo quita. */
  protected marcar(fila: Fila): void {
    const otras = this.filas().filter((una) => una !== fila);
    const elegidas = otras.filter(({ elegido }) => elegido);
    const nueva = { ...fila, elegido: !fila.elegido };
    this.cambiar([...elegidas, nueva, ...otras.filter(({ elegido }) => !elegido)]);
  }

  protected cambiarForma(fila: Fila, suceso: Event): void {
    const formato = (suceso.target as HTMLSelectElement).value;
    this.filas.update((filas) => filas.map((una) => (una === fila ? { ...una, formato } : una)));
    this.guardar();
  }

  private cambiar(filas: Fila[]): void {
    this.orden.deslizar(() => this.filas.set(filas));
    this.guardar();
  }

  private guardar(): void {
    const { id } = this.objetivo();
    const datos = this.filas()
      .filter(({ elegido }) => elegido)
      .map(({ dato, formato }) => ({ dato, formato }));
    this.cola = this.cola.then(async () => {
      const bien = await this.peticion.ejecutar(() =>
        this.servicio.elegirDatosDelWidget(id, datos),
      );
      // Si no se ha podido, se enseña lo que hay de verdad.
      if (bien) this.guardado.emit();
      else this.filas.set(this.leidas());
    });
  }

  protected conTecla(suceso: KeyboardEvent, desde: number): void {
    const nombre = this.textos.datos[this.filas()[desde].dato];
    const hasta = this.orden.conTecla(suceso, desde);
    if (hasta === null) return;
    const datos = { nombre, puesto: hasta + 1, total: this.cuantosElegidos() };
    this.anuncio.set(rellenar(this.textosDeLista.movido, datos));
  }

  protected formas(dato: Dato): { id: string; nombre: string }[] {
    const nombres: Record<string, string> = this.textos.formas[dato];
    return FORMAS[dato].map((id) => ({ id, nombre: nombres[id] }));
  }

  protected conNombre(texto: string, { dato }: Fila): string {
    return rellenar(texto, { nombre: this.textos.datos[dato] });
  }

  protected nombreDeLaLista(): string {
    return rellenar(this.textos.lista, { nombre: this.objetivo().nombre });
  }
}
