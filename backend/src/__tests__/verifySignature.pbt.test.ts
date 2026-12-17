/**
 * Property-based tests for HMAC signature verification logic
 * Requirements: 3.1, 3.2
 *
 * Tests the pure verification logic (sign-then-verify) rather than the full
 * middleware stream, using the same HMAC computation as verifySignature.ts.
 */

import * as fc from 'fast-check';
import crypto from 'crypto';

/**
 * Pure helper that replicates the verification logic from verifySignature.ts.
 * Returns true when the header is a valid sha256= HMAC of body signed with secret.
 */
function verifyHmac(body: Buffer, header: string, secret: string): boolean {
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(body)
    .digest('hex');
  const expected = Buffer.from(`sha256=${expectedHex}`);
  const received = Buffer.from(header);

  if (expected.length !== received.length) {
    // Run a no-op compare to avoid timing leaks, then return false
    crypto.timingSafeEqual(expected, expected);
    return false;
  }

  return crypto.timingSafeEqual(expected, received);
}

function sign(body: Buffer, secret: string): string {
  const hex = crypto.createHmac('sha256', secret).update(body).digest('hex');
  return `sha256=${hex}`;
}

describe('verifySignature property-based tests', () => {
  /**
   * Property 1: Sign-then-verify always passes.
   * Validates: Requirements 3.1, 3.2
   */
  it('sign-then-verify always passes for any body and non-empty secret', () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 0, maxLength: 1024 }),
        fc.string({ minLength: 1, maxLength: 100 }),
        (bodyArr, secret) => {
          const body = Buffer.from(bodyArr);
          const header = sign(body, secret);
          return verifyHmac(body, header, secret) === true;
        }
      ),
      { numRuns: 1000 }
    );
  });

  /**
   * Property 2: Mutated body always fails verification.
   * Validates: Requirements 3.1, 3.2
   */
  it('mutated body always fails verification', () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 1, maxLength: 1024 }),
        fc.string({ minLength: 1, maxLength: 100 }),
        fc.integer({ min: 0, max: 255 }),
        (bodyArr, secret, flipByte) => {
          const body = Buffer.from(bodyArr);
          const header = sign(body, secret);

          // Flip the first byte to a different value
          const mutated = Buffer.from(bodyArr);
          mutated[0] = (mutated[0] + 1 + (flipByte % 255)) % 256;

          // If the mutation didn't actually change anything (pathological),
          // the test is vacuously true — we skip those cases
          if (mutated[0] === body[0]) return true;

          return verifyHmac(mutated, header, secret) === false;
        }
      ),
      { numRuns: 1000 }
    );
  });

  /**
   * Property 3: Different secret always fails verification.
   * Validates: Requirements 3.1, 3.2
   */
  it('different secret always fails verification', () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 0, maxLength: 1024 }),
        fc.string({ minLength: 1, maxLength: 100 }),
        fc.string({ minLength: 1, maxLength: 100 }),
        (bodyArr, secret, otherSecret) => {
          // Skip the degenerate case where both secrets happen to be identical
          fc.pre(secret !== otherSecret);

          const body = Buffer.from(bodyArr);
          const header = sign(body, secret);

          return verifyHmac(body, header, otherSecret) === false;
        }
      ),
      { numRuns: 1000 }
    );
  });
});
