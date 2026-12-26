import { Router } from 'express';
import User from '../models/User.js';
import { protect, allow } from '../middleware/auth.js';
const router = Router();
router.get('/', protect, async (req, res, next) => {
  try { const users = await User.find({ isActive: true }).select('name email role team').sort('name'); res.json(users); } catch (e) { next(e); }
});
router.patch('/:id/role', protect, allow('admin'), async (req, res, next) => {
  try { if (!['admin','lead','engineer','reporter'].includes(req.body.role)) return res.status(400).json({ message: 'Invalid role' }); const user = await User.findByIdAndUpdate(req.params.id, { role: req.body.role }, { new: true }).select('name email role team'); if (!user) return res.status(404).json({ message: 'User not found' }); res.json(user); } catch (e) { next(e); }
});
export default router;
