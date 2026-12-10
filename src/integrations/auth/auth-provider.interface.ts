export type ClientPlatform = "web" | "android" | "ios";

export interface VerifiedExternalIdentity {
  provider: "google";
  subjectId: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export interface AuthProvider {
  verifyIdToken(idToken: string, platform: ClientPlatform): Promise<VerifiedExternalIdentity>;
}
