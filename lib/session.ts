import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { resolveUserPermissions } from "@/lib/permissions";
import type { SessionUser, UserRole } from "@/types";

export const SESSION_COOKIE_NAME = "slm_session";

function getSecretKey(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET ||
    (process.env.NODE_ENV !== "production"
      ? "dev-only-smart-loan-manager-secret-change-in-prod"
      : "");

  if (!secret || secret.length < 16) {
    throw new Error(
      "AUTH_SECRET environment variable must be set to a strong secret in production."
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: user.permissions,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.sub || !payload.email || !payload.name) return null;
    const role = (payload.role as UserRole) || "staff";
    const rawPerms = Array.isArray(payload.permissions)
      ? payload.permissions.map(String)
      : undefined;
    return {
      id: String(payload.sub),
      name: String(payload.name),
      email: String(payload.email),
      role,
      permissions: resolveUserPermissions(role, rawPerms),
    };
  } catch {
    return null;
  }
}

export const getTokenSessionUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
});
