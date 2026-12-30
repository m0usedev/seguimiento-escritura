-- Cambiar lo que hay en cada día de un objetivo: juntar el trabajo de varios y corregir a qué
-- día se apunta lo que ya se ha hecho.

-- El trabajo de cuántos días se hace en ese. Con el de dos horas de días distintos, son 2
ALTER TABLE dia_escritura ADD COLUMN jornadas INTEGER NOT NULL DEFAULT 1 CHECK (jornadas > 0);

-- Lo hecho que en un objetivo se apunta a otro día, o que no cuenta. Las sesiones no cambian:
-- en el historial y en los demás objetivos siguen en su día
CREATE TABLE objetivo_traslado (
  id INTEGER PRIMARY KEY,
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  sesion_id INTEGER REFERENCES sesion(id) ON DELETE CASCADE, -- vacío: lo añadido a mano
  dia TEXT NOT NULL,             -- el suyo de verdad
  a TEXT NOT NULL,               -- al que se apunta
  quitado INTEGER NOT NULL DEFAULT 0 -- si se ha quitado de ese día, y entonces no cuenta
);
CREATE UNIQUE INDEX objetivo_traslado_unico
  ON objetivo_traslado (objetivo_id, coalesce(sesion_id, 0), dia);
