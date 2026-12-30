// Compila las ventanas de ayuda con el compilador de C# que trae Windows.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const RAIZ = path.dirname(import.meta.dirname);
export const SALIDA = path.join(import.meta.dirname, 'salida');
const FUENTES = path.join(import.meta.dirname, 'ventanas');
const CSC = path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');

/** Solo las que han cambiado desde la última vez. */
export function compilar() {
  fs.mkdirSync(SALIDA, { recursive: true });
  for (const archivo of fs.readdirSync(FUENTES)) {
    const fuente = path.join(FUENTES, archivo);
    const programa = path.join(SALIDA, archivo.replace('.cs', '.exe'));
    const alDia =
      fs.existsSync(programa) && fs.statSync(programa).mtimeMs > fs.statSync(fuente).mtimeMs;
    if (!alDia) execFileSync(CSC, ['/nologo', `/out:${programa}`, fuente], { stdio: 'inherit' });
  }
}
