CREATE TABLE readings (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date date NOT NULL,
  slot text NOT NULL CHECK (slot IN ('morning', 'after_breakfast', 'after_lunch', 'after_dinner')),
  value integer NOT NULL CHECK (value BETWEEN 40 AND 600),
  CONSTRAINT readings_user_date_slot_key UNIQUE (user_id, date, slot)
);
