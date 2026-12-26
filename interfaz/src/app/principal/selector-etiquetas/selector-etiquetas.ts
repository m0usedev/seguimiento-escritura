import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { sinTildes } from '../../formato';
import { Peticion } from '../../peticion';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { EtiquetasService } from '../etiquetas.service';

/** Algo de la lista: una etiqueta que ya existe o la propuesta de crear una. */
interface Opcion {
  clave: string;
  grupo: string;
  texto: string;
  /** Vacío si hay que crearla. */
  id: number | null;
  /** Dónde se crearía: en un proyecto o, vacío, en todos. */
  proyecto: number | null;
}

/** Cuántos selectores ha habido, para que cada uno tenga un `id` distinto. */
let cuantos = 0;

/**
 * Las etiquetas de algo: se buscan escribiendo, se crean si no existen y se quitan con su ✕.
 * Va dentro de un formulario y se lee igual que unas casillas, con `marcadas`.
 *
 * Solo ofrece las generales y las del proyecto indicado. Las de otro, aunque estuvieran
 * puestas, no se ven ni se envían.
 */
@Component({
  selector: 'app-selector-etiquetas',
  imports: [Fallo, NgIcon],
  viewProviders: [provideIcons({ lucideX })],
  templateUrl: './selector-etiquetas.html',
  styleUrl: './selector-etiquetas.css',
})
export class SelectorEtiquetas {
  private readonly almacen = inject(EtiquetasService);
  private readonly sonido = inject(SonidoService);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly inyector = inject(Injector);

  readonly titulo = input.required<string>();
  /** Con qué proyecto se está trabajando. Vacío: con ninguno en concreto. */
  readonly proyecto = input.required<number | null>();
  /** Las que tiene puestas al abrirse. */
  readonly marcadas = input.required<readonly number[]>();
  /** Todas las elegidas, cada vez que cambian. */
  readonly cambio = output<number[]>();

  protected readonly id = `etiquetas-${++cuantos}`;
  protected readonly textos = TEXTOS.selectorEtiquetas;
  protected readonly peticion = new Peticion();
  protected readonly texto = signal('');
  protected readonly abierta = signal(false);
  private readonly numeros = linkedSignal(() => [...this.marcadas()]);

  private readonly disponibles = computed(() =>
    this.almacen
      .todas()
      .filter(({ proyecto_id }) => proyecto_id === null || proyecto_id === this.proyecto()),
  );
  protected readonly elegidas = computed(() =>
    this.disponibles().filter(({ id }) => this.numeros().includes(id)),
  );

  /** Lo que se puede elegir con lo escrito: las del proyecto, las generales y crearla. */
  protected readonly opciones = computed<Opcion[]>(() => {
    const buscado = sinTildes(this.texto().trim());
    const encontradas = this.disponibles()
      .filter(({ id, nombre }) => {
        return !this.numeros().includes(id) && sinTildes(nombre).includes(buscado);
      })
      .map(({ id, nombre, proyecto_id }) => ({
        clave: String(id),
        grupo: proyecto_id === null ? this.textos.generales : this.textos.deProyecto,
        texto: nombre,
        id,
        proyecto: proyecto_id,
      }));
    const propias = encontradas.filter(({ proyecto }) => proyecto !== null);
    const generales = encontradas.filter(({ proyecto }) => proyecto === null);
    return [...propias, ...generales, ...this.porCrear(buscado)];
  });

  /** La opción que se elegiría con Intro. Vuelve a la primera al cambiar la lista. */
  protected readonly senalada = linkedSignal<Opcion[], number>({
    source: this.opciones,
    computation: () => 0,
  });

  /** Las propuestas de crear lo que se ha escrito, si no hay ya una con ese nombre. */
  private porCrear(buscado: string): Opcion[] {
    if (!buscado || this.disponibles().some(({ nombre }) => sinTildes(nombre) === buscado)) {
      return [];
    }
    const nombre = this.texto().trim();
    const crear = (proyecto: number | null, texto: string): Opcion => ({
      clave: `crear-${proyecto}`,
      grupo: this.textos.crear.replace('{nombre}', nombre),
      texto,
      id: null,
      proyecto,
    });
    const general = crear(null, this.textos.paraTodos);
    const proyecto = this.proyecto();
    return proyecto === null ? [general] : [crear(proyecto, this.textos.paraEste), general];
  }

  protected abrir(): void {
    if (this.abierta()) return;
    this.abierta.set(true);
    this.sonido.tocar('abrir');
  }

  /** Marca la opción que se elegiría. Suena más aguda cuanto más abajo, como un desplegable. */
  protected senalar(lugar: number): void {
    if (lugar === this.senalada()) return;
    this.senalada.set(lugar);
    this.sonido.tocar('nivel', Math.min(lugar, 10));
  }

  protected escribir(texto: string): void {
    this.texto.set(texto);
    this.abrir();
  }

  protected teclear(suceso: KeyboardEvent): void {
    if (suceso.key === 'ArrowDown' || suceso.key === 'ArrowUp') {
      suceso.preventDefault();
      this.mover(suceso.key === 'ArrowDown' ? 1 : -1);
    } else if (suceso.key === 'Enter') {
      // Sin esto, Intro enviaría el formulario entero.
      suceso.preventDefault();
      const opcion = this.opciones()[this.senalada()];
      if (this.abierta() && opcion) this.elegir(opcion);
    } else if (suceso.key === 'Escape') {
      this.abierta.set(false);
    } else if (suceso.key === 'Backspace' && !this.texto()) {
      const ultima = this.elegidas().at(-1);
      if (ultima) this.quitar(ultima.id);
    }
  }

  /** Señala la siguiente o la anterior, dando la vuelta al llegar al final. */
  private mover(paso: number): void {
    const cuantas = this.opciones().length;
    if (!this.abierta()) {
      this.abrir();
    } else if (cuantas) {
      this.senalar((this.senalada() + paso + cuantas) % cuantas);
    }
    const ensenar = () =>
      this.elemento.querySelector('.senalada')?.scrollIntoView({ block: 'nearest' });
    afterNextRender(ensenar, { injector: this.inyector });
  }

  protected elegir({ id, proyecto }: Opcion): void {
    if (this.peticion.ocupado()) return;
    this.sonido.tocar('marcar');
    if (id !== null) {
      this.poner(id);
      return;
    }
    const nombre = this.texto().trim();
    void this.peticion.ejecutar(async () => {
      this.poner(await this.almacen.crear(nombre, proyecto));
    });
  }

  private poner(id: number): void {
    this.texto.set('');
    this.cambiar([...this.numeros(), id]);
  }

  protected quitar(id: number): void {
    this.cambiar(this.numeros().filter((otra) => otra !== id));
  }

  private cambiar(numeros: number[]): void {
    this.numeros.set(numeros);
    this.cambio.emit(this.elegidas().map(({ id }) => id));
  }
}
