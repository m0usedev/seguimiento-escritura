/**
 * Sube una cifra desde cero hasta `valor`, frenando al llegar. Llama a `pintar` en cada
 * paso y a `alSaltar` cada 65 ms, para el sonido. Se para en cuanto `parar` diga que sí.
 */
export function rodar(
  valor: number,
  duracion: number,
  pintar: (cifra: number) => void,
  alSaltar: (salto: number) => void,
  parar: () => boolean,
): Promise<void> {
  const ENTRE_SALTOS = 65;
  return new Promise((listo) => {
    const inicio = performance.now();
    let ultimoSalto = -1;
    const paso = (momento: number) => {
      if (parar()) return listo();
      const parte = Math.min(1, Math.max(0, (momento - inicio) / duracion));
      pintar(Math.round(valor * (1 - (1 - parte) ** 3)));
      if (parte === 1) return listo();
      const salto = Math.floor((parte * duracion) / ENTRE_SALTOS);
      if (salto !== ultimoSalto) alSaltar(salto);
      ultimoSalto = salto;
      requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
}
