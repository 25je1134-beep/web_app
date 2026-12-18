/**
 * Snapshot tests for formatReviewComment
 * Requirements: 6.2, 6.4
 */

import { formatReviewComment } from '../helpers/formatReviewComment';
import type { Finding } from '../services/GeminiService';

const META = {
  geminiModel: 'gemini-3.5-flash-lite',
  diffCharCount: 1234,
};

const FINDINGS: Finding[] = [
  {
    title: 'SQL Injection in userQuery',
    severity: 'critical',
    category: 'security',
    file: 'src/db.ts',
    line: 42,
    description: 'The query uses string concatenation with user-supplied input.',
    suggestion: 'Use parameterised queries or a query builder.',
  },
  {
    title: 'Missing null check on response',
    severity: 'high',
    category: 'edge-case',
    file: 'src/api/user.ts',
    line: 17,
    description: 'The API response is accessed without checking for null.',
    suggestion: 'Add a null guard before accessing response properties.',
  },
  {
    title: 'Unused import',
    severity: 'low',
    category: 'quality',
    file: 'src/utils/helpers.ts',
    line: null,
    description: 'The imported module is never used in this file.',
    suggestion: 'Remove the unused import statement.',
  },
];

describe('formatReviewComment snapshot tests', () => {
  it('multi-finding body matches snapshot', () => {
    const result = formatReviewComment(FINDINGS, META);
    expect(result).toMatchSnapshot();
  });

  it('empty-findings body matches snapshot', () => {
    const result = formatReviewComment([], META);
    expect(result).toMatchSnapshot();
  });
});
