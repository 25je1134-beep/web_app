/**
 * GeminiService.ts
 *
 * Wraps the @google/generative-ai SDK. Sends a PR diff to Gemini and returns
 * a validated array of structured findings.
 *
 * Requirements: 5.1, 5.2, 5.3, 5.5
 */

import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import type { Schema } from '@google/generative-ai';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type Category = 'security' | 'quality' | 'edge-case' | 'performance' | 'other';

export interface Finding {
  title: string;
  severity: Severity;
  category: Category;
  file: string;
  line: number | null;
  description: string;
  suggestion: string;
}

// ---------------------------------------------------------------------------
// Custom error
// ---------------------------------------------------------------------------

/** Thrown after both the initial Gemini call and its one retry have failed. */
export class GeminiError extends Error {
  readonly cause: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'GeminiError';
    this.cause = cause;
  }
}

class FindingSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FindingSchemaError';
  }
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const GEMINI_MODEL =
  process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

const SYSTEM_PROMPT =
  'You are DevGuard AI, an expert security and code-quality reviewer. ' +
  'Analyse the provided unified diff and return a JSON array of findings. ' +
  'Each finding must include the file path, the line number if determinable, ' +
  'a concise title, severity, category, a description of the problem, and a ' +
  'concrete suggestion for how to fix it. ' +
  'Focus on security vulnerabilities, error-handling gaps, edge cases, ' +
  'and significant quality issues. Skip purely cosmetic observations.';

const VALID_SEVERITIES: ReadonlySet<string> = new Set([
  'critical',
  'high',
  'medium',
  'low',
  'info',
]);

const VALID_CATEGORIES: ReadonlySet<string> = new Set([
  'security',
  'quality',
  'edge-case',
  'performance',
  'other',
]);

/**
 * JSON schema passed to Gemini via generationConfig.responseSchema.
 * Constrains the model to output a Finding[] array directly.
 */
const RESPONSE_SCHEMA: Schema = {
  type: SchemaType.ARRAY,
  items: {
    type: SchemaType.OBJECT,
    properties: {
      title:       { type: SchemaType.STRING },
      severity:    { type: SchemaType.STRING, format: 'enum' as const, enum: ['critical', 'high', 'medium', 'low', 'info'] },
      category:    { type: SchemaType.STRING, format: 'enum' as const, enum: ['security', 'quality', 'edge-case', 'performance', 'other'] },
      file:        { type: SchemaType.STRING },
      line:        { type: SchemaType.NUMBER, nullable: true },
      description: { type: SchemaType.STRING },
      suggestion:  { type: SchemaType.STRING },
    },
    required: ['title', 'severity', 'category', 'file', 'description', 'suggestion'],
  },
};

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Validates an array of raw objects against the Finding schema.
 *
 * Throws a descriptive error on the first invalid item encountered.
 *
 * Requirement: 5.2
 */
export function validateFindings(raw: unknown): Finding[] {
  if (!Array.isArray(raw)) {
    throw new Error('validateFindings: expected an array, received ' + typeof raw);
  }

  return raw.map((item: unknown, index: number) => {
    if (item === null || typeof item !== 'object') {
      throw new Error(`Finding[${index}]: expected an object, received ${typeof item}`);
    }

    const obj = item as Record<string, unknown>;

    // Required string fields
    const requiredStrings = ['title', 'severity', 'category', 'file', 'description', 'suggestion'] as const;
    for (const field of requiredStrings) {
      if (typeof obj[field] !== 'string') {
        throw new Error(
          `Finding[${index}]: field "${field}" is required and must be a string ` +
          `(received ${obj[field] === undefined ? 'undefined' : typeof obj[field]})`
        );
      }
      if ((obj[field] as string).trim() === '') {
        throw new Error(`Finding[${index}]: field "${field}" must not be empty`);
      }
    }

    // Enum: severity
    if (!VALID_SEVERITIES.has(obj.severity as string)) {
      throw new Error(
        `Finding[${index}]: invalid severity "${obj.severity}". ` +
        `Must be one of: ${[...VALID_SEVERITIES].join(', ')}`
      );
    }

    // Enum: category
    if (!VALID_CATEGORIES.has(obj.category as string)) {
      throw new Error(
        `Finding[${index}]: invalid category "${obj.category}". ` +
        `Must be one of: ${[...VALID_CATEGORIES].join(', ')}`
      );
    }

    // Optional field: line (number | null | undefined → normalise to number | null)
    const rawLine = obj.line;
    let line: number | null;
    if (rawLine === null || rawLine === undefined) {
      line = null;
    } else if (typeof rawLine === 'number') {
      line = rawLine;
    } else {
      throw new Error(
        `Finding[${index}]: field "line" must be a number or null ` +
        `(received ${typeof rawLine})`
      );
    }

    return {
      title:       obj.title       as string,
      severity:    obj.severity    as Severity,
      category:    obj.category    as Category,
      file:        obj.file        as string,
      line,
      description: obj.description as string,
      suggestion:  obj.suggestion  as string,
    };
  });
}

// ---------------------------------------------------------------------------
// Core analysis
// ---------------------------------------------------------------------------

/**
 * Returns true when the error looks like a retriable server-side failure:
 * an HTTP 5xx status (GoogleGenerativeAI surfaces these in the error message)
 * or a JSON parse failure.
 */
function isRetriable(err: unknown): boolean {
  if (err instanceof SyntaxError || err instanceof FindingSchemaError) return true;
  if (err instanceof Error) {
    // The SDK includes the HTTP status code in the message, e.g. "[500 Internal Server Error]"
    return (
      /\b5\d{2}\b/.test(err.message) ||
      err instanceof TypeError ||
      /\b(network|fetch failed|socket|timed? ?out)\b/i.test(err.message)
    );
  }
  return false;
}

/** Waits for the given number of milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calls Gemini once and parses the response into a raw JavaScript value.
 * Throws on API error or if the response text is not valid JSON.
 */
async function callGemini(diff: string): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new GeminiError('GEMINI_API_KEY environment variable is not set');
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: GEMINI_MODEL,
    systemInstruction: SYSTEM_PROMPT,
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  const result = await model.generateContent(diff);
  const text = result.response.text();

  // Even with responseSchema, parse explicitly so parse failures are catchable.
  return JSON.parse(text) as unknown;
}

async function callGeminiAndValidate(diff: string): Promise<Finding[]> {
  const raw = await callGemini(diff);
  try {
    return validateFindings(raw);
  } catch (err) {
    throw new FindingSchemaError(
      err instanceof Error ? err.message : String(err)
    );
  }
}

/**
 * Sends `diff` to Gemini, retrying once on 5xx or parse failure.
 * On second failure, throws `GeminiError`.
 *
 * Requirements: 5.1, 5.3, 5.5
 */
async function callGeminiWithRetry(diff: string): Promise<Finding[]> {
  try {
    return await callGeminiAndValidate(diff);
  } catch (firstError) {
    if (!isRetriable(firstError)) {
      throw firstError; // Non-retriable: propagate immediately
    }

    await sleep(2000);

    try {
      return await callGeminiAndValidate(diff);
    } catch (secondError) {
      throw new GeminiError(
        `Gemini analysis failed after one retry: ${
          secondError instanceof Error ? secondError.message : String(secondError)
        }`,
        secondError
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Analyses a PR unified diff using Gemini and returns validated findings.
 *
 * Requirements: 5.1, 5.2, 5.3, 5.5
 */
async function analyzeDiff(diff: string): Promise<Finding[]> {
  return callGeminiWithRetry(diff);
}

export const GeminiService = {
  analyzeDiff,
  validateFindings,
} as const;
