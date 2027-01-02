-- El widget pasa a ser una pizarra: pestañas con grupos de paneles.
-- Las tablas de antes, `widget_objetivo` y `widget.orden_calendario`, se quitan en otra migración.

-- Lo ancho que es, en píxeles. Cambia a saltos
ALTER TABLE widget ADD COLUMN ancho INTEGER NOT NULL DEFAULT 280
  CHECK (ancho IN (280, 440, 600, 840));

-- Las pestañas
CREATE TABLE widget_pagina (
  id INTEGER PRIMARY KEY,
  widget_id INTEGER NOT NULL REFERENCES widget(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  orden INTEGER NOT NULL
);
CREATE INDEX i_widget_pagina ON widget_pagina (widget_id);

-- Uno o varios paneles que se mueven juntos. Un panel suelto es un grupo de uno
CREATE TABLE widget_grupo (
  id INTEGER PRIMARY KEY,
  pagina_id INTEGER NOT NULL REFERENCES widget_pagina(id) ON DELETE CASCADE,
  columna INTEGER NOT NULL,      -- de izquierda a derecha
  orden INTEGER NOT NULL,        -- dentro de su columna, de arriba abajo
  nombre TEXT,                   -- vacío: lo pone la interfaz
  en_fila INTEGER NOT NULL DEFAULT 0 CHECK (en_fila IN (0, 1))
);
CREATE INDEX i_widget_grupo ON widget_grupo (pagina_id);

-- «calendario» es el de los objetivos, y «calendario_panel», uno de los del panel
CREATE TABLE widget_panel (
  id INTEGER PRIMARY KEY,
  grupo_id INTEGER NOT NULL REFERENCES widget_grupo(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN
    ('sesion', 'objetivo', 'calendario', 'cifras_hoy', 'grafica', 'calendario_panel')),
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE,
  grafica_id INTEGER REFERENCES grafica(id) ON DELETE CASCADE,
  calendario_id INTEGER REFERENCES calendario(id) ON DELETE CASCADE,
  -- Las fechas de una gráfica, que aquí no siguen a las del panel
  periodo TEXT CHECK (periodo IN ('ultimos7', 'ultimos30', 'ultimos90', 'este_anio', 'todo')),
  CHECK ((tipo = 'objetivo') = (objetivo_id IS NOT NULL)),
  CHECK ((tipo = 'grafica') = (grafica_id IS NOT NULL)),
  CHECK ((tipo = 'grafica') = (periodo IS NOT NULL)),
  CHECK ((tipo = 'calendario_panel') = (calendario_id IS NOT NULL))
);
CREATE INDEX i_widget_panel ON widget_panel (grupo_id);
CREATE INDEX i_widget_panel_objetivo ON widget_panel (objetivo_id);
CREATE INDEX i_widget_panel_grafica ON widget_panel (grafica_id);
CREATE INDEX i_widget_panel_calendario ON widget_panel (calendario_id);
-- La sesión solo puede estar en un sitio, entre todos los widgets y todas las pestañas
CREATE UNIQUE INDEX u_widget_panel_sesion ON widget_panel (tipo) WHERE tipo = 'sesion';

-- Lo que había: los objetivos y su calendario, en su orden, en una pestaña, y la sesión en otra
INSERT INTO widget_pagina (id, widget_id, nombre, orden) VALUES
  (1, 1, 'Objetivos', 1),
  (2, 1, 'Sesión', 2);

-- Cada elemento es un grupo de uno, y el grupo y su panel llevan el mismo número
CREATE TEMP TABLE elemento AS
  SELECT row_number() OVER (ORDER BY orden, objetivo_id) AS numero, objetivo_id
  FROM (SELECT objetivo_id, orden FROM widget_objetivo
        UNION ALL
        SELECT NULL, orden_calendario FROM widget WHERE orden_calendario IS NOT NULL);
INSERT INTO widget_grupo (id, pagina_id, columna, orden)
  SELECT numero, 1, 1, numero FROM elemento;
INSERT INTO widget_panel (id, grupo_id, orden, tipo, objetivo_id)
  SELECT numero, numero, 1, iif(objetivo_id IS NULL, 'calendario', 'objetivo'), objetivo_id
  FROM elemento;
DROP TABLE elemento;

INSERT INTO widget_grupo (pagina_id, columna, orden) VALUES (2, 1, 1);
INSERT INTO widget_panel (grupo_id, orden, tipo) VALUES (last_insert_rowid(), 1, 'sesion');
