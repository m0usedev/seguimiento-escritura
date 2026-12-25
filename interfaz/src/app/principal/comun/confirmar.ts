import { Component, input, output } from '@angular/core';
import { HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { TEXTOS } from '../../textos';

/**
 * Un botón que pide confirmación antes de actuar. Solo para lo que no se puede recuperar:
 * lo demás va a la papelera, con «Deshacer» (ver `borrado.service.ts`).
 */
@Component({
  selector: 'app-confirmar',
  imports: [HlmAlertDialogImports, HlmButtonImports],
  template: `
    <hlm-alert-dialog>
      <button
        type="button"
        hlmBtn
        variant="ghost"
        size="sm"
        [disabled]="disabled()"
        data-sonido="abrir"
        hlmAlertDialogTrigger
      >
        {{ boton() }}
      </button>
      <hlm-alert-dialog-content *hlmAlertDialogPortal="let dialogo">
        <hlm-alert-dialog-header>
          <h2 hlmAlertDialogTitle>{{ titulo() }}</h2>
          <p hlmAlertDialogDescription>{{ texto() }}</p>
        </hlm-alert-dialog-header>
        <hlm-alert-dialog-footer>
          <button hlmAlertDialogCancel data-sonido="cerrar">{{ textos.cancelar }}</button>
          <button
            hlmAlertDialogAction
            variant="destructive"
            data-sonido="quitar"
            (click)="dialogo.close(); confirmado.emit()"
          >
            {{ accion() }}
          </button>
        </hlm-alert-dialog-footer>
      </hlm-alert-dialog-content>
    </hlm-alert-dialog>
  `,
})
export class Confirmar {
  readonly boton = input.required<string>();
  readonly titulo = input.required<string>();
  readonly texto = input.required<string>();
  /** Lo que dice el botón que lo hace, como «Borrar sesión». */
  readonly accion = input.required<string>();
  readonly disabled = input(false);
  readonly confirmado = output();

  protected readonly textos = TEXTOS.comun;
}
