-- Las gráficas del panel. La tabla estaba desde el principio, sin usar y con todo en un JSON.
-- Los tipos «circular», «dispersion» y «mapa_calor» llegan después: SQLite no deja añadirlos luego
DROP TABLE grafica;
CREATE TABLE grafica (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  color TEXT,                    -- vacío: el de la aplicación
  tipo TEXT NOT NULL DEFAULT 'barras' CHECK (tipo IN
    ('barras', 'lineas', 'area', 'cifra', 'tabla', 'circular', 'dispersion', 'mapa_calor')),
  medida TEXT NOT NULL DEFAULT 'escritas' CHECK (medida IN
    ('escritas', 'borradas', 'modificadas', 'pegadas', 'avance', 'tiempo', 'pausa', 'sesiones',
     'salidas', 'fuera', 'ritmo', 'metas', 'campo')),
  campo_id INTEGER REFERENCES campo(id) ON DELETE CASCADE, -- cuál, si es un campo propio
  agrupacion TEXT NOT NULL DEFAULT 'dia' CHECK (agrupacion IN
    ('hora', 'dia_semana', 'dia', 'semana', 'mes', 'proyecto', 'etiqueta', 'plantilla',
     'aplicacion')),
  calculo TEXT NOT NULL DEFAULT 'suma'
    CHECK (calculo IN ('suma', 'media', 'maximo', 'acumulado')),
  -- Sus filtros, que se suman a los del panel. Desvinculada, solo cuentan los suyos
  proyecto_id INTEGER REFERENCES proyecto(id) ON DELETE CASCADE,
  plantilla_id INTEGER REFERENCES plantilla(id) ON DELETE CASCADE,
  desvinculada INTEGER NOT NULL DEFAULT 0 CHECK (desvinculada IN (0, 1)),
  ancho INTEGER NOT NULL DEFAULT 2 CHECK (ancho BETWEEN 1 AND 3),
  alto INTEGER NOT NULL DEFAULT 1 CHECK (alto BETWEEN 1 AND 3),
  orden INTEGER NOT NULL,
  borrado_en TEXT,
  CHECK ((medida = 'campo') = (campo_id IS NOT NULL))
);

CREATE TABLE grafica_etiqueta (
  grafica_id INTEGER NOT NULL REFERENCES grafica(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (grafica_id, etiqueta_id)
);

-- Las de partida
INSERT INTO grafica (id, nombre, tipo, medida, agrupacion, ancho, orden) VALUES
  (1, 'Palabras por día', 'barras', 'escritas', 'dia', 2, 1),
  (2, 'Tiempo por semana', 'barras', 'tiempo', 'semana', 2, 2),
  (3, 'Ritmo por hora del día', 'barras', 'ritmo', 'hora', 2, 3),
  (4, 'Metas alcanzadas', 'cifra', 'metas', 'dia', 1, 4);
