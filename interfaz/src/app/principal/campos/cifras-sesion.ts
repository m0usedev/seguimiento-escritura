import { Component, computed, input } from '@angular/core';
import { conMillares, duracion, hora, tiempoConExtra } from '../../formato';
import { mandaElTiempo } from '../../marcador';
import { TEXTOS } from '../../textos';
import { FichaSesion } from '../datos.service';

const textos = TEXTOS.ficha;

/** Los totales de una sesión, en el resumen y en el historial. */
@Component({
  selector: 'app-cifras-sesion',
  template: `
    <dl>
      @for (dato of datos(); track dato.nombre) {
        <div>
          <dt>{{ dato.nombre }}</dt>
          <dd>{{ dato.valor }}</dd>
        </div>
      }
    </dl>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 12px 20px;
      margin: 12px 0;
    }
    dt {
      color: var(--muted-foreground);
      font-size: 12px;
    }
    dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class CifrasSesion {
  readonly ficha = input.required<FichaSesion>();

  /** Las cifras ya escritas. Las que casi siempre son cero solo salen si no lo son. */
  protected readonly datos = computed(() => {
    const ficha = this.ficha();
    const datos: { nombre: string; valor: string }[] = [
      { nombre: textos.trabajado, valor: tiempoConExtra(ficha.trabajado_s, ficha.meta_minutos) },
      { nombre: textos.enPausa, valor: duracion(ficha.pausa_s) },
      { nombre: textos.salidas, valor: conMillares(ficha.salidas) },
      { nombre: textos.avance, valor: conMillares(ficha.avance) },
      { nombre: textos.escritas, valor: conMillares(ficha.escritas) },
      { nombre: textos.borradas, valor: conMillares(ficha.borradas) },
    ];
    if (ficha.modificadas) {
      datos.push({ nombre: textos.modificadas, valor: conMillares(ficha.modificadas) });
    }
    if (ficha.pegadas) {
      datos.push({ nombre: textos.pegadas, valor: conMillares(ficha.pegadas) });
    }
    if (ficha.ajuste) {
      datos.push({ nombre: textos.ajuste, valor: conMillares(ficha.ajuste) });
    }
    // Con menos de un minuto, el ritmo por hora no dice nada.
    if (ficha.trabajado_s >= 60) {
      const ritmo = Math.round((ficha.avance * 3600) / ficha.trabajado_s);
      datos.push({ nombre: textos.ritmo, valor: `${conMillares(ritmo)} ${textos.porHora}` });
    }
    // Con dos metas, se dice cuál es la que daba la sesión por cumplida.
    const dos = ficha.meta_minutos && ficha.meta_palabras && ficha.meta_principal !== 'ninguna';
    const manda = dos ? ` ${textos.principal}` : '';
    const porTiempo = mandaElTiempo(ficha);
    if (ficha.meta_minutos) {
      const meta = `${conMillares(ficha.meta_minutos)} ${textos.minutos}`;
      datos.push({
        nombre: textos.metaTiempo + (porTiempo ? manda : ''),
        valor: conResultado(meta, ficha.meta_tiempo_en),
      });
    }
    if (ficha.meta_palabras) {
      const meta = conMillares(ficha.meta_palabras);
      datos.push({
        nombre: textos.metaPalabras + (porTiempo ? '' : manda),
        valor: conResultado(meta, ficha.meta_palabras_en),
      });
    }
    return datos;
  });
}

/** Añade a una meta si se alcanzó y a qué hora. */
function conResultado(meta: string, alcanzada: number | null): string {
  const resultado = alcanzada ? `${textos.alcanzada} ${hora(alcanzada)}` : textos.noAlcanzada;
  return `${meta}, ${resultado}`;
}
