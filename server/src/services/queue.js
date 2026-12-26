import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import Incident from '../models/Incident.js';
import Notification from '../models/Notification.js';
let connection, escalationQueue;
export function initQueue(io) {
  if (!process.env.REDIS_URL) { console.log('REDIS_URL not set: escalation queue disabled.'); return; }
  connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
  escalationQueue = new Queue('incident-escalations', { connection });
  new Worker('incident-escalations', async job => {
    const incident = await Incident.findById(job.data.incidentId);
    if (!incident || incident.status === 'resolved' || incident.escalated) return;
    incident.escalated = true; await incident.save();
    const recipients = await (await import('../models/User.js')).default.find({ role: { $in: ['admin', 'lead'] }, isActive: true });
    const notes = await Notification.insertMany(recipients.map(user => ({ user: user._id, incident: incident._id, message: `${incident.incidentKey} has passed its response deadline and needs attention.` })));
    io.emit('incident:escalated', { incidentId: incident._id, incidentKey: incident.incidentKey, priority: incident.priority });
    recipients.forEach((u, i) => io.to(`user:${u._id}`).emit('notification:new', notes[i]));
  }, { connection });
  console.log('BullMQ escalation worker ready');
}
export async function scheduleEscalation(incident) {
  if (!escalationQueue || !incident.dueAt) return;
  const delay = Math.max(0, new Date(incident.dueAt).getTime() - Date.now());
  await escalationQueue.add('escalate-incident', { incidentId: incident._id.toString() }, { delay, jobId: `escalate-${incident._id}`, removeOnComplete: true, removeOnFail: 100 });
}
export async function cancelEscalation(incidentId) {
  if (!escalationQueue) return;
  const job = await escalationQueue.getJob(`escalate-${incidentId}`);
  if (job) await job.remove();
}
