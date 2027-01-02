import { Component, ViewEncapsulation, computed, inject, input, output } from '@angular/core';
import { hoy, rellenar } from '../formato';
import { NucleoService } from '../nucleo.service';
import { BarraObjetivo } from '../objetivos/barra-objetivo';
import { escribirDato } from '../objetivos/datos-widget';
import { COLOR_DE_ESTADO, colorDe } from '../objetivos/estados';
import { unidadDe } from '../objetivos/frases';
import { ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { Objetivo } from '../objetivos/tipos';
import { TEXTOS } from '../textos';
import { Marco } from './marco';

/** Un objetivo en el widget: su estado, su barra, los datos elegidos y el botón de empezar. */
@Component({
  selector: 'app-panel-objetivo',
  imports: [BarraObjetivo],
  templateUrl: './panel-objetivo.html',
  styleUrl: './panel-objetivo.css',
  encapsulation: ViewEncapsulation.None,
})
export class PanelObjetivo {
  private readonly nucleo = inject(NucleoService);
  private readonly servicio = inject(ObjetivosDelWidget);

  readonly objetivo = input.required<Objetivo>();
  /** Se quiere ver la sesión en marcha, que es de este objetivo. */
  readonly verSesion = output();

  protected readonly peticion = inject(Marco).peticion;
  protected readonly textos = TEXTOS.widgetObjetivos;
  protected readonly estados = TEXTOS.objetivos.estados;
  protected readonly colores = COLOR_DE_ESTADO;

  protected readonly unidad = computed(() => unidadDe(this.objetivo()));
  protected readonly color = computed(() => colorDe(this.objetivo()));
  // Calculado aparte: la sesión avisa cada segundo, y así solo se redibuja si cambia esto.
  protected readonly conSesion = computed(() => this.nucleo.sesion().situacion !== 'ninguna');
  protected readonly enSuSesion = computed(() => this.conSesion() && this.objetivo().en_la_sesion);

  /** Los datos que se han elegido para él, sin los que ahora no tienen nada que decir. */
  protected readonly datos = computed(() => {
    const objetivo = this.objetivo();
    return objetivo.datos_widget.flatMap((elegido) => {
      const texto = escribirDato(elegido, objetivo, this.unidad(), hoy());
      return texto ? [{ dato: elegido.dato, texto }] : [];
    });
  });

  /** El nombre de un botón para el lector de pantalla, con el del objetivo. */
  protected conNombre(texto: string): string {
    return rellenar(texto, { nombre: this.objetivo().nombre });
  }

  protected abrir(): void {
    const { id } = this.objetivo();
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo: 'objetivo', id }));
  }

  protected empezar(): void {
    void this.peticion.ejecutar(() => this.servicio.iniciar(this.objetivo().id));
  }
}
