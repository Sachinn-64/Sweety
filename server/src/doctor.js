import { Router } from 'express';
import { HttpError } from './errors.js';
import { createReportHandler } from './reports.js';

export function createDoctorRouter(pool, today, cache) {
  const routes = Router();

  routes.get('/patients', async (request, response) => {
    const { rows } = await pool.query(
      `SELECT users.id, users.name, users.email
       FROM doctor_patients JOIN users ON users.id = patient_id
       WHERE doctor_id = $1 AND users.role = 'patient'
       ORDER BY users.name, users.id`,
      [request.user.id],
    );
    response.json({ patients: rows });
  });

  routes.get('/patients/:id/reports', async (request, _response, next) => {
    const { id } = request.params;
    if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) {
      throw new HttpError(404, 'Patient not found.');
    }
    const { rowCount } = await pool.query(
      `SELECT 1 FROM doctor_patients JOIN users ON users.id = patient_id
       WHERE doctor_id = $1 AND patient_id = $2 AND users.role = 'patient'`,
      [request.user.id, id],
    );
    if (!rowCount) throw new HttpError(404, 'Patient not found.');
    next();
  }, createReportHandler(pool, today, cache, (request) => Number(request.params.id)));

  return routes;
}
