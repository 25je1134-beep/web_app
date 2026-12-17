import { cookies } from "next/headers";

export function getApiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
}

export async function getAuthUser() {
  const cookieHeader = cookies().toString();

  try {
    const response = await fetch(`${getApiUrl()}/api/auth/me`, {
      headers: cookieHeader ? { cookie: cookieHeader } : undefined,
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    return (await response.json()) as {
      login: string;
      avatarUrl: string;
    };
  } catch {
    return null;
  }
}
