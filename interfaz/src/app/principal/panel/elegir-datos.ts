import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { rellenar } from '../../formato';
import { OrdenDeLista, llevado } from '../../objetivos/orden-de-lista';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Campo, Proyecto } from '../datos.service';
import { DATOS } from './resumir';
import { Dato, DatoDeTramo } from './tipos';

/** Cómo empieza en el formulario el nombre de la casilla de un dato, y el de un campo propio. */
const DATO = 'dato_';
const CAMPO = 'campo_';

interface Opcion {
  /** El nombre de su casilla. */
  casilla: string;
  nombre: string;
}

/**
 * Qué datos se enseñan junto a algo del panel, y en qué orden: si no caben todos, salen los
 * primeros. Arriba van los elegidos, que se ordenan por el asa o con las flechas, y debajo los
 * demás. Va dentro de un formulario, y lo marcado se lee con `leerDatos`. Sirve igual para
 * cualquier cosa que los enseñe.
 */
@Component({
  selector: 'app-elegir-datos',
  templateUrl: './elegir-datos.html',
  styleUrls: ['../../objetivos/elegir-objetivos.css', './elegir-datos.css'],
})
export class ElegirDatos implements OnInit {
  /** Los que están elegidos al abrirlo. Después mandan los cambios. */
  readonly elegidos = input.required<readonly DatoDeTramo[]>();
  readonly campos = input.required<readonly Campo[]>();
  readonly proyectos = input.required<readonly Proyecto[]>();
  /** Han cambiado de orden. Marcar uno ya lo nota el formulario. */
  readonly ordenado = output();

  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly inyector = inject(Injector);

  protected readonly textos = TEXTOS.panel.datos;
  protected readonly textosDeLista = TEXTOS.elegirObjetivos;
  /** Las casillas elegidas, en su orden. */
  private readonly marcadas = signal<readonly string[]>([]);
  /** Lo que lee el lector de pantalla al mover uno con el teclado. */
  protected readonly anuncio = signal('');

  /** Todo lo que se puede elegir. Los campos propios llevan el proyecto del que son. */
  private readonly opciones = computed<Opcion[]>(() => [
    ...DATOS.map((dato) => ({ casilla: DATO + dato, nombre: this.textos.nombres[dato] })),
    ...this.campos().map(({ id, nombre, proyecto_id }) => {
      const proyecto = this.proyectos().find((uno) => uno.id === proyecto_id);
      return {
        casilla: DATO + CAMPO + id,
        nombre: proyecto ? `${nombre} · ${proyecto.nombre}` : nombre,
      };
    }),
  ]);
  protected readonly puestas = computed(() =>
    this.marcadas()
      .map((casilla) => this.opciones().find((una) => una.casilla === casilla))
      .filter((una) => una !== undefined),
  );
  protected readonly libres = computed(() =>
    this.opciones().filter(({ casilla }) => !this.marcadas().includes(casilla)),
  );

  protected readonly orden = new OrdenDeLista({
    elemento: this.elemento,
    sonido: inject(SonidoService),
    inyector: this.inyector,
    cuantas: () => this.puestas().length,
    llevar: (desde, hasta) => {
      const casillas = this.puestas().map(({ casilla }) => casilla);
      this.orden.deslizar(() => this.marcadas.set(llevado(casillas, desde, hasta)));
      this.ordenado.emit();
    },
  });

  ngOnInit(): void {
    this.marcadas.set(
      this.elegidos().map(({ dato, campo }) => DATO + (campo === null ? dato : CAMPO + campo)),
    );
  }

  /** Lo pone el último de los elegidos o, si ya estaba, lo quita. */
  protected marcar({ casilla }: Opcion): void {
    const otras = this.marcadas().filter((una) => una !== casilla);
    const estaba = otras.length < this.marcadas().length;
    this.orden.deslizar(() => this.marcadas.set(estaba ? otras : [...otras, casilla]));
    // La casilla pasa de una lista a la otra, así que es otra: el foco va con ella.
    const enfocar = () =>
      this.elemento
        .querySelector<HTMLElement>(`[name="${casilla}"]`)
        ?.focus({ preventScroll: true });
    afterNextRender(enfocar, { injector: this.inyector });
  }

  protected conTecla(suceso: KeyboardEvent, desde: number): void {
    const { nombre } = this.puestas()[desde];
    const hasta = this.orden.conTecla(suceso, desde);
    if (hasta === null) return;
    const datos = { nombre, puesto: hasta + 1, total: this.puestas().length };
    this.anuncio.set(rellenar(this.textosDeLista.movido, datos));
  }

  protected nombreDelAsa({ nombre }: Opcion): string {
    return rellenar(this.textosDeLista.mover, { nombre });
  }
}

/**
 * Los datos marcados en un formulario, en el orden en el que están en la página. Los de un campo
 * que está en la papelera no se pueden ver ni quitar: se quedan detrás, tal como estaban en
 * `antes`.
 */
export function leerDatos(
  formulario: FormData,
  campos: readonly Campo[],
  antes: readonly DatoDeTramo[],
): DatoDeTramo[] {
  const marcados = [...formulario.keys()]
    .filter((casilla) => casilla.startsWith(DATO))
    .map((casilla) => casilla.slice(DATO.length))
    .map((cual): DatoDeTramo => {
      const esCampo = cual.startsWith(CAMPO);
      return esCampo
        ? { dato: 'campo', campo: Number(cual.slice(CAMPO.length)) }
        : { dato: cual as Dato, campo: null };
    });
  const perdidos = antes.filter(
    ({ campo }) => campo !== null && !campos.some(({ id }) => id === campo),
  );
  return [...marcados, ...perdidos];
}
