import { Router } from 'express';
import Incident from '../models/Incident.js';
import Activity from '../models/Activity.js';
import Comment from '../models/Comment.js';
import Notification from '../models/Notification.js';
import { protect, allow } from '../middleware/auth.js';
import { scheduleEscalation, cancelEscalation } from '../services/queue.js';
const router = Router();
const populate = q => q.populate('reportedBy', 'name email role').populate('assignedTo', 'name email role');
async function log(incident, actor, action, details, io) {
  const activity = await Activity.create({ incident: incident._id, actor: actor._id, action, details });
  io.emit('incident:updated', { incidentId: incident._id, incidentKey: incident.incidentKey, action });
  return activity;
}
router.get('/', protect, async (req, res, next) => {
  try {
    const { status, priority, search, mine } = req.query; const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (priority && priority !== 'all') filter.priority = priority;
    const clauses = [];
    if (search) clauses.push({ $or: [{ title: { $regex: search, $options: 'i' } }, { incidentKey: { $regex: search, $options: 'i' } }] });
    if (mine === 'true') clauses.push({ $or: [{ reportedBy: req.user._id }, { assignedTo: req.user._id }] });
    if (clauses.length) filter.$and = clauses;
    const incidents = await populate(Incident.find(filter).sort({ createdAt: -1 })); res.json(incidents);
  } catch (e) { next(e); }
});
router.post('/', protect, async (req, res, next) => {
  try {
    const { title, description, priority = 'medium', category = 'Other', team = req.user.team, assignedTo } = req.body;
    if (!title?.trim() || !description?.trim()) return res.status(400).json({ message: 'Title and description are required.' });
    const mins = { critical: 5, high: 15, medium: 60, low: 240 }[priority] || 60;
    let validAssignee = null;
    if (assignedTo) {
      if (!['admin', 'lead'].includes(req.user.role)) return res.status(403).json({ message: 'Only leads and admins can assign incidents.' });
      const User = (await import('../models/User.js')).default;
      const assignee = await User.findOne({ _id: assignedTo, isActive: true, role: { $in: ['engineer', 'lead', 'admin'] } });
      if (!assignee) return res.status(400).json({ message: 'Choose an active engineer, lead or admin.' });
      validAssignee = assignee._id;
    }
    const incident = await Incident.create({ title: title.trim(), description: description.trim(), priority, category, team, reportedBy: req.user._id, assignedTo: validAssignee, dueAt: new Date(Date.now() + mins * 60000) });
    await log(incident, req.user, 'created', 'Incident reported', req.app.get('io'));
    if (assignedTo) { const n = await Notification.create({ user: assignedTo, incident: incident._id, message: `${incident.incidentKey} has been assigned to you.` }); req.app.get('io').to(`user:${assignedTo}`).emit('notification:new', n); }
    await scheduleEscalation(incident);
    res.status(201).json(await populate(Incident.findById(incident._id)));
  } catch (e) { next(e); }
});
router.get('/:id', protect, async (req, res, next) => {
  try {
    const incident = await populate(Incident.findById(req.params.id)); if (!incident) return res.status(404).json({ message: 'Incident not found' });
    const [activities, comments] = await Promise.all([Activity.find({ incident: incident._id }).populate('actor','name role').sort({ createdAt: -1 }), Comment.find({ incident: incident._id }).populate('author','name role').sort({ createdAt: 1 })]);
    res.json({ incident, activities, comments });
  } catch (e) { next(e); }
});
router.patch('/:id', protect, async (req, res, next) => {
  try {
    const incident = await Incident.findById(req.params.id); if (!incident) return res.status(404).json({ message: 'Incident not found' });
    const canManage = ['admin','lead'].includes(req.user.role);
    if (req.body.assignedTo !== undefined) {
      if (!canManage) return res.status(403).json({ message: 'Only leads and admins can assign incidents.' });
      if (req.body.assignedTo) {
        const User = (await import('../models/User.js')).default;
        const assignee = await User.findOne({ _id: req.body.assignedTo, isActive: true, role: { $in: ['engineer', 'lead', 'admin'] } });
        if (!assignee) return res.status(400).json({ message: 'Choose an active engineer, lead or admin.' });
        incident.assignedTo = assignee._id;
      } else incident.assignedTo = null;
    }
    if (req.body.status !== undefined) {
      if (!['open','in_progress','blocked','resolved'].includes(req.body.status)) return res.status(400).json({ message: 'Invalid status' });
      if (!canManage && String(incident.assignedTo) !== String(req.user._id)) return res.status(403).json({ message: 'Only the assigned engineer or a lead can update this incident.' });
      incident.status = req.body.status; incident.resolvedAt = req.body.status === 'resolved' ? new Date() : null;
    }
    if (req.body.priority !== undefined) { if (!canManage) return res.status(403).json({ message: 'Only leads and admins can change priority.' }); if (!['low','medium','high','critical'].includes(req.body.priority)) return res.status(400).json({ message: 'Invalid priority' }); incident.priority = req.body.priority; }
    await incident.save();
    const action = req.body.status ? `status changed to ${incident.status.replace('_',' ')}` : req.body.assignedTo !== undefined ? 'assignment updated' : 'incident updated';
    await log(incident, req.user, action, '', req.app.get('io'));
    if (incident.status === 'resolved') await cancelEscalation(incident._id);
    res.json(await populate(Incident.findById(incident._id)));
  } catch (e) { next(e); }
});
router.post('/:id/comments', protect, async (req, res, next) => {
  try { if (!req.body.message?.trim()) return res.status(400).json({ message: 'Comment cannot be empty' }); const incident = await Incident.findById(req.params.id); if (!incident) return res.status(404).json({ message: 'Incident not found' }); const comment = await Comment.create({ incident: incident._id, author: req.user._id, message: req.body.message.trim() }); await comment.populate('author','name role'); req.app.get('io').emit('incident:comment', { incidentId: incident._id }); res.status(201).json(comment); } catch (e) { next(e); }
});
router.delete('/:id', protect, allow('admin'), async (req, res, next) => {
  try { const incident = await Incident.findByIdAndDelete(req.params.id); if (!incident) return res.status(404).json({ message: 'Incident not found' }); await Promise.all([Activity.deleteMany({ incident: incident._id }), Comment.deleteMany({ incident: incident._id })]); await cancelEscalation(incident._id); req.app.get('io').emit('incident:deleted', { incidentId: incident._id }); res.json({ message: 'Incident deleted' }); } catch (e) { next(e); }
});
export default router;
