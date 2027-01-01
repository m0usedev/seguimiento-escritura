-- Los logros de serie: rachas, concentración, récords y progreso. SQLite no deja cambiar lo que
-- admite una columna, así que la tabla se rehace con los tipos nuevos y se copia lo que había.
DROP VIEW v_logro;

CREATE TABLE logro_nueva (
  id INTEGER PRIMARY KEY,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE, -- solo los de un objetivo
  tipo TEXT NOT NULL CHECK (tipo IN ('hito', 'objetivo_hoy', 'objetivo_meta',
    'racha_objetivos', 'racha_escritura', 'semana_redonda',
    'concentracion', 'buen_ritmo',
    'record_dia', 'record_sesion', 'record_duracion', 'dia_grande', 'semana_en_alza',
    'cifra_redonda', 'de_vuelta', 'remontada')),
  valor REAL NOT NULL,           -- palabras, días, minutos... según el tipo
  momento TEXT NOT NULL,
  periodo TEXT NOT NULL DEFAULT '', -- el día, o el primero del periodo. Vacío: no tiene
  CHECK ((tipo IN ('objetivo_hoy', 'objetivo_meta', 'remontada')) = (objetivo_id IS NOT NULL))
);
INSERT INTO logro_nueva (id, sesion_id, objetivo_id, tipo, valor, momento, periodo)
SELECT id, sesion_id, objetivo_id, tipo, valor, momento, periodo FROM logro;
DROP TABLE logro;
ALTER TABLE logro_nueva RENAME TO logro;

-- Los mismos índices que tenía
CREATE UNIQUE INDEX logro_hito ON logro (sesion_id, valor) WHERE tipo = 'hito';
CREATE UNIQUE INDEX logro_hoy ON logro (objetivo_id, periodo) WHERE tipo = 'objetivo_hoy';
CREATE UNIQUE INDEX logro_meta ON logro (objetivo_id, periodo, valor)
  WHERE tipo = 'objetivo_meta';
CREATE INDEX logro_por_sesion ON logro (sesion_id);
-- La concentración va por sesión. De los demás de serie, uno de cada tipo al día, o a la semana
-- si el periodo es su lunes
CREATE UNIQUE INDEX logro_concentracion ON logro (sesion_id, valor) WHERE tipo = 'concentracion';
CREATE UNIQUE INDEX logro_de_serie ON logro (tipo, periodo)
  WHERE tipo NOT IN ('hito', 'objetivo_hoy', 'objetivo_meta', 'concentracion');

-- La misma vista, con el número de cada logro. Las metas de las sesiones no tienen
CREATE VIEW v_logro AS
SELECT l.id, l.sesion_id, l.objetivo_id, l.tipo, l.valor, l.momento FROM logro l
UNION ALL
SELECT NULL, id, NULL, 'meta_tiempo', meta_minutos, meta_tiempo_en FROM sesion
WHERE meta_tiempo_en IS NOT NULL AND meta_minutos IS NOT NULL
UNION ALL
SELECT NULL, id, NULL, 'meta_palabras', meta_palabras, meta_palabras_en FROM sesion
WHERE meta_palabras_en IS NOT NULL AND meta_palabras IS NOT NULL;

-- Los días en los que se hizo todo lo que tocaba. Lo demás se calcula al consultar, pero esto se
-- guarda para que cambiar después un objetivo no quite un día ya ganado
CREATE TABLE dia_cumplido (
  dia TEXT PRIMARY KEY,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE, -- en la que se completó
  momento TEXT NOT NULL
);

-- Lo escrito cada día se busca por el día en que empezó la sesión
CREATE INDEX sesion_por_dia ON sesion (dia_inicio);
