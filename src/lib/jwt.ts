import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { ApiError } from "./api";
import { env } from "../config/env";

/**
 * Verifies BetterAuth-issued JWTs (EdDSA / JWKS) on the Express backend.
 * The JWKS document is served by the Next.js BetterAuth handler at /api/auth/jwks
 * and is cached locally because key rotation is rare.
 */
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksUrl = "";

function getJwks() {
  const url = `${env.CLIENT_URL}/api/auth/jwks`;
  if (!jwks || jwksUrl !== url) {
    jwksUrl = url;
    jwks = createRemoteJWKSet(new URL(url), {
      cooldownDuration: 60_000,
      cacheMaxAge: 60 * 60 * 1000,
    });
  }
  return jwks;
}

export interface AuthUserPayload extends JWTPayload {
  id: string;
  email: string;
  role?: "admin" | "user" | "seller";
  sellerStatus?: "pending" | "approved" | "rejected";
  name?: string;
  image?: string;
  isBanned?: boolean;
}

/** Verifies a bearer token and returns its payload, or throws a 401 ApiError. */
export async function verifyToken(token: string): Promise<AuthUserPayload> {
  try {
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: env.CLIENT_URL,
      audience: env.CLIENT_URL,
    });
    return payload as AuthUserPayload;
  } catch {
    // Retry once without issuer/audience checks for tokens minted by a
    // differently-configured auth base URL (e.g. preview deployments).
    try {
      const { payload } = await jwtVerify(token, getJwks());
      return payload as AuthUserPayload;
    } catch {
      throw ApiError.unauthorized("Invalid or expired authentication token");
    }
  }
}
