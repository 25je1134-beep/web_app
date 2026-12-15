import { Schema, model, Document, Types } from 'mongoose';

export interface IRepository extends Document {
  owner: Types.ObjectId;
  githubRepoId: number;
  fullName: string;
  webhookId: number;
  lastReviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const RepositorySchema = new Schema<IRepository>(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    githubRepoId: { type: Number, required: true },
    fullName: { type: String, required: true },
    webhookId: { type: Number, required: true },
    lastReviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

RepositorySchema.index({ owner: 1 });
RepositorySchema.index({ fullName: 1 }, { unique: true });

export const Repository = model<IRepository>('Repository', RepositorySchema);
