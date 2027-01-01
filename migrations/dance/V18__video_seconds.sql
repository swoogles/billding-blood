-- How long each made video is, so the list can say which part of the song it covers before anyone opens it. Measured
-- as it's made, and once for those made before: 0 when it couldn't be. Only the Blood version reads and writes it.
ALTER TABLE videos ADD COLUMN seconds DOUBLE PRECISION;
