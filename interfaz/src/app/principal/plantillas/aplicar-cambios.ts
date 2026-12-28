import { Component, computed, input, output } from '@angular/core';
import { HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { TEXTOS } from '../../textos';

/** Lo que se pregunta: qué ha cambiado en una general y qué proyectos la tienen. */
export interface Pregunta {
  nombre: string;
  cambios: string[];
  proyectos: string[];
}

const LISTA = new Intl.ListFormat('es');

/** Pregunta si los cambios de una plantilla general llegan a los proyectos que la tienen. */
@Component({
  selector: 'app-aplicar-cambios',
  imports: [HlmAlertDialogImports, HlmButtonImports],
  template: `
    <hlm-alert-dialog [state]="pregunta() ? 'open' : 'closed'" (closed)="cancelar.emit()">
      <hlm-alert-dialog-content *hlmAlertDialogPortal="let dialogo">
        <hlm-alert-dialog-header>
          <h2 hlmAlertDialogTitle>{{ textos.titulo }}</h2>
          <p hlmAlertDialogDescription>{{ texto() }}</p>
        </hlm-alert-dialog-header>
        <hlm-alert-dialog-footer>
          <button hlmAlertDialogCancel data-sonido="cerrar">{{ comun.cancelar }}</button>
          <button type="button" hlmBtn variant="outline" (click)="responder.emit(false)">
            {{ textos.soloGeneral }}
          </button>
          <button type="button" hlmBtn (click)="responder.emit(true)">{{ textos.aplicar }}</button>
        </hlm-alert-dialog-footer>
      </hlm-alert-dialog-content>
    </hlm-alert-dialog>
  `,
})
export class AplicarCambios {
  /** Vacía: no se está preguntando nada. */
  readonly pregunta = input.required<Pregunta | null>();
  readonly responder = output<boolean>();
  readonly cancelar = output();

  protected readonly textos = TEXTOS.plantillas.aplicarCambios;
  protected readonly comun = TEXTOS.comun;
  protected readonly texto = computed(() => {
    const pregunta = this.pregunta();
    if (!pregunta) return '';
    return this.textos.texto
      .replace('{nombre}', pregunta.nombre)
      .replace('{proyectos}', LISTA.format(pregunta.proyectos))
      .replace('{cambios}', LISTA.format(pregunta.cambios));
  });
}
