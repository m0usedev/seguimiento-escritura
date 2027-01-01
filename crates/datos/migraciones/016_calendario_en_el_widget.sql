-- El calendario pequeño del widget, que se ordena junto con los objetivos.

-- Su puesto, con la misma numeración que `widget_objetivo.orden`. Vacío: no se enseña
ALTER TABLE widget ADD COLUMN orden_calendario INTEGER;
