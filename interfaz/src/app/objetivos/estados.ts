import { EstadoObjetivo } from './tipos';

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
