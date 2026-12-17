/**
 * Unit tests for verifySignature middleware
 * Requirements: 3.1, 3.2
 */

import { EventEmitter } from 'events';
import crypto from 'crypto';
import { verifySignature } from '../middleware/verifySignature';
import type { Request, Response, NextFunction } from 'express';

const SECRET = 'test-webhook-secret';

function makeSignature(body: Buffer, secret: string): string {
  const hex = crypto.createHmac('sha256', secret).update(body).digest('hex');
  return `sha256=${hex}`;
}

function makeReq(body: Buffer, signatureHeader?: string): Request {
  const emitter = new EventEmitter() as unknown as Request;
  (emitter as unknown as Record<string, unknown>).headers = signatureHeader !== undefined
    ? { 'x-hub-signature-256': signatureHeader }
    : {};
  return emitter;
}

function makeRes() {
  const res: Partial<Response> = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res as Response;
}

beforeAll(() => {
  process.env.GITHUB_WEBHOOK_SECRET = SECRET;
});

afterAll(() => {
  delete process.env.GITHUB_WEBHOOK_SECRET;
});

describe('verifySignature middleware', () => {
  it('calls next() for a valid signature', (done) => {
    const body = Buffer.from('{"action":"opened"}');
    const sig = makeSignature(body, SECRET);
    const req = makeReq(body, sig);
    const res = makeRes();
    const next: NextFunction = jest.fn(() => {
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
      done();
    });

    verifySignature(req, res, next);

    // Simulate streaming the body
    setImmediate(() => {
      req.emit('data', body);
      req.emit('end');
    });
  });

  it('returns 401 JSON for a tampered body', (done) => {
    const realBody = Buffer.from('{"action":"opened"}');
    const tamperedBody = Buffer.from('{"action":"TAMPERED"}');
    // Sign with real body, send tampered body
    const sig = makeSignature(realBody, SECRET);
    const req = makeReq(tamperedBody, sig);
    const res = makeRes();
    const next: NextFunction = jest.fn();

    verifySignature(req, res, next);

    setImmediate(() => {
      req.emit('data', tamperedBody);
      req.emit('end');

      setImmediate(() => {
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith({ error: 'Invalid signature' });
        done();
      });
    });
  });

  it('returns 401 JSON when X-Hub-Signature-256 header is absent', (done) => {
    const body = Buffer.from('{"action":"opened"}');
    const req = makeReq(body, undefined);
    const res = makeRes();
    const next: NextFunction = jest.fn();

    verifySignature(req, res, next);

    setImmediate(() => {
      req.emit('data', body);
      req.emit('end');

      setImmediate(() => {
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith({ error: 'Missing signature' });
        done();
      });
    });
  });
});
