-- Papelera: lo borrado se queda aquí hasta que caduca. Vacío: no está borrado. En UTC.
ALTER TABLE proyecto ADD COLUMN borrado_en TEXT;
ALTER TABLE sesion ADD COLUMN borrado_en TEXT;
ALTER TABLE plantilla ADD COLUMN borrado_en TEXT;
ALTER TABLE etiqueta ADD COLUMN borrado_en TEXT;

-- La meta que da la sesión por cumplida. Si está sin rellenar, manda la otra.
ALTER TABLE plantilla ADD COLUMN meta_principal TEXT NOT NULL DEFAULT 'palabras'
  CHECK (meta_principal IN ('palabras', 'tiempo'));
ALTER TABLE sesion ADD COLUMN meta_principal TEXT NOT NULL DEFAULT 'palabras'
  CHECK (meta_principal IN ('palabras', 'tiempo'));

-- Si al cumplirla se para el tiempo y se enseña el widget
ALTER TABLE plantilla ADD COLUMN interrumpir INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sesion ADD COLUMN interrumpir INTEGER NOT NULL DEFAULT 0;

-- Las palabras que cuentan: ni su sesión ni su proyecto están en la papelera. Los totales
-- se suman siempre con esta vista, nunca con la tabla.
CREATE VIEW v_registro AS
SELECT r.* FROM registro_palabras r
JOIN proyecto p ON p.id = r.proyecto_id AND p.borrado_en IS NULL
LEFT JOIN sesion s ON s.id = r.sesion_id
WHERE s.borrado_en IS NULL;

-- La misma vista de antes, sin las sesiones de la papelera
DROP VIEW v_sesion;
CREATE VIEW v_sesion AS
SELECT s.id, s.proyecto_id, s.modo, s.estado, s.inicio, s.fin,
  s.meta_minutos, s.meta_palabras, s.meta_tiempo_en, s.meta_palabras_en,
  t.total_s, t.pausa_s, t.total_s - t.pausa_s AS trabajado_s,
  (SELECT count(*) FROM tramo_foco f
    WHERE f.sesion_id = s.id AND f.papel = 'fuera'
      AND (SELECT a.papel FROM tramo_foco a
        WHERE a.sesion_id = s.id AND a.id < f.id
        ORDER BY a.id DESC LIMIT 1) <> 'fuera'
      AND NOT EXISTS (SELECT 1 FROM pausa pa
        WHERE pa.sesion_id = s.id AND pa.origen = 'manual'
          AND pa.inicio <= f.inicio
          AND (pa.fin IS NULL OR pa.fin > f.inicio))) AS salidas,
  p.escritas, p.borradas, p.modificadas, p.pegadas, p.ajuste,
  p.escritas + p.pegadas - p.borradas + p.ajuste AS avance
FROM sesion s
JOIN proyecto pr ON pr.id = s.proyecto_id AND pr.borrado_en IS NULL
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
) p ON p.id = s.id
WHERE s.borrado_en IS NULL;
