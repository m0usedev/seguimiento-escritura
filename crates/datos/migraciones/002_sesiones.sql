-- Fase 2: la alarma de cada sesión y los ajustes por separado.

ALTER TABLE plantilla ADD COLUMN volumen INTEGER NOT NULL DEFAULT 70;

-- Copiados al empezar, para no perder la alarma si hay que recuperar la sesión
ALTER TABLE sesion ADD COLUMN sonido TEXT;
ALTER TABLE sesion ADD COLUMN volumen INTEGER NOT NULL DEFAULT 70;

-- «ajuste» es lo que se corrige con el total del editor. Suma en el avance, pero no son
-- palabras escritas ni borradas.
DROP VIEW v_sesion;
CREATE VIEW v_sesion AS
SELECT s.id, s.proyecto_id, s.modo, s.estado, s.inicio, s.fin,
  s.meta_minutos, s.meta_palabras, s.meta_tiempo_en, s.meta_palabras_en,
  t.total_s, t.pausa_s, t.total_s - t.pausa_s AS trabajado_s,
  (SELECT count(*) FROM tramo_foco f
    WHERE f.sesion_id = s.id AND f.papel = 'fuera') AS salidas,
  p.escritas, p.borradas, p.modificadas, p.pegadas, p.ajuste,
  p.escritas + p.pegadas - p.borradas + p.ajuste AS avance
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
    coalesce(sum(r.escritas) FILTER (WHERE r.origen <> 'ajuste'), 0) AS escritas,
    coalesce(sum(r.borradas) FILTER (WHERE r.origen <> 'ajuste'), 0) AS borradas,
    coalesce(sum(r.modificadas), 0) AS modificadas,
    coalesce(sum(r.pegadas), 0) AS pegadas,
    coalesce(sum(r.escritas - r.borradas) FILTER (WHERE r.origen = 'ajuste'), 0) AS ajuste
  FROM sesion s3
  LEFT JOIN registro_palabras r ON r.sesion_id = s3.id
  GROUP BY s3.id
) p ON p.id = s.id;
