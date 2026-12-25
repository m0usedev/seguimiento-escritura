import { NombreSonido, SonidoService } from './sonido.service';

/**
 * El sonido de cualquier botón de la ventana, a partir de un clic en ella. `data-sonido`
 * dice cuál; si no, el de pulsar.
 */
export function sonarBoton(sonido: SonidoService, suceso: Event): void {
  const boton = (suceso.target as Element).closest<HTMLElement>(
    'button, summary, input[role=switch]',
  );
  if (!boton) return;
  const nombre = (boton.dataset['sonido'] ?? 'pulsar') as NombreSonido;
  // En una fila de pestañas, cada una suena más aguda que la anterior.
  const pestanas = [...(boton.parentElement?.querySelectorAll('[data-sonido=pestana]') ?? [])];
  sonido.tocar(nombre, Math.max(0, pestanas.indexOf(boton)));
}
