import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, input, output, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Recolocar } from '../../movimiento/recolocar';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { BorradoService } from '../borrado.service';
import { Fallo } from '../comun/fallo';
import { Campo, DatosService, FichaCampo } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { leerFormulario, marcadas } from '../formularios';
import { SelectorEtiquetas } from '../selector-etiquetas/selector-etiquetas';

/** Crea, cambia y borra los campos propios de un proyecto. */
@Component({
  selector: 'app-campos-propios',
  imports: [
    Fallo,
    HlmButtonImports,
    HlmInputImports,
    NgTemplateOutlet,
    Recolocar,
    SelectorEtiquetas,
  ],
  templateUrl: './campos-propios.html',
  styles: `
    .filas {
      margin: 8px 0 12px;
    }
    .filas > li {
      margin: 0;
      padding: 8px 0;
      border-bottom: 1px solid var(--border);
    }
  `,
})
export class CamposPropios {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly etiquetas = inject(EtiquetasService).todas;

  readonly proyecto = input.required<number>();
  /** Los de ese proyecto. */
  readonly campos = input.required<readonly Campo[]>();
  /** Vuelve a leer los campos, que cambian también los totales del proyecto. */
  readonly releer = input.required<() => Promise<void>>();
  readonly cerrar = output();

  protected readonly textos = TEXTOS.camposPropios;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();
  protected readonly editando = signal<number | null>(null);
  /** Las del formulario de crear. Una lista nueva lo vacía. */
  protected readonly deNuevo = signal<number[]>([]);

  /** «Con borrador-1, borrador-2» o «Siempre». */
  protected cuandoSale(campo: Campo): string {
    const nombres = this.etiquetas()
      .filter(({ id }) => campo.etiquetas.includes(id))
      .map(({ nombre }) => nombre);
    return nombres.length ? `${this.textos.con} ${nombres.join(', ')}` : this.textos.siempre;
  }

  protected async crear(suceso: SubmitEvent): Promise<void> {
    const formulario = suceso.target as HTMLFormElement;
    const ficha = leerFicha(suceso);
    const correcto = await this.cambiar(() => this.datos.crearCampo(this.proyecto(), ficha));
    if (!correcto) return;
    formulario.reset();
    this.deNuevo.set([]);
  }

  protected async editar(suceso: SubmitEvent, id: number): Promise<void> {
    const ficha = leerFicha(suceso);
    if (await this.cambiar(() => this.datos.editarCampo(id, ficha))) this.editando.set(null);
  }

  protected borrar(id: number): void {
    void this.peticion.ejecutar(() => this.borrado.borrar('campo', id, this.releer()));
  }

  /** Hace un cambio y vuelve a leer los campos. Dice si ha ido bien. */
  private cambiar(accion: () => Promise<void>): Promise<boolean> {
    return this.peticion.ejecutar(async () => {
      await accion();
      await this.releer()();
    });
  }
}

function leerFicha(suceso: SubmitEvent): FichaCampo {
  const campos = leerFormulario(suceso);
  return { nombre: String(campos.get('nombre')), etiquetas: marcadas(campos, 'etiquetas') };
}
