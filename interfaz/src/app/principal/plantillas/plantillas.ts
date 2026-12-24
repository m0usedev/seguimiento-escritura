import { Component, OnInit, inject, signal } from '@angular/core';
import { conMillares } from '../../formato';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { CamposOpciones } from '../campos/opciones';
import {
  Aplicacion,
  DatosService,
  Etiqueta,
  FichaPlantilla,
  Plantilla,
  Proyecto,
} from '../datos.service';
import { leerFormulario, leerOpciones, numeroOpcional, opcionesNormales } from '../formularios';

/** Lista de plantillas, con su formulario. */
@Component({
  selector: 'app-plantillas',
  imports: [CamposOpciones],
  templateUrl: './plantillas.html',
})
export class Plantillas implements OnInit {
  private readonly datos = inject(DatosService);

  protected readonly textos = TEXTOS.plantillas;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();

  protected readonly todas = signal<Plantilla[] | null>(null);
  protected readonly proyectos = signal<Proyecto[]>([]);
  protected readonly aplicaciones = signal<Aplicacion[]>([]);
  protected readonly etiquetas = signal<Etiqueta[]>([]);

  /** Lo que se está rellenando. Sin número es una plantilla nueva. */
  protected readonly formulario = signal<{ id: number | null; ficha: FichaPlantilla } | null>(null);
  protected readonly porBorrar = signal<number | null>(null);

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => {
      const [proyectos, aplicaciones, etiquetas] = await Promise.all([
        this.datos.proyectos(),
        this.datos.aplicaciones(),
        this.datos.etiquetas(),
      ]);
      this.proyectos.set(proyectos.filter((proyecto) => !proyecto.archivado));
      this.aplicaciones.set(aplicaciones);
      this.etiquetas.set(etiquetas);
      this.todas.set(await this.datos.plantillas());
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

  protected nueva(): void {
    const todas = this.aplicaciones().map(({ id }) => id);
    const ficha = { nombre: '', proyecto_id: null, ...opcionesNormales(todas) };
    this.formulario.set({ id: null, ficha });
  }

  /** Abre una plantilla nueva con los mismos datos. */
  protected duplicar(plantilla: Plantilla): void {
    const ficha = { ...plantilla, nombre: `${this.textos.copiaDe} ${plantilla.nombre}` };
    this.formulario.set({ id: null, ficha });
  }

  protected guardar(suceso: SubmitEvent, id: number | null): void {
    const campos = leerFormulario(suceso);
    const ficha: FichaPlantilla = {
      nombre: String(campos.get('nombre')),
      proyecto_id: numeroOpcional(campos, 'proyecto'),
      ...leerOpciones(campos),
    };
    void this.cambiar(() => this.datos.guardarPlantilla(id, ficha));
  }

  protected borrar(id: number): void {
    void this.cambiar(() => this.datos.borrarPlantilla(id));
  }

  /** Hace un cambio, vuelve a leer la lista y cierra lo abierto si ha ido bien. */
  private async cambiar(accion: () => Promise<void>): Promise<void> {
    const correcto = await this.peticion.ejecutar(async () => {
      await accion();
      this.todas.set(await this.datos.plantillas());
    });
    if (!correcto) return;
    this.formulario.set(null);
    this.porBorrar.set(null);
  }
}
