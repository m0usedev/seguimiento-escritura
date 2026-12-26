import { Component, computed, inject, output, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { CamposOpciones } from '../campos/opciones';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Aplicacion, DatosService, Etiqueta, Opciones, Proyecto } from '../datos.service';
import { leerFormulario, leerOpciones, opcionesNormales } from '../formularios';
import { PlantillasService } from '../plantillas.service';

/** Lo que hace falta para rellenar el formulario. */
interface Datos {
  proyectos: Proyecto[];
  aplicaciones: Aplicacion[];
  etiquetas: Etiqueta[];
}

/** Empieza una sesión eligiendo cada opción, a partir de la plantilla elegida si la hay. */
@Component({
  selector: 'app-a-mano',
  imports: [CamposOpciones, Cargando, Fallo, HlmButtonImports, HlmInputImports],
  templateUrl: './a-mano.html',
})
export class AMano {
  private readonly datos = inject(DatosService);
  private readonly plantillas = inject(PlantillasService);
  protected readonly sesion = inject(NucleoService).sesion;

  readonly cerrar = output();

  protected readonly textos = TEXTOS.aMano;
  protected readonly deSesion = TEXTOS.sesion;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();
  protected readonly leidos = signal<Datos | null>(null);

  protected readonly opciones = computed<Opciones>(() => {
    const elegida = this.plantillas.todas()?.find(({ id }) => id === this.sesion().plantilla?.id);
    const todas = (this.leidos()?.aplicaciones ?? []).map(({ id }) => id);
    return elegida ?? opcionesNormales(todas);
  });

  constructor() {
    void this.peticion.ejecutar(async () => {
      const [proyectos, aplicaciones, etiquetas] = await Promise.all([
        this.datos.proyectos(),
        this.datos.aplicaciones(),
        this.datos.etiquetas(),
      ]);
      const activos = proyectos.filter(({ archivado }) => !archivado);
      this.leidos.set({ proyectos: activos, aplicaciones, etiquetas });
    });
  }

  /** Inicia la sesión. Al empezar, la ventana principal cierra este formulario. */
  protected iniciar(suceso: SubmitEvent): void {
    const campos = leerFormulario(suceso);
    const proyecto = Number(campos.get('proyecto'));
    void this.peticion.ejecutar(() => this.datos.iniciarAMano(proyecto, leerOpciones(campos)));
  }
}
