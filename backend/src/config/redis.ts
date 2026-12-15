import Redis from 'ioredis';

const redisClient = new Redis(process.env.REDIS_URL!);

redisClient.on('connect', () => {
  console.log('[DevGuard AI] Redis connected');
});

redisClient.on('error', (err: unknown) => {
  console.error('[DevGuard AI] Redis error:', err);
});

export { redisClient };
