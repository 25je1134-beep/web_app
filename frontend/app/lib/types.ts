export type Severity =
  | "critical"
  | "high"
  | "medium"
  | "low"
  | "info";

export type Finding = {
  title: string;
  severity: Severity;
  category: "security" | "quality" | "edge-case" | "performance" | "other";
  file: string;
  line: number | null;
  description: string;
  suggestion: string;
};

export type Repository = {
  _id: string;
  githubRepoId: number;
  fullName: string;
  webhookId: number;
  lastReviewedAt: string | null;
  createdAt: string;
};

export type AuditLog = {
  _id: string;
  repoFullName: string;
  prNumber: number;
  prTitle: string;
  headSha: string;
  status: "success" | "partial" | "error";
  findings: Finding[];
  errorMessage: string | null;
  geminiModel: string;
  diffCharCount: number;
  createdAt: string;
};

export type StatusLogEntry = Pick<
  AuditLog,
  | "_id"
  | "repoFullName"
  | "prNumber"
  | "prTitle"
  | "status"
  | "errorMessage"
  | "createdAt"
>;
