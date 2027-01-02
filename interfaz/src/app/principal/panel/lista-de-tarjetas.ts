import { computed, signal } from '@angular/core';
import { rellenar } from '../../formato';
import { deslizar } from '../../movimiento/deslizar';
import { FLECHAS } from '../../movimiento/flechas';
import { llevado } from '../../objetivos/orden-de-lista';
import { Peticion } from '../../peticion';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { ofrecerDeshacer } from '../comun/deshacer';
import { EstirarTarjeta, Tirador } from './estirar-tarjeta';
import { MoverTarjeta } from './mover-tarjeta';
import { Tamano, entreLosTres } from './tamanos';

/** Lo que tienen en común la ficha de un calendario y la de una gráfica. */
export interface FichaDeTarjeta extends Tamano {
  nombre: string;
}

export type Guardada<F> = F & { id: number };

/** Una tarjeta: algo ya guardado o, sin número, lo que se está creando. */
export interface Tarjeta<F> {
  id: number | null;
  ficha: F;
  editando: boolean;
}

/** Cómo se leen y se cambian en el núcleo. */
export interface Ordenes<F> {
  listar: () => Promise<Guardada<F>[]>;
  guardar: (id: number | null, ficha: F) => Promise<number>;
  cambiarTamano: (id: number, tamano: Tamano) => Promise<void>;
  ordenar: (ids: number[]) => Promise<void>;
  borrar: (id: number) => Promise<void>;
  recuperar: (id: number) => Promise<void>;
}

interface Entorno<F> {
  ordenes: Ordenes<F>;
  peticion: Peticion;
  sonido: SonidoService;
  /** Deja la página pintada en el momento, para poder medirla. */
  pintar: () => void;
  cuadricula: () => HTMLElement;
  /** Si tiene algo que contar con los filtros puestos. */
  seVe: (una: Guardada<F>) => boolean;
  /** Lo que se dice al borrar una. */
  borrada: string;
}

/**
 * Las tarjetas de una cuadrícula del panel, sean calendarios o gráficas: crearlas, configurarlas,
 * duplicarlas, borrarlas, cambiarlas de sitio y estirarlas.
 */
export class ListaDeTarjetas<F extends FichaDeTarjeta> {
  private readonly textos = TEXTOS.panel;
  private readonly lista = signal<Guardada<F>[] | null>(null);
  /** Vacía hasta que se leen. */
  readonly guardadas = this.lista.asReadonly();
  /** La que se está creando o cambiando, tal como va quedando. */
  private readonly borrador = signal<{ id: number | null; ficha: F } | null>(null);
  readonly creando = computed(() => this.borrador()?.id === null);
  /** Si ya se ha cambiado alguna de sitio o de tamaño. */
  readonly movidas = signal(false);

  /** Las que no tienen nada que contar. La que se cambia se ve siempre. */
  private readonly ocultas = computed(() =>
    (this.lista() ?? []).filter((una) => una.id !== this.borrador()?.id && !this.entorno.seVe(una)),
  );
  /** Dice cuáles no se ven por los filtros. */
  readonly aviso = computed(() => {
    const nombres = this.ocultas().map(({ nombre }) => `«${nombre}»`);
    if (!nombres.length) return null;
    const texto = nombres.length === 1 ? this.textos.oculto : this.textos.ocultos;
    return rellenar(texto, { nombres: nombres.join(', ') });
  });

  readonly tarjetas = computed<Tarjeta<F>[]>(() => {
    const ocultas = this.ocultas();
    const borrador = this.borrador();
    const guardadas = (this.lista() ?? [])
      .filter((una) => !ocultas.includes(una))
      .map((una) => {
        const editando = borrador?.id === una.id;
        return { id: una.id, ficha: editando ? borrador.ficha : una, editando };
      });
    if (borrador?.id !== null) return guardadas;
    return [...guardadas, { id: null, ficha: borrador.ficha, editando: true }];
  });

  /** Cómo estaban antes de coger una, por si no se puede guardar o se deja a medias. */
  private antes: Guardada<F>[] = [];
  private readonly movimiento: MoverTarjeta;
  private readonly tiron: EstirarTarjeta;
  readonly silueta;

  constructor(private readonly entorno: Entorno<F>) {
    const { cuadricula, sonido } = entorno;
    this.movimiento = new MoverTarjeta(cuadricula, {
      alCoger: () => {
        this.recordar();
        sonido.tocar('coger');
      },
      alPasar: (una, otra) => {
        this.llevar(una, otra);
        sonido.tocar('hueco');
      },
      alSoltar: () => {
        sonido.tocar('soltar');
        this.guardarOrden();
      },
      alCancelar: () => this.devolver(),
    });
    this.tiron = new EstirarTarjeta(cuadricula, {
      alCambiar: (id, tamano) => this.medir(id, tamano),
      alSoltar: (id) => this.guardarTamano(id),
      alCancelar: () => this.deslizar(() => this.devolver()),
    });
    this.silueta = this.tiron.silueta;
  }

  async cargar(): Promise<void> {
    this.lista.set(await this.entorno.ordenes.listar());
  }

  /** Suelta lo que se lleve en la mano. Hay que llamarlo al cerrar el apartado. */
  dejar(): void {
    this.movimiento.cancelar();
    this.tiron.cancelar();
  }

  // --- Cambiarlas ---

  crear(ficha: F): void {
    this.borrador.set({ id: null, ficha });
  }

  editar({ id, ficha }: Tarjeta<F>): void {
    this.borrador.set({ id, ficha });
  }

  /** Enseña cómo quedaría, sin guardarlo. */
  probar(ficha: F): void {
    this.borrador.update((borrador) => borrador && { ...borrador, ficha });
  }

