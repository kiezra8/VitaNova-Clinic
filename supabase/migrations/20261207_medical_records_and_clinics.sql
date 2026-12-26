-- VitaNova: medical_records table (the app writes to it; it was missing from the database).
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


ALTER TABLE medical_records ENABLE ROW LEVEL SECURITY;

-- Same open access model as the other VitaNova tables (messages, call_logs, vital_records).
DROP POLICY IF EXISTS "medical_records all" ON medical_records;
CREATE POLICY "medical_records all" ON medical_records FOR ALL USING (true) WITH CHECK (true);

-- Clinics are stored in Supabase Storage (site/clinics.json), so no table is needed for them.
Mak