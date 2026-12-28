import { Component, computed, inject, linkedSignal, output, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { CamposOpciones } from '../campos/opciones';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Aplicacion, DatosService, Opciones, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { leerFormulario, leerOpciones, opcionesNormales } from '../formularios';
import { PlantillasService } from '../plantillas.service';

/** Lo que hace falta para rellenar el formulario. */
interface Datos {
  proyectos: Proyecto[];
  aplicaciones: Aplicacion[];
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
  private readonly etiquetas = inject(EtiquetasService);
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

  /** El que sale puesto al abrirlo: el que está en uso o, si no hay, el primero. */
  private readonly inicial = computed(
    () => this.sesion().proyecto?.id ?? this.leidos()?.proyectos[0]?.id ?? null,
  );
  /** El elegido en el formulario, que decide qué etiquetas se ofrecen. */
  protected readonly proyecto = linkedSignal(() => this.inicial());

  constructor() {
    void this.peticion.ejecutar(async () => {
      const [proyectos, aplicaciones] = await Promise.all([
        this.datos.proyectos(),
        this.datos.aplicaciones(),
        this.etiquetas.cargar(),
        this.plantillas.cargar(),
      ]);
      const activos = proyectos.filter(({ archivado }) => !archivado);
      this.leidos.set({ proyectos: activos, aplicaciones });
    });
  }

  protected cambiarProyecto(suceso: Event): void {
    this.proyecto.set(Number((suceso.target as HTMLSelectElement).value));
  }

  /** Inicia la sesión. Al empezar, la ventana principal cierra este formulario. */
  protected iniciar(suceso: SubmitEvent): void {
    const campos = leerFormulario(suceso);
    const proyecto = Number(campos.get('proyecto'));
    void this.peticion.ejecutar(() => this.datos.iniciarAMano(proyecto, leerOpciones(campos)));
  }
}
