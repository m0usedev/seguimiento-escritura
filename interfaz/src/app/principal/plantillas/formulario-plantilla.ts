import { Component, input, output } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { TEXTOS } from '../../textos';
import { CamposOpciones } from '../campos/opciones';
import { Aplicacion, FichaPlantilla } from '../datos.service';
import { leerFormulario, leerOpciones } from '../formularios';

/** El formulario de una plantilla, general o de un proyecto. Quien lo usa la guarda. */
@Component({
  selector: 'app-formulario-plantilla',
  imports: [CamposOpciones, HlmButtonImports, HlmInputImports],
  template: `
    <form class="formulario" (submit)="enviar($event)">
      <label class="campo ancho">
        {{ comun.nombre }}
        <input hlmInput name="nombre" required maxlength="120" [value]="ficha().nombre" />
      </label>
      <app-campos-opciones
        [opciones]="ficha()"
        [aplicaciones]="aplicaciones()"
        [proyecto]="ficha().proyecto_id"
      />
      <div class="acciones">
        <button type="submit" hlmBtn [disabled]="ocupado()">{{ textos.guardar }}</button>
        <button type="button" hlmBtn variant="ghost" data-sonido="cerrar" (click)="cancelar.emit()">
          {{ comun.cancelar }}
        </button>
      </div>
    </form>
  `,
})
export class FormularioPlantilla {
  /** Con qué empieza relleno. Su proyecto no se puede cambiar. */
  readonly ficha = input.required<FichaPlantilla>();
  readonly aplicaciones = input.required<readonly Aplicacion[]>();
  readonly ocupado = input(false);
  readonly guardar = output<FichaPlantilla>();
  readonly cancelar = output();

  protected readonly textos = TEXTOS.plantillas;
  protected readonly comun = TEXTOS.comun;

  protected enviar(suceso: SubmitEvent): void {
    const campos = leerFormulario(suceso);
    this.guardar.emit({
      nombre: String(campos.get('nombre')),
      proyecto_id: this.ficha().proyecto_id,
      ...leerOpciones(campos),
    });
  }
}
