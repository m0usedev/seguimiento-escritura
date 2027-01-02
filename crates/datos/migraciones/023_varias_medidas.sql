-- Una gráfica puede enseñar varias medidas, cada una con su forma y su color. Pasan a su tabla.
-- El tipo dice cómo se coloca todo: «ejes» son las barras, las líneas y las áreas, que se mezclan
CREATE TABLE grafica_nueva (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'ejes' CHECK (tipo IN
    ('ejes', 'dispersion', 'cifra', 'tabla', 'circular', 'mapa_calor')),
  agrupacion TEXT NOT NULL DEFAULT 'dia' CHECK (agrupacion IN
    ('hora', 'dia_semana', 'dia', 'semana', 'mes', 'proyecto', 'etiqueta', 'plantilla',
     'aplicacion')),
  -- Sus filtros, que se suman a los del panel. Desvinculada, solo cuentan los suyos
  proyecto_id INTEGER REFERENCES proyecto(id) ON DELETE CASCADE,
  plantilla_id INTEGER REFERENCES plantilla(id) ON DELETE CASCADE,
  desvinculada INTEGER NOT NULL DEFAULT 0 CHECK (desvinculada IN (0, 1)),
  ancho INTEGER NOT NULL DEFAULT 2 CHECK (ancho BETWEEN 1 AND 3),
  alto INTEGER NOT NULL DEFAULT 1 CHECK (alto BETWEEN 1 AND 3),
  orden INTEGER NOT NULL,        -- común con los calendarios: comparten la misma zona
  borrado_en TEXT
);

-- Lo que enseña cada una, en su orden
CREATE TABLE grafica_medida (
  grafica_id INTEGER NOT NULL REFERENCES grafica(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  medida TEXT NOT NULL CHECK (medida IN
    ('escritas', 'borradas', 'modificadas', 'pegadas', 'avance', 'tiempo', 'pausa', 'sesiones',
     'salidas', 'fuera', 'ritmo', 'metas', 'campo')),
  campo_id INTEGER REFERENCES campo(id) ON DELETE CASCADE, -- cuál, si es un campo propio
  calculo TEXT NOT NULL DEFAULT 'suma'
    CHECK (calculo IN ('suma', 'media', 'maximo', 'acumulado')),
  forma TEXT NOT NULL DEFAULT 'barras' CHECK (forma IN ('barras', 'lineas', 'area')),
  color TEXT,                    -- vacío: el que le toca por su orden
  PRIMARY KEY (grafica_id, orden),
  CHECK ((medida = 'campo') = (campo_id IS NOT NULL))
);

INSERT INTO grafica_medida
SELECT id, 1, medida, campo_id, calculo,
  CASE WHEN tipo IN ('lineas', 'area') THEN tipo ELSE 'barras' END, color
FROM grafica;

-- Las gráficas estaban debajo de los calendarios: van detrás de ellos, en el orden que tenían
INSERT INTO grafica_nueva
SELECT id, nombre, CASE WHEN tipo IN ('barras', 'lineas', 'area') THEN 'ejes' ELSE tipo END,
  agrupacion, proyecto_id, plantilla_id, desvinculada, ancho, alto,
  orden + (SELECT coalesce(max(orden), 0) FROM calendario), borrado_en
FROM grafica;

DROP TABLE grafica;
ALTER TABLE grafica_nueva RENAME TO grafica;
