import { Component, ViewEncapsulation, computed, inject } from '@angular/core';
import { Carga } from '../pizarra/mover';
import { claveDe, panelesDe } from '../pizarra/pizarra';
import { PizarraService } from '../pizarra/pizarra.service';
import { Contenido, Opcion } from '../pizarra/tipos';
import { TEXTOS } from '../textos';
import { Arrastre } from './arrastre';
import { Tablero } from './tablero';

/** Algo de la bandeja, con lo que se mueve al elegirlo. */
interface Ficha {
  clave: string;
  nombre: string;
  carga: Carga;
  /** La sesión, cuando ya está en otro sitio: se trae en vez de repetirse. */
  traer: boolean;
}

/** Todo lo que se puede poner en la pestaña, al pulsarlo o arrastrándolo. Sale al editar. */
@Component({
  selector: 'app-bandeja',
  templateUrl: './bandeja.html',
  styleUrl: './bandeja.css',
  encapsulation: ViewEncapsulation.None,
})
export class Bandeja {
  private readonly servicio = inject(PizarraService);
  private readonly tablero = inject(Tablero);
  protected readonly arrastre = inject(Arrastre);

  protected readonly textos = TEXTOS.pizarra.bandeja;
  protected readonly sesion = computed(() => this.fichas('sesion'));
  protected readonly objetivos = computed(() => this.fichas('objetivo', 'calendario'));
  /** El calendario sale siempre, así que no cuenta. */
  protected readonly sinObjetivos = computed(() => this.objetivos().length < 2);

  private fichas(...tipos: Contenido['tipo'][]): Ficha[] {
    return this.servicio
      .opciones()
      .filter(({ tipo }) => tipos.includes(tipo))
      .map((opcion) => this.fichaDe(opcion));
  }

  private fichaDe({ nombre, ...contenido }: Opcion): Ficha {
    const puesta = contenido.tipo === 'sesion' ? this.sesionPuesta() : undefined;
    return {
      clave: claveDe(contenido as Contenido),
      nombre: nombre ?? this.tablero.nombreDeContenido(contenido as Contenido),
      carga: puesta ? { panel: puesta } : { nuevo: contenido as Contenido },
      traer: !!puesta,
    };
  }

  /** El número del panel de la sesión, si ya está en alguna pestaña. */
  private sesionPuesta(): number | undefined {
    const pagina = this.tablero.paginaSesion();
    return pagina && panelesDe(pagina).find(({ tipo }) => tipo === 'sesion')?.id;
  }

  protected poner({ carga, traer }: Ficha): void {
    const abierta = this.tablero.pagina();
    if (!abierta || (traer && abierta === this.tablero.paginaSesion())) return;
    this.tablero.llevar(carga, { dentro: abierta.id });
  }
}
