import { Schema, model, Document } from 'mongoose';

export interface IUser extends Document {
  githubId: string;
  login: string;
  avatarUrl: string;
  accessToken: string;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    githubId: { type: String, required: true },
    login: { type: String, required: true },
    avatarUrl: { type: String, required: true },
    accessToken: { type: String, required: true },
  },
  { timestamps: true }
);

UserSchema.index({ githubId: 1 }, { unique: true });

export const User = model<IUser>('User', UserSchema);
