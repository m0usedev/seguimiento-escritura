-- Esquema inicial. Es el del anexo de docs/requisitos.md.
-- Una migración publicada no se cambia nunca: los cambios van en otra nueva.

CREATE TABLE proyecto (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL,
  archivado INTEGER NOT NULL DEFAULT 0,
  palabras_iniciales INTEGER NOT NULL DEFAULT 0, -- ya escritas al crearlo
  creado_en TEXT NOT NULL
);

CREATE TABLE aplicacion (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,          -- p. ej. "Obsidian"
  ejecutable TEXT NOT NULL UNIQUE,
  papel TEXT NOT NULL DEFAULT 'escritura'
    CHECK (papel IN ('escritura', 'apoyo'))
);

CREATE TABLE etiqueta (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  color TEXT
);

CREATE TABLE plantilla (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  proyecto_id INTEGER REFERENCES proyecto(id),
  modo TEXT NOT NULL DEFAULT 'escritura'
    CHECK (modo IN ('escritura', 'revision')),
  al_salir TEXT NOT NULL DEFAULT 'pausar'
    CHECK (al_salir IN ('pausar', 'registrar')),
  margen_salida_s INTEGER NOT NULL DEFAULT 0,
  reanudar_al_volver INTEGER NOT NULL DEFAULT 1,
  meta_minutos INTEGER,
  meta_palabras INTEGER,
  alarma_tiempo INTEGER NOT NULL DEFAULT 1,
  alarma_palabras INTEGER NOT NULL DEFAULT 1,
  sonido TEXT
);

CREATE TABLE sesion (
  id INTEGER PRIMARY KEY,
  proyecto_id INTEGER NOT NULL REFERENCES proyecto(id),
  plantilla_id INTEGER REFERENCES plantilla(id) ON DELETE SET NULL,
  modo TEXT NOT NULL DEFAULT 'escritura'
    CHECK (modo IN ('escritura', 'revision')),
  al_salir TEXT NOT NULL DEFAULT 'pausar'
    CHECK (al_salir IN ('pausar', 'registrar')),
  margen_salida_s INTEGER NOT NULL DEFAULT 0,
  reanudar_al_volver INTEGER NOT NULL DEFAULT 1,
  estado TEXT NOT NULL CHECK (estado IN
    ('activa', 'en_pausa', 'interrumpida', 'finalizada')),
  inicio TEXT NOT NULL,          -- UTC
  fin TEXT,
  dia_inicio TEXT NOT NULL,      -- fecha local en que empezó
  dia_fin TEXT,                  -- distinta si cruzó la medianoche
  ultima_senal TEXT NOT NULL,    -- se actualiza cada 10 s
  meta_minutos INTEGER,          -- copiadas de la plantilla
  meta_palabras INTEGER,
  alarma_tiempo INTEGER NOT NULL DEFAULT 0,
  alarma_palabras INTEGER NOT NULL DEFAULT 0,
  meta_tiempo_en TEXT,           -- momento en que se alcanzó
  meta_palabras_en TEXT,
  nota TEXT
);

-- Solo puede haber una sesión sin finalizar
CREATE UNIQUE INDEX una_sesion_abierta
  ON sesion ((1)) WHERE estado <> 'finalizada';

CREATE TABLE pausa (
  id INTEGER PRIMARY KEY,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  inicio TEXT NOT NULL,
  fin TEXT,
  origen TEXT NOT NULL CHECK (origen IN
    ('manual', 'salida', 'inactividad', 'suspension', 'cierre')),
  motivo TEXT
);

-- Un tramo por cada rato seguido con el foco en un programa.
-- Las salidas son los tramos con papel 'fuera'.
CREATE TABLE tramo_foco (
  id INTEGER PRIMARY KEY,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  aplicacion_id INTEGER REFERENCES aplicacion(id) ON DELETE SET NULL,
  programa TEXT,                 -- vacío si se desactiva en ajustes
  papel TEXT NOT NULL CHECK (papel IN ('escritura', 'apoyo', 'fuera')),
  inicio TEXT NOT NULL,
  fin TEXT
);
CREATE INDEX tramo_por_sesion ON tramo_foco (sesion_id, papel);

CREATE TABLE registro_palabras ( -- por aplicación y minuto
  id INTEGER PRIMARY KEY,
  proyecto_id INTEGER NOT NULL REFERENCES proyecto(id),
  sesion_id INTEGER REFERENCES sesion(id) ON DELETE SET NULL,
  aplicacion_id INTEGER REFERENCES aplicacion(id) ON DELETE SET NULL,
  momento TEXT NOT NULL,
  dia TEXT NOT NULL,             -- fecha local de ese minuto
  escritas INTEGER NOT NULL DEFAULT 0,
  borradas INTEGER NOT NULL DEFAULT 0,
  modificadas INTEGER NOT NULL DEFAULT 0,
  pegadas INTEGER NOT NULL DEFAULT 0,
  origen TEXT NOT NULL CHECK (origen IN
    ('teclado', 'manual', 'ajuste'))
);
CREATE INDEX registro_por_dia ON registro_palabras (dia, proyecto_id);
CREATE INDEX registro_por_sesion ON registro_palabras (sesion_id);

