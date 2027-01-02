-- El tamaño de cada calendario: tres anchos y tres altos, del pequeño al grande
ALTER TABLE calendario ADD COLUMN ancho INTEGER NOT NULL DEFAULT 2 CHECK (ancho BETWEEN 1 AND 3);
ALTER TABLE calendario ADD COLUMN alto INTEGER NOT NULL DEFAULT 1 CHECK (alto BETWEEN 1 AND 3);

-- Los datos que se ven junto a los días, en su orden. Salen los que quepan
CREATE TABLE calendario_dato (
  calendario_id INTEGER NOT NULL REFERENCES calendario(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  dato TEXT NOT NULL CHECK (dato IN
    ('escritas', 'avance', 'tiempo', 'dias_escritos', 'media', 'mejor', 'por_hora', 'sesiones',
     'metas', 'proyectos', 'etiquetas', 'plantillas', 'campo')),
  campo_id INTEGER REFERENCES campo(id) ON DELETE CASCADE, -- cuál, si es un campo propio
  PRIMARY KEY (calendario_id, orden),
  CHECK ((dato = 'campo') = (campo_id IS NOT NULL))
);

INSERT INTO calendario_dato (calendario_id, orden, dato)
SELECT c.id, d.orden, d.dato FROM calendario c JOIN (
  SELECT 1 AS orden, 'escritas' AS dato UNION ALL SELECT 2, 'tiempo'
  UNION ALL SELECT 3, 'dias_escritos' UNION ALL SELECT 4, 'media' UNION ALL SELECT 5, 'mejor'
) d;
