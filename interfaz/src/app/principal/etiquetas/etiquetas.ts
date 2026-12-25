import { Component, OnInit, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Recolocar } from '../../movimiento/recolocar';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { EtiquetasService } from '../etiquetas.service';
import { leerFormulario } from '../formularios';

/** Crea, renombra y borra etiquetas. */
@Component({
  selector: 'app-etiquetas',
  imports: [Fallo, HlmButtonImports, HlmInputImports, Recolocar],
  templateUrl: './etiquetas.html',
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
export class Etiquetas implements OnInit {
  protected readonly almacen = inject(EtiquetasService);

  protected readonly textos = TEXTOS.etiquetas;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();
  protected readonly todas = this.almacen.todas;
  protected readonly editando = signal<number | null>(null);

  ngOnInit(): void {
    void this.peticion.ejecutar(() => this.almacen.cargar());
  }

  protected borrar(id: number): void {
    void this.peticion.ejecutar(() => this.almacen.borrar(id));
  }

  protected async crear(suceso: SubmitEvent): Promise<void> {
    const formulario = suceso.target as HTMLFormElement;
    const nombre = String(leerFormulario(suceso).get('etiqueta'));
    if (await this.peticion.ejecutar(() => this.almacen.crear(nombre))) formulario.reset();
  }

  protected async renombrar(suceso: SubmitEvent, id: number): Promise<void> {
    const nombre = String(leerFormulario(suceso).get('etiqueta'));
    if (await this.peticion.ejecutar(() => this.almacen.renombrar(id, nombre))) {
      this.editando.set(null);
    }
  }
}
