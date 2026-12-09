import { Router } from 'express';
import { Notification } from '../models/Messaging.js';
import { ah } from '../middleware/auth.js';

/** The signed-in user's in-app notifications (bell icon). */
const r = Router();

r.get('/', ah(async (req, res) => {
  const [items, unread] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(Math.min(Number(req.query.limit) || 50, 200)).lean(),
    Notification.countDocuments({ user: req.user._id, read: false }),
  ]);
  res.json({ items, unread });
}));
r.put('/read-all', ah(async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  res.json({ message: 'All marked as read' });
}));
r.put('/:id/read', ah(async (req, res) => {
  await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { read: true });
  res.json({ message: 'Marked as read' });
}));

export default r;
