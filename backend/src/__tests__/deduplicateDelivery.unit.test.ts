/**
 * Unit tests for deduplicateDelivery middleware using ioredis-mock
 * Requirements: 3.3, 3.4, 3.5
 */

import RedisMock from 'ioredis-mock';

// Create the mock client before jest.mock so the factory can close over it.
const mockRedis = new RedisMock();

jest.mock('../config/redis', () => ({
  redisClient: mockRedis,
}));

import { deduplicateDelivery } from '../middleware/deduplicateDelivery';
import type { Request, Response, NextFunction } from 'express';

function makeReq(deliveryId?: string): Request {
  return {
    headers: deliveryId ? { 'x-github-delivery': deliveryId } : {},
  } as unknown as Request;
}

function makeRes() {
  const res: Partial<Response> = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res as Response;
}

beforeEach(async () => {
  await mockRedis.flushall();
  jest.clearAllMocks();
});

describe('deduplicateDelivery middleware', () => {
  it('calls next() for the first (new) delivery ID', async () => {
    const req = makeReq('delivery-abc-123');
    const res = makeRes();
    const next: NextFunction = jest.fn();

    await deduplicateDelivery(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('returns 200 { status: "duplicate" } for a repeated delivery ID', async () => {
    const req = makeReq('delivery-abc-123');
    const res1 = makeRes();
    const res2 = makeRes();
    const next1: NextFunction = jest.fn();
    const next2: NextFunction = jest.fn();

    // First delivery — should pass through
    await deduplicateDelivery(req, res1, next1);
    expect(next1).toHaveBeenCalledTimes(1);

    // Second delivery with same ID — should be rejected
    await deduplicateDelivery(req, res2, next2);
    expect(next2).not.toHaveBeenCalled();
    expect(res2.status).toHaveBeenCalledWith(200);
    expect(res2.json).toHaveBeenCalledWith({ status: 'duplicate' });
  });

  it('calls next() when X-GitHub-Delivery header is absent (passthrough)', async () => {
    const req = makeReq(undefined);
    const res = makeRes();
    const next: NextFunction = jest.fn();

    await deduplicateDelivery(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });
});
