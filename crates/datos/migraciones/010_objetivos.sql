-- Los objetivos. Sus tablas estaban creadas desde el principio, pero sin usar: se rehacen con
-- los filtros en columnas, para que la base compruebe que existe todo lo que nombran.
DROP TABLE objetivo_sesion;
DROP TABLE dia_libre;
DROP TABLE objetivo_plazo;
DROP TABLE objetivo;

CREATE TABLE objetivo (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  color TEXT,                    -- vacío: el de su proyecto
  medida TEXT NOT NULL CHECK (medida IN
    ('total', 'avance', 'escritas', 'tiempo', 'sesiones', 'dias', 'campo')),
  campo_id INTEGER REFERENCES campo(id) ON DELETE CASCADE, -- qué campo propio se mide
  -- Lo que se cuenta. Vacío: cualquiera
  proyecto_id INTEGER REFERENCES proyecto(id) ON DELETE CASCADE,
  plantilla_id INTEGER REFERENCES plantilla(id),
  aplicacion_id INTEGER REFERENCES aplicacion(id),
  periodo TEXT NOT NULL CHECK (periodo IN ('unico', 'diario', 'semanal', 'mensual')),
  desde TEXT NOT NULL,
  dias_semana TEXT NOT NULL,     -- «12345»: de lunes a viernes
  minutos_sesion INTEGER NOT NULL, -- para repartir el trabajo en sesiones
  ritmo_a_mano REAL,             -- por hora, mientras no haya sesiones para calcularlo
  formato TEXT NOT NULL CHECK (formato IN ('porcentaje', 'cantidad', 'ambos')),
  archivado INTEGER NOT NULL DEFAULT 0,
  borrado_en TEXT,
  CHECK ((medida = 'campo') = (campo_id IS NOT NULL)),
  CHECK (medida NOT IN ('total', 'campo') OR proyecto_id IS NOT NULL)
);

-- La meta desde cada día: cambiarla no toca los periodos que ya se habían cumplido
CREATE TABLE objetivo_meta (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  desde TEXT NOT NULL,
  meta REAL NOT NULL CHECK (meta > 0),
  PRIMARY KEY (objetivo_id, desde)
);

-- Basta con que la sesión tenga una. Sin ninguna, valen todas
CREATE TABLE objetivo_etiqueta (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (objetivo_id, etiqueta_id)
);

-- Un objetivo puede tener varios plazos a la vez
CREATE TABLE objetivo_plazo (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('fecha', 'horas', 'sesiones',
    'dias_escritura', 'ritmo_diario', 'ritmo_semanal')),
  fecha TEXT,                    -- solo si tipo = 'fecha'
  cantidad REAL,                 -- en los demás tipos
  PRIMARY KEY (objetivo_id, tipo),
  CHECK ((tipo = 'fecha' AND fecha IS NOT NULL AND cantidad IS NULL)
    OR (tipo <> 'fecha' AND fecha IS NULL AND cantidad > 0))
);

-- Días sin trabajo asignado
CREATE TABLE dia_libre (
  id INTEGER PRIMARY KEY,
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE, -- vacío: para todos
  dia TEXT NOT NULL
);
CREATE UNIQUE INDEX dia_libre_de_todos ON dia_libre (dia) WHERE objetivo_id IS NULL;
CREATE UNIQUE INDEX dia_libre_de_uno ON dia_libre (objetivo_id, dia)
  WHERE objetivo_id IS NOT NULL;

-- Sesiones de dos días que también cuentan para el segundo
CREATE TABLE objetivo_sesion (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  dia TEXT NOT NULL,             -- día al que se añade su parte
  PRIMARY KEY (objetivo_id, sesion_id, dia)
);

CREATE INDEX pausa_por_sesion ON pausa (sesion_id);

-- El tiempo trabajado en cada día. Una sesión que cruza la medianoche tiene una fila por día
CREATE VIEW v_sesion_dia AS
WITH RECURSIVE trozo (sesion_id, dia, desde, hasta, fin) AS (
  SELECT id, dia_inicio, desde, min(fin, max(desde, unixepoch(dia_inicio, '+1 day', 'utc'))), fin
  FROM (SELECT id, dia_inicio, unixepoch(inicio) AS desde,
      unixepoch(coalesce(fin, ultima_senal)) AS fin
    FROM sesion WHERE borrado_en IS NULL)
  UNION ALL
  SELECT sesion_id, date(dia, '+1 day'), hasta,
    min(fin, max(hasta, unixepoch(dia, '+2 days', 'utc'))), fin
  FROM trozo WHERE hasta < fin
)
SELECT t.sesion_id, t.dia,
  -- Lo que duró ese trozo, menos la parte de cada pausa que cae dentro
  t.hasta - t.desde - coalesce((SELECT sum(max(0,
      min(coalesce(unixepoch(p.fin), t.fin), t.hasta) - max(unixepoch(p.inicio), t.desde)))
    FROM pausa p WHERE p.sesion_id = t.sesion_id), 0) AS trabajado_s
FROM trozo t;
