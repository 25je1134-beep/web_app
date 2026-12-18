import { GitHubService } from '../services/GitHubService';

const webhookResponse = {
  id: 42,
  name: 'web',
  active: true,
  events: ['pull_request'],
  config: {
    url: 'https://public.example/api/webhooks/github',
    content_type: 'json',
    insecure_ssl: '0',
  },
  created_at: '',
  updated_at: '',
};

describe('GitHubService.createWebhook', () => {
  const originalWebhookUrl = process.env.WEBHOOK_PUBLIC_URL;
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(webhookResponse), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    if (originalWebhookUrl === undefined) {
      delete process.env.WEBHOOK_PUBLIC_URL;
    } else {
      process.env.WEBHOOK_PUBLIC_URL = originalWebhookUrl;
    }
  });

  it.each([
    ['https://public.example', 'https://public.example/api/webhooks/github'],
    ['https://public.example/', 'https://public.example/api/webhooks/github'],
    [
      'https://public.example/api/webhooks/github',
      'https://public.example/api/webhooks/github',
    ],
  ])('registers the endpoint for WEBHOOK_PUBLIC_URL=%s', async (publicUrl, expectedUrl) => {
    process.env.WEBHOOK_PUBLIC_URL = publicUrl;

    await GitHubService.createWebhook('acme', 'api', 'token', 'secret');

    const requestBody = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(requestBody.config.url).toBe(expectedUrl);
  });
});
