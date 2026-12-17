import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

/**
 * Captures the raw request body as a Buffer on `req.rawBody`, then verifies
 * the GitHub HMAC SHA-256 webhook signature.
 *
 * The webhook route captures the raw body with `express.raw()` before this
 * middleware runs, so parsed JSON can never replace the signed bytes.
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
  const verify = (rawBody: Buffer): void => {
    req.rawBody = rawBody;

    const signatureHeader = req.headers['x-hub-signature-256'] as
      | string
      | undefined;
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

    let valid = false;
    if (expected.length === received.length) {
      valid = crypto.timingSafeEqual(expected, received);
    } else {
      crypto.timingSafeEqual(expected, expected);
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid signature' });
      return;
    }

    next();
  };

  // express.raw() captures the unmodified bytes before JSON parsing.
  if (Buffer.isBuffer(req.body)) {
    verify(req.body);
    return;
  }

  // Keep the middleware usable in focused tests and non-router integrations.
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => verify(Buffer.concat(chunks)));
  req.on('error', (err) => {
    console.error('[verifySignature] Request stream error:', err);
    res.status(400).json({ error: 'Bad request' });
  });
}
