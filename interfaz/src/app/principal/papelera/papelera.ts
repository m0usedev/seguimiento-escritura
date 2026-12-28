import { Component, computed, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { conMillares, fechaCorta, fechaYHora, hoy } from '../../formato';
import { Recolocar } from '../../movimiento/recolocar';
import { Peticion } from '../../peticion';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { Confirmar } from '../comun/confirmar';
import { Fallo } from '../comun/fallo';
import { Borrado, DatosService } from '../datos.service';
import { PlantillasService } from '../plantillas.service';

const textos = TEXTOS.papelera;

/** Lo borrado, que se puede recuperar o eliminar para siempre. */
@Component({
  selector: 'app-papelera',
  imports: [Cargando, Confirmar, Fallo, HlmButtonImports, Recolocar],
  templateUrl: './papelera.html',
})
export class Papelera {
  private readonly datos = inject(DatosService);
  private readonly plantillas = inject(PlantillasService);
  private readonly preferencias = inject(PreferenciasService).actuales;

  protected readonly textos = textos;
  protected readonly peticion = new Peticion();
  protected readonly borrados = signal<Borrado[] | null>(null);
  protected readonly ayuda = computed(() =>
    textos.ayuda.replace('{dias}', conDias(this.preferencias().dias_papelera)),
  );

  constructor() {
    void this.peticion.ejecutar(() => this.cargar());
  }

  /** Qué es y qué vuelve con ello: «Proyecto · 12 sesiones · 1.100 palabras». */
  protected descripcion({ tipo, proyecto, inicio, sesiones, palabras }: Borrado): string {
    const partes: string[] = [textos.tipos[tipo]];
    if (proyecto !== null) partes.push(proyecto);
    if (inicio !== null) partes.push(fechaYHora(inicio));
    if (sesiones !== null) {
      partes.push(`${conMillares(sesiones)} ${sesiones === 1 ? textos.sesion : textos.sesiones}`);
    }
    if (palabras !== null) partes.push(`${conMillares(palabras)} ${TEXTOS.comun.palabras}`);
    return partes.join(' · ');
  }

  /** Cuándo se elimina. Lo caducado espera a la próxima revisión, al abrir la aplicación. */
  protected plazo({ caduca_en }: Borrado): string {
    const caduca = new Date(caduca_en * 1000);
    return caduca <= new Date()
      ? textos.caducado
      : `${textos.seElimina} ${fechaCorta(hoy(caduca))}`;
  }

  protected recuperar({ tipo, id }: Borrado): void {
    this.cambiar(async () => {
      await this.datos.recuperar(tipo, id);
      // La barra de la sesión enseña las plantillas en todos los apartados.
      if (tipo === 'plantilla') await this.plantillas.cargar();
    });
  }

  protected eliminar({ tipo, id }: Borrado): void {
    this.cambiar(() => this.datos.eliminar(tipo, id));
  }

  protected vaciar(): void {
    this.cambiar(() => this.datos.vaciarPapelera());
  }

  /** Hace un cambio y vuelve a leer la lista. */
  private cambiar(accion: () => Promise<void>): void {
    void this.peticion.ejecutar(async () => {
      await accion();
      await this.cargar();
    });
  }

  private async cargar(): Promise<void> {
    this.borrados.set(await this.datos.papelera());
  }
}

function conDias(dias: number): string {
  return `${conMillares(dias)} ${dias === 1 ? textos.dia : textos.dias}`;
}
