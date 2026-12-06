ALTER TABLE winext.users ADD COLUMN avatar_jpeg bytea
  CHECK (octet_length(avatar_jpeg) BETWEEN 4 AND 49152);
