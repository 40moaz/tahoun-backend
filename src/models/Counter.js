import mongoose from 'mongoose';

const { Schema } = mongoose;

const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 1000 },
});

export const Counter = mongoose.model('Counter', counterSchema);

export async function getNextOrderNumber(session = null) {
  const options = { new: true, upsert: true };
  if (session) options.session = session;

  const counter = await Counter.findOneAndUpdate(
    { _id: 'order_seq' },
    { $inc: { seq: 1 } },
    options
  );
  return `TH-${counter.seq}`;
}
