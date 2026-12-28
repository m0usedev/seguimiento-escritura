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

/** Algo que se puede elegir. */
export interface Elemento {
  id: number;
  nombre: string;
  /** El rótulo bajo el que sale. Los de un mismo grupo van seguidos. */
  grupo?: string;
}

/** Un sitio donde se puede crear lo que se busca y no existe. */
export interface Sitio {
  texto: string;
  /** Lo crea con ese nombre y devuelve su número. */
  crear: (nombre: string) => Promise<number>;
}

/** Una línea de la lista: algo que ya existe o la propuesta de crearlo. */
interface Opcion {
  clave: string;
  grupo?: string;
  texto: string;
  /** Devuelve el número de lo elegido, creándolo antes si hace falta. */
  numero: () => number | Promise<number>;
}

/** Cuántos selectores ha habido, para que cada uno tenga un `id` distinto. */
let cuantos = 0;

/**
 * Un campo para elegir varias cosas: se buscan escribiendo y salen como fichas, que se quitan
 * con su ✕. Si se le dan sitios, crea lo que no existe.
 *
 * Va dentro de un formulario y se lee igual que unas casillas, con `marcadas`. Lo marcado que
 * no esté entre los elementos ni se ve ni se envía.
 */
@Component({
  selector: 'app-selector-fichas',
  imports: [Fallo, NgIcon],
  viewProviders: [provideIcons({ lucideX })],
  templateUrl: './selector-fichas.html',
  styleUrl: './selector-fichas.css',
})
export class SelectorFichas {
  private readonly sonido = inject(SonidoService);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly inyector = inject(Injector);

  /** Cómo se llama en el formulario. */
  readonly campo = input.required<string>();
  readonly titulo = input.required<string>();
  /** Lo que dice el buscador vacío. */
  readonly buscar = input.required<string>();
  /** Lo que se dice cuando no queda nada que elegir. */
  readonly sinOpciones = input.required<string>();
  readonly elementos = input.required<readonly Elemento[]>();
  /** Lo que está elegido al abrirse. */
  readonly marcados = input.required<readonly number[]>();
  /** Dónde se puede crear lo que falte. Sin ninguno, solo se elige. */
  readonly sitios = input<readonly Sitio[]>([]);
  /** Todo lo elegido, cada vez que cambia. */
  readonly cambio = output<number[]>();

  protected readonly id = `selector-${++cuantos}`;
  protected readonly textos = TEXTOS.selectorFichas;
  protected readonly peticion = new Peticion();
  protected readonly texto = signal('');
  protected readonly abierta = signal(false);
  private readonly numeros = linkedSignal(() => [...this.marcados()]);

  protected readonly elegidos = computed(() =>
    this.elementos().filter(({ id }) => this.numeros().includes(id)),
  );

  /** Lo que se puede elegir con lo escrito: lo que ya existe y, después, crearlo. */
  protected readonly opciones = computed<Opcion[]>(() => {
    const buscado = sinTildes(this.texto().trim());
    const encontrados = this.elementos()
      .filter(({ id, nombre }) => {
        return !this.numeros().includes(id) && sinTildes(nombre).includes(buscado);
      })
      .map(({ id, nombre, grupo }) => ({
        clave: String(id),
        grupo,
        texto: nombre,
        numero: () => id,
      }));
    return [...encontrados, ...this.porCrear(buscado)];
  });

  /** La opción que se elegiría con Intro. Vuelve a la primera al cambiar la lista. */
  protected readonly senalada = linkedSignal<Opcion[], number>({
    source: this.opciones,
    computation: () => 0,
  });

  /** Las propuestas de crear lo que se ha escrito, si no hay ya algo con ese nombre. */
  private porCrear(buscado: string): Opcion[] {
    if (!buscado || this.elementos().some(({ nombre }) => sinTildes(nombre) === buscado)) {
      return [];
    }
    const nombre = this.texto().trim();
    return this.sitios().map(({ texto, crear }) => ({
      clave: `crear-${texto}`,
      grupo: this.textos.crear.replace('{nombre}', nombre),
      texto,
      numero: () => crear(nombre),
    }));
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
      const ultimo = this.elegidos().at(-1);
      if (ultimo) this.quitar(ultimo.id);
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

  protected elegir({ numero }: Opcion): void {
    if (this.peticion.ocupado()) return;
    this.sonido.tocar('marcar');
    const elegido = numero();
    if (typeof elegido === 'number') {
      this.poner(elegido);
      return;
    }
    void this.peticion.ejecutar(async () => this.poner(await elegido));
  }

  private poner(id: number): void {
    this.texto.set('');
    this.cambiar([...this.numeros(), id]);
  }

  protected quitar(id: number): void {
    this.cambiar(this.numeros().filter((otro) => otro !== id));
  }

  private cambiar(numeros: number[]): void {
    this.numeros.set(numeros);
    this.cambio.emit(this.elegidos().map(({ id }) => id));
  }
}
