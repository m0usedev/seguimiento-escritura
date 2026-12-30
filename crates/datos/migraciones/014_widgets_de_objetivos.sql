-- Los widgets de objetivos: cada uno con su chincheta y los objetivos que enseña.

-- Hasta ahora solo había una chincheta, y estaba con los ajustes
ALTER TABLE widget ADD COLUMN fijado INTEGER NOT NULL DEFAULT 0 CHECK (fijado IN (0, 1));
UPDATE widget SET fijado = 1
 WHERE tipo = 'sesion' AND EXISTS
   (SELECT 1 FROM ajuste WHERE clave = 'widget_fijado' AND valor = '1');
DELETE FROM ajuste WHERE clave = 'widget_fijado';

-- Se enseñan en el orden de la lista de objetivos, así que aquí no hace falta ninguno
CREATE TABLE widget_objetivo (
  widget_id INTEGER NOT NULL REFERENCES widget(id) ON DELETE CASCADE,
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  PRIMARY KEY (widget_id, objetivo_id)
);
CREATE INDEX i_widget_objetivo ON widget_objetivo (objetivo_id);
