-- Un solo widget, con dos vistas: los objetivos, en el orden que se quiera, y la sesión.

ALTER TABLE widget_objetivo ADD COLUMN orden INTEGER NOT NULL DEFAULT 0;

-- El de la sesión (el 1) se queda con los objetivos de los demás, sin repetir ninguno: primero
-- los del widget más antiguo y, dentro de cada uno, como estaban en la lista
INSERT INTO widget_objetivo (widget_id, objetivo_id, orden)
SELECT 1, objetivo_id, row_number() OVER (ORDER BY min(widget_id), objetivo_id)
  FROM widget_objetivo GROUP BY objetivo_id;

-- Si no había ninguno, empieza con todos los que están en marcha
INSERT INTO widget_objetivo (widget_id, objetivo_id, orden)
SELECT 1, id, row_number() OVER (ORDER BY id)
  FROM objetivo
 WHERE archivado = 0 AND borrado_en IS NULL
   AND NOT EXISTS (SELECT 1 FROM widget_objetivo);

-- Primero sus listas: al actualizar, SQLite no borra en cadena
DELETE FROM widget_objetivo WHERE widget_id <> 1;
DELETE FROM widget WHERE tipo <> 'sesion';
