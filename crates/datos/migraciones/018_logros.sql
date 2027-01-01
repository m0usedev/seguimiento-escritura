-- La meta principal puede ser «ninguna»: las dos metas avisan, pero no dan la sesión por
-- cumplida. SQLite no deja cambiar lo que admite una columna, así que se hace otra, se copia
-- lo que había y se le pone su nombre.
ALTER TABLE plantilla ADD COLUMN principal_nueva TEXT NOT NULL DEFAULT 'palabras'
  CHECK (principal_nueva IN ('palabras', 'tiempo', 'ninguna'));
UPDATE plantilla SET principal_nueva = meta_principal;
ALTER TABLE plantilla DROP COLUMN meta_principal;
ALTER TABLE plantilla RENAME COLUMN principal_nueva TO meta_principal;

ALTER TABLE sesion ADD COLUMN principal_nueva TEXT NOT NULL DEFAULT 'palabras'
  CHECK (principal_nueva IN ('palabras', 'tiempo', 'ninguna'));
UPDATE sesion SET principal_nueva = meta_principal;
ALTER TABLE sesion DROP COLUMN meta_principal;
ALTER TABLE sesion RENAME COLUMN principal_nueva TO meta_principal;

-- Si los logros salen en la pantalla y si suenan. La copia de la sesión es la que cambia su
-- botón: así sigue igual si se interrumpe y se continúa.
ALTER TABLE plantilla ADD COLUMN logros INTEGER NOT NULL DEFAULT 1;
ALTER TABLE plantilla ADD COLUMN sonido_logros INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sesion ADD COLUMN logros INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sesion ADD COLUMN sonido_logros INTEGER NOT NULL DEFAULT 1;

-- Los hitos de las sesiones y los objetivos completados en ellas. Las metas de la sesión no
-- están aquí: ya se guardan en ella.
CREATE TABLE logro (
  id INTEGER PRIMARY KEY,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE, -- vacío: es un hito
  tipo TEXT NOT NULL CHECK (tipo IN ('hito', 'objetivo_hoy', 'objetivo_meta')),
  valor REAL NOT NULL,           -- las palabras del hito, o la meta en la unidad del objetivo
  momento TEXT NOT NULL,
  periodo TEXT NOT NULL DEFAULT '', -- el día, o el primero del periodo. Vacío: no tiene
  CHECK ((tipo = 'hito') = (objetivo_id IS NULL))
);
CREATE UNIQUE INDEX logro_hito ON logro (sesion_id, valor) WHERE tipo = 'hito';
-- Lo de un día se completa una vez, aunque cambie lo que tocaba
CREATE UNIQUE INDEX logro_hoy ON logro (objetivo_id, periodo) WHERE tipo = 'objetivo_hoy';
-- Una meta que se aumenta se puede volver a alcanzar
CREATE UNIQUE INDEX logro_meta ON logro (objetivo_id, periodo, valor)
  WHERE tipo = 'objetivo_meta';
CREATE INDEX logro_por_sesion ON logro (sesion_id);

-- Todos los logros, también las metas de las sesiones. El día es el de la sesión, que es al
-- que se apunta lo que se hace en ella.
CREATE VIEW v_logro AS
SELECT l.sesion_id, l.objetivo_id, l.tipo, l.valor, l.momento FROM logro l
UNION ALL
SELECT id, NULL, 'meta_tiempo', meta_minutos, meta_tiempo_en FROM sesion
WHERE meta_tiempo_en IS NOT NULL AND meta_minutos IS NOT NULL
UNION ALL
SELECT id, NULL, 'meta_palabras', meta_palabras, meta_palabras_en FROM sesion
WHERE meta_palabras_en IS NOT NULL AND meta_palabras IS NOT NULL;
