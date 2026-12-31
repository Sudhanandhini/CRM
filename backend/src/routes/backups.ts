import { Router } from 'express';
import { ah, allow, grant, protect, HttpError } from '../middleware/auth.js';
import { backupState, ensureDailyBackup, history, storage } from '../utils/backups.js';

const router = Router();
router.use(protect, grant('backups'), allow('admin'));
router.get('/', ah(async (_req, res) => {
  res.json({ ...backupState(), files: await history() });
}));
router.post('/', ah(async (_req, res) => {
  await ensureDailyBackup();
  res.sendStatus(204);
}));
router.get('/:day', ah(async (req, res) => {
  const { day } = req.params;
  if (!(await history()).some(f => f.day === day)) throw new HttpError(404, 'Backup unavailable');
  res.download(day + '.vqbackup', 'CRM-' + day + '.vqbackup', { root: storage(), cacheControl: false });
}));
export default router;
