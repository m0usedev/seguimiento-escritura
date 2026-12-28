import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { sinTildes } from '../../formato';
import { Recolocar } from '../../movimiento/recolocar';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { Etiqueta, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { leerFormulario, numeroOpcional } from '../formularios';

/** Las etiquetas que salen en el mismo sitio. */
interface Grupo {
  /** Vacío: las generales. */
  proyecto: number | null;
  nombre: string;
  etiquetas: Etiqueta[];
}

/** Busca, crea, cambia y borra etiquetas, tanto generales como de un proyecto. */
@Component({
  selector: 'app-etiquetas',
  imports: [Fallo, HlmButtonImports, HlmInputImports, NgTemplateOutlet, Recolocar],
  templateUrl: './etiquetas.html',
  styles: `
    .filas > li {
      margin: 0;
      padding: 8px 0;
      border-bottom: 1px solid var(--border);
    }
  `,
})
export class Etiquetas {
  protected readonly almacen = inject(EtiquetasService);

  /** Todos los proyectos, también los archivados. */
  readonly proyectos = input.required<readonly Proyecto[]>();

  protected readonly textos = TEXTOS.etiquetas;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();
  protected readonly buscado = signal('');
  protected readonly editando = signal<number | null>(null);

  /** Primero las generales y después las de cada proyecto. Un grupo vacío no sale. */
  protected readonly grupos = computed<Grupo[]>(() => {
    const buscado = sinTildes(this.buscado().trim());
    const encontradas = this.almacen
      .todas()
      .filter(({ nombre }) => sinTildes(nombre).includes(buscado));
    const sitios = [
      { proyecto: null, nombre: this.textos.generales },
      ...this.proyectos().map(({ id, nombre }) => ({ proyecto: id, nombre })),
    ];
    return sitios
      .map((sitio) => ({
        ...sitio,
        etiquetas: encontradas.filter(({ proyecto_id }) => proyecto_id === sitio.proyecto),
      }))
      .filter(({ etiquetas }) => etiquetas.length);
  });

  protected borrar(id: number): void {
    void this.peticion.ejecutar(() => this.almacen.borrar(id));
  }

  protected async crear(suceso: SubmitEvent): Promise<void> {
    const formulario = suceso.target as HTMLFormElement;
    const { nombre, proyecto } = leerFicha(suceso);
    const correcto = await this.peticion.ejecutar(async () => {
      await this.almacen.crear(nombre, proyecto);
    });
    if (correcto) formulario.reset();
  }

  protected async editar(suceso: SubmitEvent, id: number): Promise<void> {
    const { nombre, proyecto } = leerFicha(suceso);
    if (await this.peticion.ejecutar(() => this.almacen.editar(id, nombre, proyecto))) {
      this.editando.set(null);
    }
  }
}

function leerFicha(suceso: SubmitEvent): { nombre: string; proyecto: number | null } {
  const campos = leerFormulario(suceso);
  return { nombre: String(campos.get('etiqueta')), proyecto: numeroOpcional(campos, 'proyecto') };
}
