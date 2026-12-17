import { cookies } from "next/headers";

export function getApiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
}

export async function getAuthUser() {
  const cookieHeader = cookies().toString();
  let response: Response;
  try {
    response = await fetch(`${getApiUrl()}/api/auth/me`, {
      headers: cookieHeader ? { cookie: cookieHeader } : undefined,
      cache: "no-store",
    });
  } catch {
    return null;
  }

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Authentication check failed with HTTP ${response.status}`);
  }

  return (await response.json()) as {
    login: string;
    avatarUrl: string;
  };
}
