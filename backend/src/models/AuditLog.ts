import { Schema, model, Document } from 'mongoose';

export interface IFinding {
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  category: 'security' | 'quality' | 'edge-case' | 'performance' | 'other';
  file: string;
  line: number | null;
  description: string;
  suggestion: string;
}

export interface IAuditLog extends Document {
  repoFullName: string;
  prNumber: number;
  prTitle: string;
  headSha: string;
  deliveryId: string;
  status: 'success' | 'partial' | 'error';
  findings: IFinding[];
  errorMessage: string | null;
  geminiModel: string;
  diffCharCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const FindingSchema = new Schema<IFinding>(
  {
    title: { type: String, required: true },
    severity: {
      type: String,
      enum: ['critical', 'high', 'medium', 'low', 'info'],
      required: true,
    },
    category: {
      type: String,
      enum: ['security', 'quality', 'edge-case', 'performance', 'other'],
      required: true,
    },
    file: { type: String, required: true },
    line: { type: Number, default: null },
    description: { type: String, required: true },
    suggestion: { type: String, required: true },
  },
  { _id: false }
);

const AuditLogSchema = new Schema<IAuditLog>(
  {
    repoFullName: { type: String, required: true },
    prNumber: { type: Number, required: true },
    prTitle: { type: String, required: true },
    headSha: { type: String, required: true },
    deliveryId: { type: String, required: true },
    status: {
      type: String,
      enum: ['success', 'partial', 'error'],
      required: true,
    },
    findings: { type: [FindingSchema], default: [] },
    errorMessage: { type: String, default: null },
    geminiModel: { type: String, required: true },
    diffCharCount: { type: Number, required: true },
  },
  { timestamps: true }
);

AuditLogSchema.index({ repoFullName: 1, createdAt: -1 });
AuditLogSchema.index({ deliveryId: 1 }, { unique: true });

export const AuditLog = model<IAuditLog>('AuditLog', AuditLogSchema);
