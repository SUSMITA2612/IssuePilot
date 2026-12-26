import mongoose from 'mongoose';
const commentSchema = new mongoose.Schema({
  incident: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', required: true },
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  message: { type: String, required: true, maxlength: 2000 }
}, { timestamps: true });
export default mongoose.model('Comment', commentSchema);
