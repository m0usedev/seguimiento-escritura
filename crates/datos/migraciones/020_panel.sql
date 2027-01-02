-- Los calendarios del panel. La tabla estaba desde el principio, sin usar y con todo en un JSON.
-- Con columnas, lo que se elimina para siempre se lleva lo que dependía de ello
DROP TABLE calendario;
CREATE TABLE calendario (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  color TEXT,                    -- vacío: el de la aplicación
  vista TEXT NOT NULL DEFAULT 'mes' CHECK (vista IN ('semana', 'mes', 'anio')),
  combinacion TEXT NOT NULL DEFAULT 'media'
    CHECK (combinacion IN ('media', 'mas_baja', 'mas_alta')),
  -- Sus filtros, que se suman a los del panel. Vacío: cualquiera
  proyecto_id INTEGER REFERENCES proyecto(id) ON DELETE CASCADE,
  plantilla_id INTEGER REFERENCES plantilla(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  borrado_en TEXT
);

-- Lo que mide cada uno y desde dónde empieza cada nivel
CREATE TABLE calendario_medida (
  calendario_id INTEGER NOT NULL REFERENCES calendario(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  medida TEXT NOT NULL CHECK (medida IN
    ('escritas', 'avance', 'tiempo', 'sesiones', 'metas', 'objetivo')),
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE,
  nivel_1 REAL NOT NULL CHECK (nivel_1 > 0),
  nivel_2 REAL NOT NULL CHECK (nivel_2 > nivel_1),
  nivel_3 REAL NOT NULL CHECK (nivel_3 > nivel_2),
  nivel_4 REAL NOT NULL CHECK (nivel_4 > nivel_3),
  PRIMARY KEY (calendario_id, orden),
  CHECK ((medida = 'objetivo') = (objetivo_id IS NOT NULL))
);

CREATE TABLE calendario_etiqueta (
  calendario_id INTEGER NOT NULL REFERENCES calendario(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (calendario_id, etiqueta_id)
);

-- Los de partida
INSERT INTO calendario (id, nombre, orden) VALUES (1, 'Palabras', 1), (2, 'Tiempo', 2);
INSERT INTO calendario_medida VALUES
  (1, 1, 'escritas', NULL, 1, 250, 500, 1000),
  (2, 1, 'tiempo', NULL, 1, 15, 30, 60);
