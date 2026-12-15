import mongoose from 'mongoose';

export function connectMongoDB(): void {
  mongoose
    .connect(process.env.MONGODB_URI!)
    .then(() => console.log('[DevGuard AI] MongoDB connected'))
    .catch((err: unknown) => {
      console.error('[DevGuard AI] MongoDB connection error:', err);
      process.exit(1);
    });
}
