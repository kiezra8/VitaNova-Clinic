-- VitaNova: tables the app writes to that were missing from the database.
-- Run once in Supabase Dashboard → SQL Editor.

CREATE TABLE IF NOT EXISTS medical_records (
  id            TEXT PRIMARY KEY,
  patient_id    TEXT NOT NULL,
  recorded_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  category      TEXT NOT NULL,
  title         TEXT NOT NULL,
  description   TEXT DEFAULT '',
  doctor_name   TEXT DEFAULT '',
  doctor_role   TEXT DEFAULT '',
  clinic_branch TEXT DEFAULT '',
  attachments   JSONB DEFAULT '[]'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS medical_records_patient_idx ON medical_records (patient_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS nearby_clinics (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  address         TEXT DEFAULT '',
  city            TEXT DEFAULT '',
  latitude        DOUBLE PRECISION,
  longitude       DOUBLE PRECISION,
  image_url       TEXT,
  phone           TEXT DEFAULT '',
  operating_hours TEXT DEFAULT 'Open Daily',
  services        JSONB DEFAULT '[]'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE medical_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE nearby_clinics  ENABLE ROW LEVEL SECURITY;

-- Same open access model as the other VitaNova tables (messages, call_logs, vital_records).
DROP POLICY IF EXISTS "medical_records all" ON medical_records;
CREATE POLICY "medical_records all" ON medical_records FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "nearby_clinics read" ON nearby_clinics;
CREATE POLICY "nearby_clinics read" ON nearby_clinics FOR SELECT USING (true);
DROP POLICY IF EXISTS "nearby_clinics write" ON nearby_clinics;
CREATE POLICY "nearby_clinics write" ON nearby_clinics FOR ALL USING (true) WITH CHECK (true);