  cancelar(): void {
    this.borrador.set(null);
  }

  async guardar(id: number | null, ficha: F): Promise<void> {
    const bien = await this.cambiar(async () => {
      await this.entorno.ordenes.guardar(id, ficha);
    });
    if (bien) this.borrador.set(null);
  }

  duplicar({ ficha }: Tarjeta<F>): void {
    const nombre = rellenar(this.textos.copia, { nombre: ficha.nombre }).slice(0, 120);
    const copia: F & { id?: number } = { ...ficha, nombre };
    delete copia.id;
    void this.cambiar(async () => {
      await this.entorno.ordenes.guardar(null, copia);
    });
  }

  async borrar({ id }: Tarjeta<F>): Promise<void> {
    if (id === null) return;
    const bien = await this.cambiar(() => this.entorno.ordenes.borrar(id));
    if (!bien) return;
    ofrecerDeshacer(this.entorno.borrada, async () => {
      await this.entorno.ordenes.recuperar(id);
      await this.cargar();
    });
  }

  /** Hace un cambio y vuelve a leer la lista. Devuelve si ha ido bien. */
  cambiar(accion: () => Promise<void>): Promise<boolean> {
    return this.entorno.peticion.ejecutar(async () => {
      await accion();
      await this.cargar();
    });
  }

  // --- Moverlas ---

  /** Se coge por la cabecera: por el asa o por donde no haya un botón. */
  coger(suceso: PointerEvent, { id, editando }: Tarjeta<F>): void {
    const donde = suceso.target as Element;
    const boton = donde.closest('button');
    if (id === null || editando || !donde.closest('.fila')) return;
    if (!boton || boton.classList.contains('asa')) this.movimiento.preparar(suceso, id);
  }

  /** La cambia de sitio con la de al lado, de las que se ven. */
  moverConTecla(suceso: KeyboardEvent, { id }: Tarjeta<F>): void {
    const pasos = FLECHAS[suceso.key] as number | undefined;
    if (!pasos || id === null) return;
    suceso.preventDefault();
    const visibles = this.tarjetas().map((tarjeta) => tarjeta.id);
    const otra = visibles[visibles.indexOf(id) + Math.sign(pasos)] ?? null;
    if (otra === null) return;
    const asa = suceso.currentTarget as HTMLElement;
    this.recordar();
    this.deslizar(() => this.llevar(id, otra));
    // Al cambiar de sitio pierde el foco.
    asa.focus();
    this.entorno.sonido.tocar('hueco');
    this.guardarOrden();
  }

  /** Pone una en el sitio de otra. Las que no se ven por los filtros también están en la lista. */
  private llevar(una: number, otra: number): void {
    const lista = this.lista() ?? [];
    const lugar = (id: number) => lista.findIndex((suya) => suya.id === id);
    this.lista.set(llevado(lista, lugar(una), lugar(otra)));
    this.entorno.pintar();
  }

  private guardarOrden(): void {
    const ids = (this.lista() ?? []).map(({ id }) => id);
    if (ids.join() === this.antes.map(({ id }) => id).join()) return;
    void this.guardarColocado(() => this.entorno.ordenes.ordenar(ids));
  }

  // --- Cambiar su tamaño ---

  tirar(suceso: PointerEvent, { id, ficha }: Tarjeta<F>, tirador: Tirador): void {
    if (id === null) return;
    this.recordar();
    this.tiron.empezar(suceso, id, { ancho: ficha.ancho, alto: ficha.alto }, tirador);
  }

  /** Las flechas de los lados cambian el ancho, y las otras, el alto. */
  estirarConTecla(suceso: KeyboardEvent, { id, ficha }: Tarjeta<F>): void {
    const pasos = FLECHAS[suceso.key] as number | undefined;
    if (!pasos || id === null) return;
    suceso.preventDefault();
    const aLoAncho = Math.abs(pasos) === 1;
    const paso = Math.sign(pasos);
    this.recordar();
    this.medir(id, {
      ancho: entreLosTres(ficha.ancho + (aLoAncho ? paso : 0)),
      alto: entreLosTres(ficha.alto + (aLoAncho ? 0 : paso)),
    });
    this.guardarTamano(id);
  }

  private medir(id: number, tamano: Tamano): void {
    this.deslizar(() => {
      this.lista.update(
        (todas) => todas && todas.map((una) => (una.id === id ? { ...una, ...tamano } : una)),
      );
      this.entorno.pintar();
    });
    this.entorno.sonido.tocar('hueco');
  }

  private guardarTamano(id: number): void {
    const suya = (lista: Guardada<F>[]) => lista.find((una) => una.id === id);
    const [ahora, antes] = [suya(this.lista() ?? []), suya(this.antes)];
    if (!ahora || (ahora.ancho === antes?.ancho && ahora.alto === antes.alto)) return;
    void this.guardarColocado(() => this.entorno.ordenes.cambiarTamano(id, ahora));
  }

  private recordar(): void {
    this.antes = this.lista() ?? [];
    this.movidas.set(true);
  }

  private devolver(): void {
    this.lista.set(this.antes);
    this.entorno.pintar();
  }

  private deslizar(cambio: () => void): void {
    deslizar(this.entorno.cuadricula(), cambio);
  }

  /** Guarda cómo han quedado. Ya se ven así: si falla, vuelven a como estaban. */
  private async guardarColocado(accion: () => Promise<void>): Promise<void> {
    const antes = this.antes;
    if (!(await this.entorno.peticion.ejecutar(accion))) this.lista.set(antes);
  }
}
