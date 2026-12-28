import { Component, computed, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { Recolocar } from '../../movimiento/recolocar';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Aplicacion, DatosService, FichaPlantilla, Plantilla, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { opcionesNormales } from '../formularios';
import { cambiosEntre, metasDe, PlantillasService } from '../plantillas.service';
import { AplicarCambios, Pregunta } from './aplicar-cambios';
import { FormularioPlantilla, Rellenada } from './formulario-plantilla';

/** Lo que está abierto en el formulario. Sin número es una plantilla nueva. */
interface Abierta {
  id: number | null;
  ficha: FichaPlantilla;
}

/** Lo rellenado, a la espera de saber si se lleva a los proyectos. */
interface PorAplicar {
  id: number;
  ficha: FichaPlantilla;
  proyectos: number[];
  pregunta: Pregunta;
}

/**
 * Las plantillas generales, con su formulario. Son el modelo: cada proyecto usa su copia, que
 * se cambia en la ficha del proyecto.
 */
@Component({
  selector: 'app-plantillas',
  imports: [AplicarCambios, Cargando, Fallo, FormularioPlantilla, HlmButtonImports, Recolocar],
  templateUrl: './plantillas.html',
})
export class Plantillas {
  private readonly datos = inject(DatosService);
  private readonly almacen = inject(PlantillasService);
  private readonly etiquetas = inject(EtiquetasService);

  protected readonly textos = TEXTOS.plantillas;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();

  protected readonly generales = this.almacen.generales;
  private readonly proyectos = signal<Proyecto[]>([]);
  protected readonly activos = computed(() => this.proyectos().filter((p) => !p.archivado));
  protected readonly aplicaciones = signal<Aplicacion[]>([]);
  protected readonly formulario = signal<Abierta | null>(null);
  protected readonly porAplicar = signal<PorAplicar | null>(null);

  constructor() {
    void this.peticion.ejecutar(async () => {
      const [proyectos, aplicaciones] = await Promise.all([
        this.datos.proyectos(),
        this.datos.aplicaciones(),
        this.etiquetas.cargar(),
        this.almacen.cargar(),
      ]);
      this.proyectos.set(proyectos);
      this.aplicaciones.set(aplicaciones);
    });
  }

  /** Resume una plantilla en una línea: sus metas y en cuántos proyectos está. */
  protected resumen(plantilla: Plantilla): string {
    const cuantos = this.queLaTienen(plantilla.id).length;
    const donde =
      cuantos === 0
        ? this.textos.enNinguno
        : cuantos === 1
          ? this.textos.enUno
          : this.textos.enVarios.replace('{cuantos}', String(cuantos));
    return `${metasDe(plantilla)} · ${donde}`;
  }

  /** Los proyectos que tienen una copia de esa general. */
  private queLaTienen(general: number): Proyecto[] {
    const copias = this.almacen.copiasDe(general);
    return this.proyectos().filter(({ id }) => copias.some((copia) => copia.proyecto_id === id));
  }

  protected nueva(): void {
    const todas = this.aplicaciones().map(({ id }) => id);
    const ficha = { nombre: '', proyecto_id: null, ...opcionesNormales(todas) };
    this.formulario.set({ id: null, ficha });
  }

  protected borrar(id: number): void {
    void this.peticion.ejecutar(() => this.almacen.borrar(id));
  }

  /** Abre una plantilla nueva con los mismos datos. */
  protected duplicar(plantilla: Plantilla): void {
    const ficha = { ...plantilla, nombre: `${this.textos.copiaDe} ${plantilla.nombre}` };
    this.formulario.set({ id: null, ficha });
  }

  /** Guarda lo rellenado. Si algún proyecto ya tiene la plantilla, antes pregunta. */
  protected alEnviar({ ficha, proyectos }: Rellenada): void {
    const abierta = this.formulario();
    if (!abierta) return;
    if (abierta.id === null) {
      void this.guardar(null, ficha, proyectos);
      return;
    }
    const cambios = cambiosEntre(abierta.ficha, ficha);
    const conCopia = this.queLaTienen(abierta.id);
    if (!cambios.length || !conCopia.length) {
      void this.guardar(abierta.id, ficha, []);
      return;
    }
    this.porAplicar.set({
      id: abierta.id,
      ficha,
      proyectos: conCopia.map(({ id }) => id),
      pregunta: {
        nombre: abierta.ficha.nombre,
        cambios,
        proyectos: conCopia.map(({ nombre }) => nombre),
      },
    });
  }

  protected responder(aplicar: boolean): void {
    const pendiente = this.porAplicar();
    if (!pendiente) return;
    this.porAplicar.set(null);
    void this.guardar(pendiente.id, pendiente.ficha, aplicar ? pendiente.proyectos : []);
  }

  private async guardar(id: number | null, ficha: FichaPlantilla, proyectos: number[]) {
    if (await this.peticion.ejecutar(() => this.almacen.guardarGeneral(id, ficha, proyectos))) {
      this.formulario.set(null);
    }
  }
}
