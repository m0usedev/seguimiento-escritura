import { ElementRef, Injectable, inject, signal } from '@angular/core';
import { rellenar } from '../formato';
import { Carga, Destino, Lado, grupoDe, ordenarPaginas } from '../pizarra/mover';
import { visiblesDe } from '../pizarra/pizarra';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';
import { Tablero } from './tablero';

/** Lo que se puede arrastrar: algo de la pizarra o una pestaña. */
export type Arrastrado = Carga | { pagina: number };

interface Caja {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Lo que pasaría al soltar en un punto. Sin `hacer`, nada. */
interface Parada {
  texto: string;
  hacer?: () => void;
  /** Dónde se dibuja la raya que dice en qué hueco entra. */
  raya?: Caja;
  /** El número de la pestaña o del grupo que se señala. La pestaña nueva es `mas`. */
  senala?: number | 'mas';
}

interface Viaje extends Parada {
  que: Arrastrado;
  nombre: string;
  x: number;
  y: number;
}

/** Lo que hay que mover el ratón para que no sea una pulsación. */
const MINIMO = 5;
/** Lo que mide el borde de un grupo, por el que se entra al lado sin juntarse. */
const BORDE = 32;
const PARTE_DEL_BORDE = 0.22;
/** Cuánto hay que esperar sobre una pestaña para que se abra. */
const ESPERA = 600;
/** Cerca del borde de arriba o del de abajo, la pizarra se desplaza. */
const ORILLA = 24;

/**
 * Lleva con el ratón grupos, paneles y pestañas. Mientras tanto dice, con palabras y con una
 * raya, lo que pasará al soltar. Con Escape todo se queda como estaba.
 */
@Injectable()
export class Arrastre {
  private readonly tablero = inject(Tablero);
  private readonly sonido = inject(SonidoService);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly viaje = signal<Viaje | null>(null);
  private espera: { pagina: number; reloj: ReturnType<typeof setTimeout> } | null = null;

  /** Si es lo que se está llevando. */
  lleva(que: Arrastrado): boolean {
    const viaje = this.viaje();
    return !!viaje && JSON.stringify(viaje.que) === JSON.stringify(que);
  }

  /**
   * Empieza al pulsar. Se escucha en la ventana, porque al abrirse otra pestaña desaparece el
   * asa de la que se tira.
   */
  coger(suceso: PointerEvent, que: Arrastrado, nombre: string): void {
    if (suceso.button !== 0) return;
    const escuchas = new AbortController();
    const { signal: dejar } = escuchas;
    const acabar = (soltar: boolean) => {
      escuchas.abort();
      this.acabar(soltar);
    };
    const mover = (ahora: PointerEvent) => {
      const lejos = Math.hypot(ahora.clientX - suceso.clientX, ahora.clientY - suceso.clientY);
      if (!this.viaje()) {
        if (lejos < MINIMO) return;
        this.sonido.tocar('coger');
      }
      this.mover(que, nombre, ahora.clientX, ahora.clientY);
    };
    addEventListener('pointermove', mover, { signal: dejar });
    addEventListener('pointerup', () => acabar(true), { signal: dejar });
    addEventListener('pointercancel', () => acabar(false), { signal: dejar });
    addEventListener('keydown', ({ key }) => key === 'Escape' && acabar(false), { signal: dejar });
  }

  private mover(que: Arrastrado, nombre: string, x: number, y: number): void {
    this.desplazar(y);
    const parada = 'pagina' in que ? this.paradaDePagina(que.pagina, x, y) : this.parada(que, x, y);
    const antes = this.viaje();
    if (parada.hacer && antes && antes.texto !== parada.texto) this.sonido.tocar('hueco');
    this.viaje.set({ ...parada, que, nombre, x, y });
  }

