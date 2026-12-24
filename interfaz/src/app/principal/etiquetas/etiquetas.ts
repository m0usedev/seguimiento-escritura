import { Component, OnInit, inject, output, signal } from '@angular/core';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { DatosService, Etiqueta } from '../datos.service';
import { leerFormulario } from '../formularios';

/** Crea, renombra y borra etiquetas. */
@Component({
  selector: 'app-etiquetas',
  templateUrl: './etiquetas.html',
})
export class Etiquetas implements OnInit {
  private readonly datos = inject(DatosService);

  /** Avisa con la lista nueva cada vez que cambia. */
  readonly cambio = output<Etiqueta[]>();

  protected readonly textos = TEXTOS.etiquetas;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();
  protected readonly todas = signal<Etiqueta[]>([]);
  protected readonly editando = signal<number | null>(null);
  protected readonly porBorrar = signal<number | null>(null);

  ngOnInit(): void {
    void this.cambiar(() => Promise.resolve());
  }

  protected async crear(suceso: SubmitEvent): Promise<void> {
    const formulario = suceso.target as HTMLFormElement;
    const nombre = String(leerFormulario(suceso).get('etiqueta'));
    if (await this.cambiar(() => this.datos.crearEtiqueta(nombre))) formulario.reset();
  }

  protected renombrar(suceso: SubmitEvent, id: number): void {
    const nombre = String(leerFormulario(suceso).get('etiqueta'));
    void this.cambiar(() => this.datos.renombrarEtiqueta(id, nombre));
  }

  protected borrar(id: number): void {
    void this.cambiar(() => this.datos.borrarEtiqueta(id));
  }

  /** Hace un cambio, vuelve a leer la lista y cierra lo que estuviera abierto. */
  private cambiar(accion: () => Promise<unknown>): Promise<boolean> {
    return this.peticion.ejecutar(async () => {
      await accion();
      this.todas.set(await this.datos.etiquetas());
      this.cambio.emit(this.todas());
      this.editando.set(null);
      this.porBorrar.set(null);
    });
  }
}
