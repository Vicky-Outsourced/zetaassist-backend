import "dotenv/config";
import { describe, expect, it, vi } from "vitest";
import { AccountIdentityConflictError } from "@/errors/app-error";
import { Prisma } from "@/generated/prisma/client";
import { setAuthProviderForTests } from "@/integrations/auth/google-auth.adapter";
import { prisma } from "@/repositories/prisma";
import { authService } from "@/services/auth.service";

describe("AuthService error mapping", () => {
  it("converts Prisma P2002 on email to 409 ACCOUNT_IDENTITY_CONFLICT", async () => {
    setAuthProviderForTests({
      verifyIdToken: async () => ({
        provider: "google",
        subjectId: "new-sub",
        email: "taken@example.com",
        emailVerified: true,
        name: "Test",
      }),
    });

    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed on the fields: (`email`)", {
        code: "P2002",
        clientVersion: "7.10.1",
        meta: { target: ["email"] },
      }),
    );

    await expect(
      authService.loginWithGoogle({ idToken: "t", platform: "android" }),
    ).rejects.toBeInstanceOf(AccountIdentityConflictError);

    spy.mockRestore();
    setAuthProviderForTests(null);
  });

  it("does not convert unrelated Prisma errors into 409", async () => {
    setAuthProviderForTests({
      verifyIdToken: async () => ({
        provider: "google",
        subjectId: "new-sub",
        email: "user@example.com",
        emailVerified: true,
        name: "Test",
      }),
    });

    const unrelated = new Prisma.PrismaClientKnownRequestError("Foreign key constraint failed", {
      code: "P2003",
      clientVersion: "7.10.1",
    });

    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(unrelated);

    await expect(
      authService.loginWithGoogle({ idToken: "t", platform: "android" }),
    ).rejects.toBe(unrelated);

    spy.mockRestore();
    setAuthProviderForTests(null);
  });
});
