import { Router } from 'express';
import { ah, HttpError } from '../middleware/auth.js';
import { sendExcel } from '../utils/excel.js';
import { LEAD_REPORT_ACCESS, leadHandlers } from '../utils/leadReports.js';

/** Excel reports: lead sources, campaigns, counsellors, stages, follow-ups, calls, lost leads, applications and payments. */
const r = Router();

r.get('/', (req, res) => res.json(Object.keys(LEAD_REPORT_ACCESS).filter((k) => LEAD_REPORT_ACCESS[k].includes(req.user.role))));

r.get('/:type', ah(async (req, res) => {
  const { type } = req.params;
  const handler = leadHandlers[type];
  if (!handler) throw new HttpError(404, 'Report not found');
  if (!LEAD_REPORT_ACCESS[type].includes(req.user.role)) throw new HttpError(403, 'You cannot run this report');
  await sendExcel(res, await handler(req));
}));

export default r;
