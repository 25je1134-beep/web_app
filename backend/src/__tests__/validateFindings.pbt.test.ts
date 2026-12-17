/**
 * Property-based tests for GeminiService.validateFindings
 * Requirements: 5.2, 5.3
 */

import * as fc from 'fast-check';
import { GeminiService } from '../services/GeminiService';

const { validateFindings } = GeminiService;

const VALID_SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;
const VALID_CATEGORIES = ['security', 'quality', 'edge-case', 'performance', 'other'] as const;

/** Generator for a non-empty, non-whitespace-only string */
const nonEmptyStringArb = fc.string({ minLength: 1, maxLength: 100 }).filter(
  (s) => s.trim().length > 0
);

/** Generator for a fully valid Finding object */
const validFindingArb = fc.record({
  title: nonEmptyStringArb,
  severity: fc.constantFrom(...VALID_SEVERITIES),
  category: fc.constantFrom(...VALID_CATEGORIES),
  file: nonEmptyStringArb,
  line: fc.oneof(fc.integer({ min: 1, max: 10000 }), fc.constant(null)),
  description: nonEmptyStringArb,
  suggestion: nonEmptyStringArb,
});

/** Required string fields (excluding enum fields that have separate tests) */
const REQUIRED_STRING_FIELDS = [
  'title',
  'severity',
  'category',
  'file',
  'description',
  'suggestion',
] as const;

describe('validateFindings property-based tests', () => {
  /**
   * Property 1: Valid objects always pass validation.
   * Validates: Requirements 5.2
   */
  it('valid objects always pass', () => {
    fc.assert(
      fc.property(validFindingArb, (finding) => {
        expect(() => validateFindings([finding])).not.toThrow();
        const result = validateFindings([finding]);
        expect(result).toHaveLength(1);
        return true;
      }),
      { numRuns: 1000 }
    );
  });

  /**
   * Property 2: Removing any required field causes rejection.
   * Validates: Requirements 5.2, 5.3
   */
  it('objects missing any required field are rejected', () => {
    fc.assert(
      fc.property(
        validFindingArb,
        fc.constantFrom(...REQUIRED_STRING_FIELDS),
        (finding, fieldToDelete) => {
          const incomplete = { ...finding };
          delete (incomplete as Record<string, unknown>)[fieldToDelete];
          expect(() => validateFindings([incomplete])).toThrow();
          return true;
        }
      ),
      { numRuns: 1000 }
    );
  });

  /**
   * Property 3: Invalid severity enum value is rejected.
   * Validates: Requirements 5.2
   */
  it('objects with invalid severity are rejected', () => {
    fc.assert(
      fc.property(
        validFindingArb,
        fc.string({ minLength: 1 }).filter(
          (s) => !['critical', 'high', 'medium', 'low', 'info'].includes(s)
        ),
        (finding, badSeverity) => {
          const invalid = { ...finding, severity: badSeverity };
          expect(() => validateFindings([invalid])).toThrow();
          return true;
        }
      ),
      { numRuns: 1000 }
    );
  });

  /**
   * Property 4: Invalid category enum value is rejected.
   * Validates: Requirements 5.2
   */
  it('objects with invalid category are rejected', () => {
    fc.assert(
      fc.property(
        validFindingArb,
        fc.string({ minLength: 1 }).filter(
          (s) => !['security', 'quality', 'edge-case', 'performance', 'other'].includes(s)
        ),
        (finding, badCategory) => {
          const invalid = { ...finding, category: badCategory };
          expect(() => validateFindings([invalid])).toThrow();
          return true;
        }
      ),
      { numRuns: 1000 }
    );
  });
});
