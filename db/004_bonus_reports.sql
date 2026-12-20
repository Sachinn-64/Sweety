ALTER TABLE users
  ADD COLUMN role text NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'doctor')),
  ADD COLUMN report_revision uuid NOT NULL DEFAULT gen_random_uuid();

CREATE TABLE doctor_patients (
  doctor_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  patient_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (doctor_id, patient_id),
  CHECK (doctor_id <> patient_id)
);

CREATE FUNCTION revise_reading_reports() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'DELETE' THEN
    UPDATE users SET report_revision = gen_random_uuid() WHERE id = NEW.user_id;
  END IF;
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.user_id <> NEW.user_id) THEN
    UPDATE users SET report_revision = gen_random_uuid() WHERE id = OLD.user_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER readings_revise_reports
AFTER INSERT OR UPDATE OR DELETE ON readings
FOR EACH ROW EXECUTE FUNCTION revise_reading_reports();
