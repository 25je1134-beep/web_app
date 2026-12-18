/**
 * Unit tests for GeminiService with mocked @google/generative-ai SDK
 * Requirements: 5.2, 5.3, 5.5
 */

// Set env before importing the module
process.env.GEMINI_API_KEY = 'test-key';

// We'll capture the generateContent mock so individual tests can configure it
const mockGenerateContent = jest.fn();
const mockGetGenerativeModel = jest.fn();

jest.mock('@google/generative-ai', () => {
  return {
    GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
      getGenerativeModel: mockGetGenerativeModel.mockReturnValue({
        generateContent: mockGenerateContent,
      }),
    })),
    SchemaType: {
      ARRAY: 'ARRAY',
      OBJECT: 'OBJECT',
      STRING: 'STRING',
      NUMBER: 'NUMBER',
    },
  };
});

import { GeminiService, GeminiError } from '../services/GeminiService';

const VALID_FINDING = {
  title: 'SQL Injection',
  severity: 'critical',
  category: 'security',
  file: 'src/db.ts',
  line: 42,
  description: 'Unparameterised query.',
  suggestion: 'Use parameterised queries.',
};

const VALID_RESPONSE_TEXT = JSON.stringify([VALID_FINDING]);

function makeResponse(text: string) {
  return { response: { text: () => text } };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('GeminiService.analyzeDiff', () => {
  it('returns Finding[] for a valid JSON array matching the schema', async () => {
    mockGenerateContent.mockResolvedValueOnce(makeResponse(VALID_RESPONSE_TEXT));

    const findings = await GeminiService.analyzeDiff('diff text');

    expect(findings).toHaveLength(1);
    expect(findings[0].title).toBe('SQL Injection');
    expect(findings[0].severity).toBe('critical');
    expect(findings[0].category).toBe('security');
    expect(mockGetGenerativeModel).toHaveBeenCalledWith(
      expect.objectContaining({
        model: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
      })
    );
  });

  it('retries on first SyntaxError and resolves when second call succeeds', async () => {
    jest.useFakeTimers();
    mockGenerateContent
      .mockResolvedValueOnce(makeResponse('NOT VALID JSON {{{'))
      .mockResolvedValueOnce(makeResponse(VALID_RESPONSE_TEXT));

    const promise = GeminiService.analyzeDiff('diff text');
    await jest.advanceTimersByTimeAsync(2000);

    const findings = await promise;

    jest.useRealTimers();
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(findings).toHaveLength(1);
  }, 10000);

  it('retries when the response fails finding schema validation', async () => {
    jest.useFakeTimers();
    mockGenerateContent
      .mockResolvedValueOnce(
        makeResponse(JSON.stringify([{ ...VALID_FINDING, severity: 'urgent' }]))
      )
      .mockResolvedValueOnce(makeResponse(VALID_RESPONSE_TEXT));

    const promise = GeminiService.analyzeDiff('diff text');
    await jest.advanceTimersByTimeAsync(2000);

    await expect(promise).resolves.toHaveLength(1);
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  }, 10000);

  it('throws GeminiError when both calls return malformed JSON', async () => {
    jest.useFakeTimers();
    mockGenerateContent
      .mockResolvedValueOnce(makeResponse('INVALID JSON'))
      .mockResolvedValueOnce(makeResponse('ALSO INVALID JSON'));

    const promise = GeminiService.analyzeDiff('diff text');
    const assertion = expect(promise).rejects.toBeInstanceOf(GeminiError);
    await jest.advanceTimersByTimeAsync(2000);
    await assertion;
    jest.useRealTimers();
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  }, 10000);

  it('retries on first 500 error and resolves when second call succeeds', async () => {
    jest.useFakeTimers();
    const serverError = new Error('[500 Internal Server Error]');
    mockGenerateContent
      .mockRejectedValueOnce(serverError)
      .mockResolvedValueOnce(makeResponse(VALID_RESPONSE_TEXT));

    const promise = GeminiService.analyzeDiff('diff text');
    await jest.advanceTimersByTimeAsync(2000);

    const findings = await promise;

    jest.useRealTimers();
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(findings).toHaveLength(1);
  }, 10000);

  it('throws GeminiError when both calls throw 500 errors', async () => {
    jest.useFakeTimers();
    const serverError = new Error('[500 Internal Server Error]');
    mockGenerateContent
      .mockRejectedValueOnce(serverError)
      .mockRejectedValueOnce(serverError);

    const promise = GeminiService.analyzeDiff('diff text');
    const assertion = expect(promise).rejects.toBeInstanceOf(GeminiError);
    await jest.advanceTimersByTimeAsync(2000);
    await assertion;
    jest.useRealTimers();
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  }, 10000);
});
