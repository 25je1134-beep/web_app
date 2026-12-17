const REQUIRED_ENV_VARS = [
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GITHUB_CALLBACK_URL',
  'GITHUB_WEBHOOK_SECRET',
  'WEBHOOK_PUBLIC_URL',
  'GEMINI_API_KEY',
  'MONGODB_URI',
  'REDIS_URL',
  'SESSION_SECRET',
] as const;

export function validateEnv(): void {
  const missing = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    console.error(
      `[DevGuard AI] Missing required environment variables:\n  ${missing.join('\n  ')}\n` +
        `Please copy .env.example to .env and fill in the values.`
    );
    process.exit(1);
  }
}
