import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

/**
 * Captures the raw request body as a Buffer on `req.rawBody`, then verifies
 * the GitHub HMAC SHA-256 webhook signature.
 *
 * Must be registered *before* `express.json()` on the webhook route so the
 * raw bytes are still accessible.
 *
 * Requirements: 3.1, 3.2
 */

// Extend Express's Request type to carry the raw body buffer.
declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}

/**
 * Middleware that buffers the raw request body and verifies the
 * `X-Hub-Signature-256` header using a constant-time HMAC comparison.
 */
export function verifySignature(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const chunks: Buffer[] = [];

  req.on('data', (chunk: Buffer) => {
    chunks.push(chunk);
  });

  req.on('end', () => {
    const rawBody = Buffer.concat(chunks);
    req.rawBody = rawBody;

    const signatureHeader = req.headers['x-hub-signature-256'] as
      | string
      | undefined;

    // Requirement 3.2: missing header → 401
    if (!signatureHeader) {
      res.status(401).json({ error: 'Missing signature' });
      return;
    }

    const secret = process.env.GITHUB_WEBHOOK_SECRET!;
    const expectedHex = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');
    const expected = Buffer.from(`sha256=${expectedHex}`);
    const received = Buffer.from(signatureHeader);

    // Constant-time comparison — buffers must be the same length first;
    // if lengths differ we know it fails but we still run a dummy compare
    // to avoid leaking length information via timing.
    let valid = false;
    if (expected.length === received.length) {
      valid = crypto.timingSafeEqual(expected, received);
    } else {
      // Perform a no-op timingSafeEqual with equal-length buffers so the
      // response time is not influenced by the length mismatch.
      crypto.timingSafeEqual(expected, expected);
      valid = false;
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid signature' });
      return;
    }

    next();
  });

  req.on('error', (err) => {
    console.error('[verifySignature] Request stream error:', err);
    res.status(400).json({ error: 'Bad request' });
  });
}
