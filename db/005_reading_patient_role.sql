CREATE FUNCTION require_reading_patient() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Serialize with account promotion, including requests authorized just before it.
  PERFORM 1 FROM users WHERE id = NEW.user_id AND role = 'patient' FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only patient accounts can own readings'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'readings_patient_role_check';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER readings_require_patient
BEFORE INSERT OR UPDATE ON readings
FOR EACH ROW EXECUTE FUNCTION require_reading_patient();
