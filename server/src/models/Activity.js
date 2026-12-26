import mongoose from 'mongoose';
const activitySchema = new mongoose.Schema({
  incident: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', required: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true },
  details: { type: String, default: '' }
}, { timestamps: true });
export default mongoose.model('Activity', activitySchema);
