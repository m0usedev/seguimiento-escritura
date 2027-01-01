-- La meta principal puede ser «ninguna»: las dos metas avisan, pero no dan la sesión por
-- cumplida. SQLite no deja cambiar lo que admite una columna, así que se hace otra, se copia
-- lo que había y se le pone su nombre.
ALTER TABLE plantilla ADD COLUMN principal_nueva TEXT NOT NULL DEFAULT 'palabras'
  CHECK (principal_nueva IN ('palabras', 'tiempo', 'ninguna'));
UPDATE plantilla SET principal_nueva = meta_principal;
ALTER TABLE plantilla DROP COLUMN meta_principal;
ALTER TABLE plantilla RENAME COLUMN principal_nueva TO meta_principal;

ALTER TABLE sesion ADD COLUMN principal_nueva TEXT NOT NULL DEFAULT 'palabras'
  CHECK (principal_nueva IN ('palabras', 'tiempo', 'ninguna'));
UPDATE sesion SET principal_nueva = meta_principal;
ALTER TABLE sesion DROP COLUMN meta_principal;
ALTER TABLE sesion RENAME COLUMN principal_nueva TO meta_principal;
