import { Component, OnInit, effect, inject, linkedSignal, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares } from '../../formato';
import { Recolocar } from '../../movimiento/recolocar';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { CamposOpciones } from '../campos/opciones';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Aplicacion, DatosService, FichaPlantilla, Plantilla, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { leerFormulario, leerOpciones, numeroOpcional, opcionesNormales } from '../formularios';
import { PlantillasService } from '../plantillas.service';

/** Lista de plantillas, con su formulario. */
@Component({
  selector: 'app-plantillas',
  imports: [CamposOpciones, Cargando, Fallo, HlmButtonImports, HlmInputImports, Recolocar],
  templateUrl: './plantillas.html',
})
export class Plantillas implements OnInit {
  private readonly datos = inject(DatosService);
  private readonly almacen = inject(PlantillasService);
  private readonly etiquetas = inject(EtiquetasService);

  protected readonly textos = TEXTOS.plantillas;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();

  protected readonly todas = this.almacen.todas;
  protected readonly proyectos = signal<Proyecto[]>([]);
  protected readonly aplicaciones = signal<Aplicacion[]>([]);

  /** Lo que se está rellenando. Sin número es una plantilla nueva. */
  protected readonly formulario = signal<{ id: number | null; ficha: FichaPlantilla } | null>(null);

  /** El proyecto elegido en el formulario, que decide qué etiquetas se ofrecen. */
  protected readonly proyecto = linkedSignal(() => this.formulario()?.ficha.proyecto_id ?? null);

  /** Si ya está todo lo que necesita el formulario. */
  private readonly listo = signal(false);

  constructor() {
    // Abre la plantilla que se ha pedido desde el widget, en cuanto se han leído los datos.
    effect(() => {
      const id = this.almacen.porEditar();
      if (id === null || !this.listo()) return;
      this.almacen.porEditar.set(null);
      const plantilla = this.todas()?.find((una) => una.id === id);
      if (plantilla) this.formulario.set({ id, ficha: plantilla });
    });
  }

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => {
      const [proyectos, aplicaciones] = await Promise.all([
        this.datos.proyectos(),
        this.datos.aplicaciones(),
        this.etiquetas.cargar(),
      ]);
      this.proyectos.set(proyectos.filter((proyecto) => !proyecto.archivado));
      this.aplicaciones.set(aplicaciones);
      await this.almacen.cargar();
      this.listo.set(true);
    });
  }

  /** Resume una plantilla en una línea: proyecto y metas. */
  protected resumen(plantilla: Plantilla): string {
    const proyecto = this.proyectos().find(({ id }) => id === plantilla.proyecto_id);
    const metas = [];
    if (plantilla.meta_minutos) metas.push(`${conMillares(plantilla.meta_minutos)} min`);
    if (plantilla.meta_palabras) {
      metas.push(`${conMillares(plantilla.meta_palabras)} ${this.comun.palabras}`);
    }
    return [
      proyecto?.nombre ?? this.textos.ultimoProyecto,
      metas.join(' · ') || this.textos.sinMetas,
    ].join(' · ');
  }

  protected cambiarProyecto(suceso: Event): void {
    const valor = (suceso.target as HTMLSelectElement).value;
    this.proyecto.set(valor ? Number(valor) : null);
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

  /** Crea la plantilla o, si se indica cuál, guarda sus cambios. */
  protected async guardar(suceso: SubmitEvent, id: number | null): Promise<void> {
    const campos = leerFormulario(suceso);
    const ficha: FichaPlantilla = {
      nombre: String(campos.get('nombre')),
      proyecto_id: numeroOpcional(campos, 'proyecto'),
      ...leerOpciones(campos),
    };
    if (await this.peticion.ejecutar(() => this.almacen.guardar(id, ficha))) {
      this.formulario.set(null);
    }
  }
}
