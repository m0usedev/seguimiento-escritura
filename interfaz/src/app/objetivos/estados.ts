import { EstadoObjetivo, Objetivo } from './tipos';

/** El color de cada estado, de la sección 4 de DESIGN.md. Va siempre con su nombre. */
export const COLOR_DE_ESTADO: Record<EstadoObjetivo, string> = {
  cumplido: 'var(--prize)',
  por_delante: 'var(--success)',
  al_dia: 'var(--primary)',
  con_retraso: 'var(--warning)',
  en_riesgo: 'var(--destructive)',
  agotado: 'var(--muted-foreground)',
  sin_plazo: 'var(--muted-foreground)',
  por_empezar: 'var(--muted-foreground)',
};

/** El color de un objetivo: el suyo, el de su proyecto o, sin ninguno, el de la aplicación. */
export function colorDe({ color, color_proyecto }: Objetivo): string {
  return color ?? color_proyecto ?? 'var(--primary)';
}
