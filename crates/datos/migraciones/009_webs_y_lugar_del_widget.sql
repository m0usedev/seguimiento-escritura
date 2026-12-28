-- Las webs del navegador, si se ha activado en los ajustes, y dónde aparece cada widget.

-- Solo el dominio, como «youtube.com». Vacío si no es un navegador o no se ha podido saber.
ALTER TABLE tramo_foco ADD COLUMN web TEXT;

-- La tabla estaba sin usar. Con columnas en vez de JSON, la base comprueba lo que se guarda.
DROP TABLE widget;
CREATE TABLE widget (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('sesion', 'objetivos', 'calendario')),
  -- El cuadro del monitor en el que aparece, o «donde_lo_deje»
  cuadro TEXT NOT NULL DEFAULT 'arriba_izquierda' CHECK (cuadro IN (
    'arriba_izquierda', 'arriba', 'arriba_derecha',
    'izquierda', 'centro', 'derecha',
    'abajo_izquierda', 'abajo', 'abajo_derecha', 'donde_lo_deje')),
  monitor TEXT,                  -- el elegido. Vacío: el principal
  -- El último sitio en el que se dejó: en qué monitor y a cuántos píxeles de su esquina
  ultimo_monitor TEXT,
  ultimo_x INTEGER,
  ultimo_y INTEGER
);
INSERT INTO widget (tipo) VALUES ('sesion');
