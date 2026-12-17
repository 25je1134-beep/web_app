export function getClientApiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
}

export function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${getClientApiUrl()}${path}`, {
    ...init,
    credentials: "include",
    cache: "no-store",
  });
}
