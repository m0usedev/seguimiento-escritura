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
import { FichaGrafica } from './graficas/tipos';
import { MoverTarjeta } from './mover-tarjeta';
import { PanelService } from './panel.service';
import { Tamano, entreLosTres } from './tamanos';
import { Clase, CualTarjeta, FichaCalendario } from './tipos';

/** Lo que tienen en común la ficha de un calendario y la de una gráfica. */
export interface FichaDeTarjeta extends Tamano {
  nombre: string;
}

/** Lo que enseña una tarjeta. La clase dice de qué es la ficha. */
export type Contenido =
  { clase: 'calendario'; ficha: FichaCalendario } | { clase: 'grafica'; ficha: FichaGrafica };

/** Una ya guardada. La clave es única entre las dos clases: «calendario-1». */
export type Guardada = Contenido & { id: number; clave: string };

/** Una tarjeta: algo ya guardado o, sin número, lo que se está creando. */
export type Tarjeta = Contenido & { id: number | null; clave: string | null; editando: boolean };

interface Entorno {
  panel: PanelService;
  peticion: Peticion;
  sonido: SonidoService;
  /** Deja la página pintada en el momento, para poder medirla. */
  pintar: () => void;
  cuadricula: () => HTMLElement;
  /** Si tiene algo que contar con los filtros puestos. */
  seVe: (una: Contenido) => boolean;
}

/**
 * Las tarjetas del panel, con los calendarios y las gráficas mezclados: crearlas, configurarlas,
 * duplicarlas, borrarlas, cambiarlas de sitio y estirarlas.
 */
export class ListaDeTarjetas {
  private readonly textos = TEXTOS.panel;
  private readonly lista = signal<Guardada[] | null>(null);
  /** Vacía hasta que se leen. */
  readonly guardadas = this.lista.asReadonly();
  /** La que se está creando o cambiando, tal como va quedando. */
  private readonly borrador = signal<(Contenido & { id: number | null }) | null>(null);
  readonly creando = computed(() => this.borrador()?.id === null);
  /** Si ya se ha cambiado alguna de sitio o de tamaño. */
  readonly movidas = signal(false);

  /** Las que no tienen nada que contar. La que se cambia se ve siempre. */
  private readonly ocultas = computed(() =>
    (this.lista() ?? []).filter((una) => !this.seCambia(una) && !this.entorno.seVe(una)),
  );
  /** Dice cuáles no se ven por los filtros. */
  readonly aviso = computed(() => {
    const nombres = this.ocultas().map(({ ficha }) => `«${ficha.nombre}»`);
    if (!nombres.length) return null;
    const texto = nombres.length === 1 ? this.textos.oculto : this.textos.ocultos;
    return rellenar(texto, { nombres: nombres.join(', ') });
  });

  readonly tarjetas = computed<Tarjeta[]>(() => {
    const ocultas = this.ocultas();
    const borrador = this.borrador();
    const guardadas = (this.lista() ?? [])
      .filter((una) => !ocultas.includes(una))
      .map<Tarjeta>((una) =>
        borrador && this.seCambia(una)
          ? { ...borrador, clave: una.clave, editando: true }
          : { ...una, editando: false },
      );
    if (borrador?.id !== null) return guardadas;
    return [...guardadas, { ...borrador, clave: null, editando: true }];
  });

  /** Cómo estaban antes de coger una, por si no se puede guardar o se deja a medias. */
  private antes: Guardada[] = [];
  private readonly movimiento: MoverTarjeta;
  private readonly tiron: EstirarTarjeta;
  readonly silueta;

