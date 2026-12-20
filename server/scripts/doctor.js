import { pathToFileURL } from 'node:url';
import { createPool } from '../src/db.js';

export async function setDoctorAssignment(pool, action, doctorEmail, patientEmail) {
  if (!['assign', 'revoke'].includes(action) || !doctorEmail || !patientEmail) {
    throw new Error('Usage: pnpm doctor:access assign|revoke <doctor-email> <patient-email>');
  }
  const emails = [doctorEmail, patientEmail].map((email) => email.trim().toLowerCase());
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'SELECT id, email, role FROM users WHERE email = ANY($1) ORDER BY id FOR UPDATE',
      [emails],
    );
    const doctor = rows.find(({ email }) => email === emails[0]);
    const patient = rows.find(({ email }) => email === emails[1]);
    if (!doctor || !patient || doctor.id === patient.id || patient.role !== 'patient') {
      throw new Error('Use two existing accounts and select a patient account as the second account.');
    }

    if (action === 'assign') {
      if (doctor.role !== 'doctor') {
        const { rows: [status] } = await client.query(
          `SELECT EXISTS (SELECT 1 FROM readings WHERE user_id = $1)
            OR EXISTS (SELECT 1 FROM doctor_patients WHERE patient_id = $1) AS in_use`,
          [doctor.id],
        );
        if (status.in_use) throw new Error('Use a dedicated doctor account without readings or a doctor assignment.');
        await client.query("UPDATE users SET role = 'doctor' WHERE id = $1", [doctor.id]);
      }
      await client.query(
        'INSERT INTO doctor_patients (doctor_id, patient_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [doctor.id, patient.id],
      );
    } else {
      if (doctor.role !== 'doctor') throw new Error('The first account must have the doctor role.');
      await client.query('DELETE FROM doctor_patients WHERE doctor_id = $1 AND patient_id = $2', [doctor.id, patient.id]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool();
  try {
    await setDoctorAssignment(pool, ...process.argv.slice(2));
    console.log('Doctor access updated.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
