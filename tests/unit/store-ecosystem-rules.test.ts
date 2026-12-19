import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { isPurchaseCancellable } from "@/domain/statuses";
import {
  ApprovalStaleError,
  StoreQrInactiveError,
  StoreQrInvalidError,
} from "@/errors/app-error";
import { PurchaseStatus } from "@/generated/prisma/client";
import { VERIFIED_INTERNAL_SERVICE_ACTOR, withInternalAuth } from "@/middleware/with-internal-auth";
import { internalSourceChangeSchema } from "@/validations/internal-store.schema";
import { joinStoreSchema, priceApprovalDecisionSchema } from "@/validations/store.schema";

describe("Store Ecosystem backend rules & security", () => {
  it("disallows purchase cancellation once OUT_FOR_DELIVERY", () => {
    expect(isPurchaseCancellable(PurchaseStatus.SUBMITTED)).toBe(true);
    expect(isPurchaseCancellable(PurchaseStatus.PENDING_CONFIRMATION)).toBe(true);
    expect(isPurchaseCancellable(PurchaseStatus.CONFIRMED)).toBe(true);
    expect(isPurchaseCancellable(PurchaseStatus.OUT_FOR_DELIVERY)).toBe(false);
    expect(isPurchaseCancellable(PurchaseStatus.DELIVERED)).toBe(false);
  });

  it("emits structured error codes for invalid QR, inactive QR, and stale approval", () => {
    const invalid = new StoreQrInvalidError();
    expect(invalid.statusCode).toBe(404);
    expect(invalid.code).toBe("STORE_QR_INVALID");

    const inactive = new StoreQrInactiveError();
    expect(inactive.statusCode).toBe(422);
    expect(inactive.code).toBe("STORE_QR_INACTIVE");

    const stale = new ApprovalStaleError();
    expect(stale.statusCode).toBe(409);
    expect(stale.code).toBe("APPROVAL_STALE");
  });

  it("validates Store schemas strictly", () => {
    expect(joinStoreSchema.safeParse({ qrIdentifier: "k3FmuC7bhKud7WZ" }).success).toBe(true);
    expect(
      priceApprovalDecisionSchema.safeParse({ decision: "APPROVED", note: "OK" }).success,
    ).toBe(true);
    expect(
      internalSourceChangeSchema.safeParse({
        purchaseId: "11111111-1111-4111-8111-111111111111",
        bookingId: "22222222-2222-4222-8222-222222222222",
        newOfferingId: "33333333-3333-4333-8333-333333333333",
        reason: "Both targets should fail",
      }).success,
    ).toBe(false);
  });

  it("withInternalAuth rejects untrusted actor headers and authenticates verified service", async () => {
    process.env.INTERNAL_ADMIN_API_KEY = "test-internal-key-minimum-32-chars-long";
    const handler = withInternalAuth(async (_req, { internalActor }) => {
      return NextResponse.json({ actor: internalActor });
    });

    const untrustedReq = new NextRequest("http://localhost:3000/api/v1/internal/stores", {
      headers: {
        "x-internal-api-key": "test-internal-key-minimum-32-chars-long",
        "x-internal-actor": "admin:spoofed",
      },
    });
    const untrustedRes = await handler(untrustedReq, { params: Promise.resolve({}) });
    expect(untrustedRes.status).toBe(400);

    const validReq = new NextRequest("http://localhost:3000/api/v1/internal/stores", {
      headers: {
        "x-internal-api-key": "test-internal-key-minimum-32-chars-long",
      },
    });
    const validRes = await handler(validReq, { params: Promise.resolve({}) });
    expect(validRes.status).toBe(200);
    const json = (await validRes.json()) as { actor: string };
    expect(json.actor).toBe(VERIFIED_INTERNAL_SERVICE_ACTOR);
  });
});
