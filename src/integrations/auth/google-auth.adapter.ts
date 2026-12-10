import { OAuth2Client } from "google-auth-library";
import { getEnv } from "@/config/env";
import { ExternalServiceError, UnauthorizedError } from "@/errors/app-error";
import type {
  AuthProvider,
  ClientPlatform,
  VerifiedExternalIdentity,
} from "@/integrations/auth/auth-provider.interface";

const ALLOWED_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

export class GoogleAuthAdapter implements AuthProvider {
  private readonly client: OAuth2Client;

  constructor(client: OAuth2Client = new OAuth2Client()) {
    this.client = client;
  }

  private getExpectedAudience(platform: ClientPlatform): string {
    const env = getEnv();
    const audienceMap: Record<ClientPlatform, string | undefined> = {
      web: env.GOOGLE_CLIENT_ID_WEB,
      android: env.GOOGLE_CLIENT_ID_ANDROID,
      ios: env.GOOGLE_CLIENT_ID_IOS,
    };

    const audience = audienceMap[platform];
    if (!audience) {
      throw new ExternalServiceError(
        `Google OAuth client ID is not configured for platform: ${platform}`,
      );
    }
    return audience;
  }

  async verifyIdToken(idToken: string, platform: ClientPlatform): Promise<VerifiedExternalIdentity> {
    const expectedAudience = this.getExpectedAudience(platform);

    let payload;
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: expectedAudience,
      });
      payload = ticket.getPayload();
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : "";
      if (
        message.includes("network") ||
        message.includes("fetch") ||
        message.includes("econn") ||
        message.includes("timeout") ||
        message.includes("enotfound")
      ) {
        throw new ExternalServiceError("Unable to verify Google identity token at this time", error);
      }
      throw new UnauthorizedError("Invalid or expired Google identity token");
    }

    if (!payload) {
      throw new UnauthorizedError("Google identity token payload is missing");
    }

    if (!payload.iss || !ALLOWED_ISSUERS.has(payload.iss)) {
      throw new UnauthorizedError("Invalid Google identity token issuer");
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
      throw new UnauthorizedError("Google identity token has expired");
    }

    if (typeof payload.iat === "number" && payload.iat > nowSeconds + 300) {
      throw new UnauthorizedError("Google identity token issued-at time is invalid");
    }

    if (!payload.sub || payload.sub.trim() === "") {
      throw new UnauthorizedError("Google identity token is missing subject identifier");
    }

    if (!payload.email || payload.email.trim() === "") {
      throw new UnauthorizedError("Google identity token is missing email");
    }

    if (payload.email_verified !== true) {
      throw new UnauthorizedError("Google account email is not verified");
    }

    const fallbackName = payload.email.split("@")[0] ?? "ZetaAssist Customer";
    const resolvedName = payload.name?.trim() || fallbackName;

    return {
      provider: "google",
      subjectId: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: true,
      name: resolvedName,
    };
  }
}

let defaultAuthProvider: AuthProvider | null = null;

export function getAuthProvider(): AuthProvider {
  if (!defaultAuthProvider) {
    defaultAuthProvider = new GoogleAuthAdapter();
  }
  return defaultAuthProvider;
}

export function setAuthProviderForTests(provider: AuthProvider | null): void {
  defaultAuthProvider = provider;
}
