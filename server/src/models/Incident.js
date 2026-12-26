import mongoose from 'mongoose';
const incidentSchema = new mongoose.Schema({
  incidentKey: { type: String, unique: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, required: true, maxlength: 5000 },
  category: { type: String, default: 'Other' },
  priority: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
  status: { type: String, enum: ['open', 'in_progress', 'blocked', 'resolved'], default: 'open' },
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  team: { type: String, default: 'General' },
  dueAt: Date,
  escalated: { type: Boolean, default: false },
  resolvedAt: Date
}, { timestamps: true });
incidentSchema.pre('save', async function () {
  if (!this.incidentKey) {
    const count = await mongoose.model('Incident').countDocuments();
    this.incidentKey = `OPS-${String(count + 1).padStart(4, '0')}`;
  }
});
export default mongoose.model('Incident', incidentSchema);
