export interface AuthContext {
  customerId: string;
  sessionId: string;
  tokenIssuedAt: number;
  tokenExpiresAt: number;
}