  private acabar(soltar: boolean): void {
    const viaje = this.viaje();
    this.dejarDeEsperar();
    this.viaje.set(null);
    if (!viaje) return;
    // Soltar encima de lo mismo no es pulsarlo
    const tragar = (clic: Event) => clic.stopPropagation();
    addEventListener('click', tragar, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', tragar, { capture: true }));
    if (!soltar) return;
    this.sonido.tocar('soltar');
    viaje.hacer?.();
  }

  private desplazar(y: number): void {
    const cuerpo = this.raiz.querySelector('.cuerpo');
    if (!cuerpo) return;
    const { top, bottom } = cuerpo.getBoundingClientRect();
    if (y < top + ORILLA) cuerpo.scrollTop -= 10;
    else if (y > bottom - ORILLA) cuerpo.scrollTop += 10;
  }

  // --- Qué pasará al soltar ---

  private parada(carga: Carga, x: number, y: number): Parada {
    const textos = TEXTOS.pizarra.soltar;
    const ir = (destino: Destino) => () => this.tablero.llevar(carga, destino);
    const pestana = this.pestanaEn(x, y);
    if (pestana) return this.paradaEnPestana(pestana, ir);
    this.dejarDeEsperar();
    const abierta = this.tablero.pagina();
    const grupos = [...this.raiz.querySelectorAll<HTMLElement>('.grupo')];
    if (!abierta) return { texto: textos.quieto };
    if (!grupos.length) {
      const texto = rellenar(textos.pestana, { nombre: abierta.nombre });
      return { texto, hacer: ir({ dentro: abierta.id }) };
    }
    const cerca = grupos.reduce((mejor, uno) =>
      distancia(uno.getBoundingClientRect(), x, y) < distancia(mejor.getBoundingClientRect(), x, y)
        ? uno
        : mejor,
    );
    const id = Number(cerca.dataset['grupo']);
    if ('grupo' in carga && carga.grupo === id) return { texto: textos.quieto };
    const lado = bordeEn(cerca.getBoundingClientRect(), x, y);
    if (!lado) return this.paradaDentro(carga, cerca, id, x, y);
    return {
      texto: rellenar(textos.alLado, { lado: TEXTOS.pizarra.lados[lado] }),
      hacer: ir({ lado, de: id }),
      raya: rayaAlLado(cerca, lado),
    };
  }

  /** Se junta con un grupo, o cambia de orden si ya era suyo. */
  private paradaDentro(carga: Carga, caja: HTMLElement, id: number, x: number, y: number): Parada {
    const textos = TEXTOS.pizarra.soltar;
    const pizarra = this.tablero.pizarra();
    const grupo = pizarra && grupoDe(pizarra, { grupo: id });
    if (!grupo) return { texto: textos.quieto };
    const paneles = visiblesDe(grupo);
    const sitios = [...caja.querySelectorAll('.panel')].map((uno) => uno.getBoundingClientRect());
    // Con un panel suelto, el lado por el que se suelta dice si irán en fila o apilados
    const [uno] = sitios;
    const deLado = Math.abs((x - uno.left) / uno.width - 0.5);
    const deAlto = Math.abs((y - uno.top) / uno.height - 0.5);
    const enFila = paneles.length > 1 ? grupo.en_fila : deLado > deAlto;
    const delante = sitios.findIndex((sitio) =>
      enFila
        ? y < sitio.bottom && x < sitio.left + sitio.width / 2
        : y < sitio.top + sitio.height / 2,
    );
    const junto = sitios[delante] ?? sitios[sitios.length - 1];
    const raya = enFila
      ? {
          left: delante < 0 ? junto.right : junto.left - 4,
          top: junto.top,
          width: 4,
          height: junto.height,
        }
      : {
          left: junto.left,
          top: delante < 0 ? junto.bottom : junto.top - 4,
          width: junto.width,
          height: 4,
        };
    const propio = 'panel' in carga && paneles.some((panel) => panel.id === carga.panel);
    let antesDe = paneles[delante]?.id;
    if (propio && antesDe === carga.panel) antesDe = paneles[delante + 1]?.id;
    return {
      texto: propio
        ? textos.orden
        : rellenar(textos.juntar, { nombre: this.tablero.nombreDeLoSuelto(grupo) }),
      hacer: () => this.tablero.llevar(carga, { junto: id, antesDe, enFila }),
      raya,
      senala: id,
    };
  }

  /** Sobre una pestaña entra al final. Si se espera encima, se abre para elegir el sitio. */
  private paradaEnPestana(pestana: HTMLElement, ir: (destino: Destino) => () => void): Parada {
    const textos = TEXTOS.pizarra.soltar;
    const pagina = this.tablero
      .paginas()
      .find(({ id }) => id === Number(pestana.dataset['pagina']));
    if (!pagina) {
      this.dejarDeEsperar();
      const nombre = rellenar(TEXTOS.pizarra.pestanaNueva, {
        numero: this.tablero.paginas().length + 1,
      });
      return { texto: textos.nueva, hacer: ir({ paginaNueva: nombre }), senala: 'mas' };
    }
    if (pagina === this.tablero.pagina()) this.dejarDeEsperar();
    else this.esperar(pagina.id);
    return {
      texto: rellenar(textos.pestana, { nombre: pagina.nombre }),
      hacer: ir({ dentro: pagina.id }),
      senala: pagina.id,
    };
  }

  /** Una pestaña solo se puede llevar a otro puesto entre las demás. */
  private paradaDePagina(pagina: number, x: number, y: number): Parada {
    const textos = TEXTOS.pizarra.soltar;
    const pestana = this.pestanaEn(x, y);
    const pizarra = this.tablero.pizarra();
    const sobre = Number(pestana?.dataset['pagina']);
    if (!pestana || !sobre || sobre === pagina || !pizarra) return { texto: textos.quieto };
    const { left, top, right, width, height } = pestana.getBoundingClientRect();
    const despues = x > left + width / 2;
    const puesto = pizarra.paginas.findIndex(({ id }) => id === sobre) + (despues ? 1 : 0);
    const antesDe = pizarra.paginas[puesto]?.id;
    return {
      texto: textos.orden,
      hacer: () => this.tablero.cambiar(ordenarPaginas(pizarra, pagina, antesDe)),
      raya: { left: despues ? right : left - 4, top, width: 4, height },
    };
  }

  private pestanaEn(x: number, y: number): HTMLElement | undefined {
    const pestanas = [...this.raiz.querySelectorAll<HTMLElement>('nav button')];
    return pestanas.find((una) => distancia(una.getBoundingClientRect(), x, y) === 0);
  }

  private esperar(pagina: number): void {
    if (this.espera?.pagina === pagina) return;
    this.dejarDeEsperar();
    this.espera = { pagina, reloj: setTimeout(() => this.tablero.abrir(pagina), ESPERA) };
  }

  private dejarDeEsperar(): void {
    clearTimeout(this.espera?.reloj);
    this.espera = null;
  }
}

/** Lo lejos que está un punto de una caja. Dentro es cero. */
function distancia({ left, right, top, bottom }: DOMRect, x: number, y: number): number {
  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
}

/** El borde de la caja en el que está un punto, o nada si está en medio. Fuera también es borde. */
export function bordeEn(caja: DOMRect, x: number, y: number): Lado | null {
  const distancias: [Lado, number][] = [
    ['izquierda', x - caja.left],
    ['derecha', caja.right - x],
    ['arriba', y - caja.top],
    ['abajo', caja.bottom - y],
  ];
  const [lado, cerca] = distancias.reduce((mejor, uno) => (uno[1] < mejor[1] ? uno : mejor));
  const largo = lado === 'izquierda' || lado === 'derecha' ? caja.width : caja.height;
  return cerca < Math.min(BORDE, largo * PARTE_DEL_BORDE) ? lado : null;
}

/** La raya del hueco: a los lados ocupa toda la columna, porque estrena otra. */
function rayaAlLado(grupo: HTMLElement, lado: Lado): Caja {
  const caja = grupo.getBoundingClientRect();
  const columna = (grupo.closest('.columna') ?? grupo).getBoundingClientRect();
  if (lado === 'arriba' || lado === 'abajo') {
    const top = lado === 'arriba' ? caja.top - 9 : caja.bottom + 5;
    return { left: caja.left, top, width: caja.width, height: 4 };
  }
  const left = lado === 'izquierda' ? columna.left - 8 : columna.right + 4;
  return { left, top: columna.top, width: 4, height: columna.height };
}