CREATE TABLE objetivo (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  medida TEXT NOT NULL,
  meta REAL NOT NULL CHECK (meta > 0),
  filtros TEXT NOT NULL DEFAULT '{}',   -- JSON
  periodo TEXT NOT NULL DEFAULT 'unico' CHECK (periodo IN
    ('unico', 'diario', 'semanal', 'mensual')),
  desde TEXT,
  dias_semana TEXT NOT NULL DEFAULT '1234567', -- 1 = lunes
  minutos_sesion INTEGER NOT NULL DEFAULT 30,    -- para el plan
  formato TEXT NOT NULL DEFAULT 'ambos',
  color TEXT,
  archivado INTEGER NOT NULL DEFAULT 0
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

CREATE TABLE dia_libre (
  id INTEGER PRIMARY KEY,
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE, -- vacío: todos
  desde TEXT NOT NULL,
  hasta TEXT NOT NULL,
  CHECK (hasta >= desde)
);

-- Sesiones de dos días que también cuentan para el segundo
CREATE TABLE objetivo_sesion (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  dia TEXT NOT NULL,             -- día al que se añade su parte
  PRIMARY KEY (objetivo_id, sesion_id, dia)
);

CREATE TABLE proyecto_etiqueta (
  proyecto_id INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (proyecto_id, etiqueta_id)
);

CREATE TABLE sesion_etiqueta (
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (sesion_id, etiqueta_id)
);

-- Sin filas para una sesión: cuenta en cualquier programa
CREATE TABLE sesion_aplicacion (
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  aplicacion_id INTEGER NOT NULL REFERENCES aplicacion(id) ON DELETE CASCADE,
  PRIMARY KEY (sesion_id, aplicacion_id)
);

CREATE TABLE plantilla_aplicacion (
  plantilla_id INTEGER NOT NULL REFERENCES plantilla(id) ON DELETE CASCADE,
  aplicacion_id INTEGER NOT NULL REFERENCES aplicacion(id) ON DELETE CASCADE,
  PRIMARY KEY (plantilla_id, aplicacion_id)
);

CREATE TABLE plantilla_etiqueta (
  plantilla_id INTEGER NOT NULL REFERENCES plantilla(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (plantilla_id, etiqueta_id)
);

-- Configuración de la interfaz, guardada como JSON
CREATE TABLE calendario (
  id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, config TEXT NOT NULL);
CREATE TABLE grafica (
  id INTEGER PRIMARY KEY, orden INTEGER NOT NULL, config TEXT NOT NULL);
CREATE TABLE widget (
  id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, config TEXT NOT NULL);
CREATE TABLE exportacion (
  id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, config TEXT NOT NULL);
CREATE TABLE ajuste (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);

CREATE VIEW v_sesion AS
SELECT s.id, s.proyecto_id, s.modo, s.estado, s.inicio, s.fin,
  s.meta_minutos, s.meta_palabras, s.meta_tiempo_en, s.meta_palabras_en,
  t.total_s, t.pausa_s, t.total_s - t.pausa_s AS trabajado_s,
  (SELECT count(*) FROM tramo_foco f
    WHERE f.sesion_id = s.id AND f.papel = 'fuera') AS salidas,
  p.escritas, p.borradas, p.modificadas, p.pegadas,
  p.escritas + p.pegadas - p.borradas AS avance
FROM sesion s
JOIN (
  SELECT s2.id,
    unixepoch(coalesce(s2.fin, s2.ultima_senal))
      - unixepoch(s2.inicio) AS total_s,
    coalesce((SELECT sum(
        unixepoch(coalesce(pa.fin, s2.fin, s2.ultima_senal))
          - unixepoch(pa.inicio))
      FROM pausa pa WHERE pa.sesion_id = s2.id), 0) AS pausa_s
  FROM sesion s2
) t ON t.id = s.id
JOIN (
  SELECT s3.id,
    coalesce(sum(r.escritas), 0) AS escritas,
    coalesce(sum(r.borradas), 0) AS borradas,
    coalesce(sum(r.modificadas), 0) AS modificadas,
    coalesce(sum(r.pegadas), 0) AS pegadas
  FROM sesion s3
  LEFT JOIN registro_palabras r ON r.sesion_id = s3.id
  GROUP BY s3.id
) p ON p.id = s.id;
