// Lanza las pruebas de la aplicación real, una detrás de otra: usan el teclado y el ratón.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CARPETA = path.join(import.meta.dirname, 'real');
const TODAS = fs
  .readdirSync(CARPETA)
  .map((archivo) => archivo.replace('.mjs', ''))
  .filter((nombre) => nombre !== 'comun');
/** Si una se queda parada, no detiene a las demás. */
const MAXIMO = 240_000;

/** Devuelve si ha ido bien. Una que no llega a comprobar nada cuenta como mal. */
function lanzar(nombre) {
  console.log(`\n== ${nombre}`);
  const { stdout, stderr, error } = spawnSync(
    process.execPath,
    [path.join(CARPETA, `${nombre}.mjs`)],
    {
      encoding: 'utf8',
      timeout: MAXIMO,
    },
  );
  const texto = `${stdout}${stderr}`.replace(/^.*(ExperimentalWarning|--trace-warnings).*\n/gm, '');
  console.log(texto.trimEnd());
  if (error) console.log(`No ha terminado: ${error.message}`);
  // En una línea que ha ido bien, «FALLO» es el mensaje que se esperaba.
  const resto = texto.replace(/^[\d.]+s BIEN .*$/gm, '');
  const haIdoMal = error || /\bMAL\b|^ERROR|FALLO |^PARO/m.test(resto);
  return !haIdoMal && /\bBIEN\b|animaciones/.test(texto);
}

const pedidas = process.argv.slice(2);
const cuales = pedidas.includes('todas') ? TODAS : pedidas;
const desconocidas = cuales.filter((nombre) => !TODAS.includes(nombre));
if (!cuales.length || desconocidas.length) {
  if (desconocidas.length) console.log(`No existe: ${desconocidas.join(', ')}`);
  console.log(`Uso: npm run pruebas-app -- <nombre> [<nombre>...] | todas\n\n${TODAS.join('\n')}`);
  process.exit(1);
}
const mal = cuales.filter((nombre) => !lanzar(nombre));
console.log(mal.length ? `\nMAL: ${mal.join(', ')}` : '\nTODO BIEN');
process.exit(mal.length ? 1 : 0);