  constructor(private readonly entorno: Entorno) {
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
      alCambiar: (clave, tamano) => this.medir(clave, tamano),
      alSoltar: (clave) => this.guardarTamano(clave),
      alCancelar: () => this.deslizar(() => this.devolver()),
    });
    this.silueta = this.tiron.silueta;
  }

  /** Lee las dos clases y las junta en el orden que comparten. */
  async cargar(): Promise<void> {
    const [calendarios, graficas] = await Promise.all([
      this.entorno.panel.calendarios(),
      this.entorno.panel.graficas(),
    ]);
    const todas: { orden: number; una: Guardada }[] = [
      ...calendarios.map(({ id, orden, ...ficha }) => ({
        orden,
        una: { clase: 'calendario' as const, id, clave: claveDe('calendario', id), ficha },
      })),
      ...graficas.map(({ id, orden, ...ficha }) => ({
        orden,
        una: { clase: 'grafica' as const, id, clave: claveDe('grafica', id), ficha },
      })),
    ];
    this.lista.set(todas.sort((a, b) => a.orden - b.orden).map(({ una }) => una));
  }

  /** Suelta lo que se lleve en la mano. Hay que llamarlo al cerrar el apartado. */
  dejar(): void {
    this.movimiento.cancelar();
    this.tiron.cancelar();
  }

  /** Si es la que se está configurando. */
  private seCambia({ clase, id }: Guardada): boolean {
    const borrador = this.borrador();
    return borrador?.clase === clase && borrador.id === id;
  }

  // --- Cambiarlas ---

  crear(contenido: Contenido): void {
    this.borrador.set({ ...contenido, id: null });
  }

  editar(tarjeta: Tarjeta): void {
    this.borrador.set({ ...contenidoDe(tarjeta), id: tarjeta.id });
  }

  /** Enseña cómo quedaría, sin guardarlo. */
  probar(contenido: Contenido): void {
    this.borrador.update((borrador) => borrador && { ...contenido, id: borrador.id });
  }

  cancelar(): void {
    this.borrador.set(null);
  }

  async guardar(id: number | null, contenido: Contenido): Promise<void> {
    if (await this.cambiar(() => this.escribir(id, contenido))) this.borrador.set(null);
  }

  duplicar(tarjeta: Tarjeta): void {
    const nombre = rellenar(this.textos.copia, { nombre: tarjeta.ficha.nombre }).slice(0, 120);
    const copia = contenidoDe(tarjeta);
    copia.ficha = { ...copia.ficha, nombre };
    void this.cambiar(() => this.escribir(null, copia));
  }

  /** Crea una o cambia la que tenga ese número, en la tabla de su clase. */
  private async escribir(id: number | null, contenido: Contenido): Promise<void> {
    const { panel } = this.entorno;
    if (contenido.clase === 'calendario') await panel.guardarCalendario(id, contenido.ficha);
    else await panel.guardarGrafica(id, contenido.ficha);
  }

  async borrar({ clase, id }: Tarjeta): Promise<void> {
    if (id === null) return;
    const cual: CualTarjeta = { clase, id };
    if (!(await this.cambiar(() => this.entorno.panel.borrar(cual)))) return;
    ofrecerDeshacer(this.textos.borradas[clase], async () => {
      await this.entorno.panel.recuperar(cual);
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
  coger(suceso: PointerEvent, { clave, editando }: Tarjeta): void {
    const donde = suceso.target as Element;
    const boton = donde.closest('button');
    if (clave === null || editando || !donde.closest('.fila')) return;
    if (!boton || boton.classList.contains('asa')) this.movimiento.preparar(suceso, clave);
  }

  /** La cambia de sitio con la de al lado, de las que se ven. */
  moverConTecla(suceso: KeyboardEvent, { clave }: Tarjeta): void {
    const pasos = FLECHAS[suceso.key] as number | undefined;
    if (!pasos || clave === null) return;
    suceso.preventDefault();
    const visibles = this.tarjetas().map((tarjeta) => tarjeta.clave);
    const otra = visibles[visibles.indexOf(clave) + Math.sign(pasos)] ?? null;
    if (otra === null) return;
    const asa = suceso.currentTarget as HTMLElement;
    this.recordar();
    this.deslizar(() => this.llevar(clave, otra));
    // Al cambiar de sitio pierde el foco.
    asa.focus();
    this.entorno.sonido.tocar('hueco');
    this.guardarOrden();
  }

  /** Pone una en el sitio de otra. Las que no se ven por los filtros también están en la lista. */
  private llevar(una: string, otra: string): void {
    const lista = this.lista() ?? [];
    const lugar = (clave: string) => lista.findIndex((suya) => suya.clave === clave);
    this.lista.set(llevado(lista, lugar(una), lugar(otra)));
    this.entorno.pintar();
  }

  private guardarOrden(): void {
    const lista = this.lista() ?? [];
    const claves = (todas: Guardada[]) => todas.map(({ clave }) => clave).join();
    if (claves(lista) === claves(this.antes)) return;
    const cuales = lista.map(({ clase, id }) => ({ clase, id }));
    void this.guardarColocado(() => this.entorno.panel.ordenar(cuales));
  }

  // --- Cambiar su tamaño ---

  tirar(suceso: PointerEvent, { clave, ficha }: Tarjeta, tirador: Tirador): void {
    if (clave === null) return;
    this.recordar();
    this.tiron.empezar(suceso, clave, { ancho: ficha.ancho, alto: ficha.alto }, tirador);
  }

  /** Las flechas de los lados cambian el ancho, y las otras, el alto. */
  estirarConTecla(suceso: KeyboardEvent, { clave, ficha }: Tarjeta): void {
    const pasos = FLECHAS[suceso.key] as number | undefined;
    if (!pasos || clave === null) return;
    suceso.preventDefault();
    const aLoAncho = Math.abs(pasos) === 1;
    const paso = Math.sign(pasos);
    this.recordar();
    this.medir(clave, {
      ancho: entreLosTres(ficha.ancho + (aLoAncho ? paso : 0)),
      alto: entreLosTres(ficha.alto + (aLoAncho ? 0 : paso)),
    });
    this.guardarTamano(clave);
  }

  private medir(clave: string, tamano: Tamano): void {
    this.deslizar(() => {
      this.lista.update(
        (todas) =>
          todas && todas.map((una) => (una.clave === clave ? conTamano(una, tamano) : una)),
      );
      this.entorno.pintar();
    });
    this.entorno.sonido.tocar('hueco');
  }

  private guardarTamano(clave: string): void {
    const suya = (lista: Guardada[]) => lista.find((una) => una.clave === clave);
    const [ahora, antes] = [suya(this.lista() ?? []), suya(this.antes)];
    if (!ahora) return;
    const { ancho, alto } = ahora.ficha;
    if (ancho === antes?.ficha.ancho && alto === antes.ficha.alto) return;
    const cual = { clase: ahora.clase, id: ahora.id };
    void this.guardarColocado(() => this.entorno.panel.cambiarTamano(cual, { ancho, alto }));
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

function claveDe(clase: Clase, id: number): string {
  return `${clase}-${id}`;
}

/** Solo la clase y la ficha. Se separan por clases para que TypeScript sepa que van juntas. */
function contenidoDe(tarjeta: Contenido): Contenido {
  return tarjeta.clase === 'calendario'
    ? { clase: tarjeta.clase, ficha: tarjeta.ficha }
    : { clase: tarjeta.clase, ficha: tarjeta.ficha };
}

function conTamano(una: Guardada, tamano: Tamano): Guardada {
  return una.clase === 'calendario'
    ? { ...una, ficha: { ...una.ficha, ...tamano } }
    : { ...una, ficha: { ...una.ficha, ...tamano } };
}
