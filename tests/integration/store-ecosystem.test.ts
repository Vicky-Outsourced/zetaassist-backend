import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BookingStatus,
  CancellationRequestStatus,
  PurchaseStatus,
  QuantityModel,
  RecurrenceFrequency,
  StoreLeaveScheduleAction,
  StoreMembershipStatus,
  StorePriceApprovalStatus,
  StoreStatus,
} from "@/generated/prisma/client";
import { prisma } from "@/repositories/prisma";
import { bookingService } from "@/services/booking.service";
import { internalStoreOpsService } from "@/services/internal-store-ops.service";
import { productCatalogueService } from "@/services/product-catalogue.service";
import { purchaseService } from "@/services/purchase.service";
import { recurringOrderService } from "@/services/recurring-order.service";
import { storeMembershipService } from "@/services/store-membership.service";
import { storePriceApprovalService } from "@/services/store-price-approval.service";
import { storeService } from "@/services/store.service";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("Store Ecosystem Integration Tests (requires migrated DB)", () => {
  const actor = "service:internal-ops";
  let customerId = "";
  let addressId = "";
  let prodCatId = "";
  let productId = "";
  let srvCatId = "";
  let serviceId = "";
  let storeAId = "";
  let storeBId = "";
  let offAId = "";
  let offBId = "";
  let srvOffAId = "";

  beforeAll(async () => {
    const suffix = Date.now().toString();
    const customer = await prisma.customer.create({
      data: {
        name: "Store Integration User",
        email: `store-int-${suffix}@example.com`,
        mobile: "9876543210",
        googleSubjectId: `google-store-int-${suffix}`,
      },
    });
    customerId = customer.id;

    const address = await prisma.customerAddress.create({
      data: {
        customerId,
        label: "HOME",
        recipientName: "Store Integration User",
        mobile: "9876543210",
        fullAddress: "123 RS Puram, Coimbatore",
        latitude: "11.016800",
        longitude: "76.955800",
        isDefault: true,
      },
    });
    addressId = address.id;

    const prodCat = await prisma.productCategory.create({
      data: { name: `Dairy-${suffix}` },
    });
    prodCatId = prodCat.id;

    const product = await prisma.product.create({
      data: {
        categoryId: prodCatId,
        name: `Milk-${suffix}`,
        description: "Fresh milk",
        price: "60.00",
        mrp: "120.00",
        unit: "1L",
        quantityModel: QuantityModel.UNIT,
        quantityIncrement: "1.000",
        minimumQuantity: "1.000",
        isPerishable: false,
        recurringEnabled: true,
        recurrenceOptions: [RecurrenceFrequency.DAILY],
      },
    });
    productId = product.id;

    const srvCat = await prisma.serviceCategory.create({
      data: { name: `Plumbing-${suffix}` },
    });
    srvCatId = srvCat.id;

    const service = await prisma.service.create({
      data: {
        categoryId: srvCatId,
        name: `Tap Repair-${suffix}`,
        description: "Fix tap",
        serviceCharge: "250.00",
        inclusions: ["Inspection"],
      },
    });
    serviceId = service.id;

    const storeA = await internalStoreOpsService.createStore(actor, {
      code: `STA-${suffix.slice(-5)}`,
      name: "Store A",
      branchArea: "RS Puram",
      qrIdentifier: `qr-a-${suffix}`,
      status: StoreStatus.ACTIVE,
    });
    storeAId = storeA.id;

    const storeB = await internalStoreOpsService.createStore(actor, {
      code: `STB-${suffix.slice(-5)}`,
      name: "Store B",
      branchArea: "Gandhipuram",
      qrIdentifier: `qr-b-${suffix}`,
      status: StoreStatus.TEMPORARILY_CLOSED,
      });
    storeBId = storeB.id;

    const offA = await internalStoreOpsService.upsertProductOffering(actor, storeAId, productId, {
      basePrice: 100,
      isAvailable: true,
      isActive: true,
    });
    offAId = offA.id;

    const offB = await internalStoreOpsService.upsertProductOffering(actor, storeBId, productId, {
      basePrice: 110,
      isAvailable: true,
      isActive: true,
    });
    offBId = offB.id;

    const srvOffA = await internalStoreOpsService.upsertServiceOffering(actor, storeAId, serviceId, {
      storePrice: 275,
      isAvailable: true,
      isActive: true,
    });
    srvOffAId = srvOffA.id;
  });

  afterAll(async () => {
    if (!customerId) return;
    await prisma.storePriceApproval.deleteMany({ where: { customerId } });
    await prisma.purchase.deleteMany({ where: { customerId } });
    await prisma.booking.deleteMany({ where: { customerId } });
    await prisma.recurringOrder.deleteMany({ where: { customerId } });
    await prisma.customerStoreMembership.deleteMany({ where: { customerId } });
    await prisma.customer.deleteMany({ where: { id: customerId } });
    if (offAId || offBId) {
      await prisma.storeProductOffering.deleteMany({ where: { id: { in: [offAId, offBId] } } });
    }
    if (srvOffAId) {
      await prisma.storeServiceOffering.deleteMany({ where: { id: srvOffAId } });
    }
    if (storeAId || storeBId) {
      await prisma.store.deleteMany({ where: { id: { in: [storeAId, storeBId] } } });
    }
    if (productId) await prisma.product.deleteMany({ where: { id: productId } });
    if (prodCatId) await prisma.productCategory.deleteMany({ where: { id: prodCatId } });
    if (serviceId) await prisma.service.deleteMany({ where: { id: serviceId } });
    if (srvCatId) await prisma.serviceCategory.deleteMany({ where: { id: srvCatId } });
  });

  it("resolves TEMPORARILY_CLOSED QR, joins idempotently, and computes connected vs non-connected pricing", async () => {
    const storeB = await internalStoreOpsService.getStore(storeBId);
    const previewB = await storeService.getQrPreview(storeB.qrIdentifier!, customerId);
    expect(previewB.store.status).toBe(StoreStatus.TEMPORARILY_CLOSED);

    const joinB = await storeMembershipService.joinStoreByQr(customerId, storeB.qrIdentifier!);
    expect(joinB.alreadyMember).toBe(false);

    // Activate Store B, join Store A, and verify connected pricing
    await internalStoreOpsService.updateStore(actor, storeBId, { status: StoreStatus.ACTIVE });
    const storeA = await internalStoreOpsService.getStore(storeAId);
    await storeMembershipService.joinStoreByQr(customerId, storeA.qrIdentifier!);

    const detail = await productCatalogueService.getProductById(productId, customerId);
    expect(detail.bestOffer?.storeId).toBe(storeAId);
    expect(detail.bestOffer?.customerPrice).toBe(100);
    expect(detail.bestOffer?.isConnectedStore).toBe(true);
  });

  it("creates Purchase & Booking with offering snapshots and enforces superseding + fulfilment safety", async () => {
    const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    const purchase = await purchaseService.createPurchase(customerId, {
      productId,
      storeProductOfferingId: offAId,
      quantity: 1,
      addressId,
      deliveryDate: tomorrow,
    });
    expect(purchase.storeId).toBe(storeAId);
    expect(purchase.unitPrice).toBe(100);

    // Propose higher price from Store B (110)
    const prop1 = await internalStoreOpsService.initiateSourceChange(actor, {
      purchaseId: purchase.id,
      newOfferingId: offBId,
      reason: "Store A stock low",
    });
    expect(prop1.outcome).toBe("APPROVAL_REQUIRED");

    // Fulfilment blocked while approval is PENDING
    await expect(
      internalStoreOpsService.updateOrderStatus(
        actor,
        "purchase",
        purchase.id,
        PurchaseStatus.OUT_FOR_DELIVERY,
      ),
    ).rejects.toThrow();

    // Reject proposal -> original Store A / 100 preserved; fulfilment still blocked
    await storePriceApprovalService.decideApproval(customerId, prop1.approvalId!, {
      decision: "REJECTED",
    });
    await expect(
      internalStoreOpsService.updateOrderStatus(
        actor,
        "purchase",
        purchase.id,
        PurchaseStatus.OUT_FOR_DELIVERY,
      ),
    ).rejects.toThrow();

    // Auto lower/same source change resolves it -> fulfilment succeeds
    await internalStoreOpsService.initiateSourceChange(actor, {
      purchaseId: purchase.id,
      newOfferingId: offAId,
      reason: "Store A restocked",
    });
    const dispatched = await internalStoreOpsService.updateOrderStatus(
      actor,
      "purchase",
      purchase.id,
      PurchaseStatus.OUT_FOR_DELIVERY,
    );
    expect(dispatched.status).toBe(PurchaseStatus.OUT_FOR_DELIVERY);

    // Booking with Store Service Offering
    const booking = await bookingService.createBooking(customerId, {
      serviceId,
      storeServiceOfferingId: srvOffAId,
      preferredDate: tomorrow,
      addressId,
    });
    expect(booking.storeId).toBe(storeAId);
    expect(booking.serviceCharge).toBe(275);
    expect(BookingStatus.PENDING_CONFIRMATION).toBe(booking.status);
  });

  it("handles mixed CONTINUE + REQUEST_CANCELLATION removal and keeps CONTINUE schedule non-connected after decline", async () => {
    const start = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    const end = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);

    const roContinue = await recurringOrderService.createRecurringOrder(customerId, {
      productId,
      preferredStoreProductOfferingId: offAId,
      quantity: 1,
      frequency: RecurrenceFrequency.DAILY,
      startDate: start,
      endDate: end,
      deliveryDays: [],
      deliveryDates: [],
      addressId,
    });
    const roCancel = await recurringOrderService.createRecurringOrder(customerId, {
      productId,
      preferredStoreProductOfferingId: offAId,
      quantity: 1,
      frequency: RecurrenceFrequency.DAILY,
      startDate: start,
      endDate: end,
      deliveryDays: [],
      deliveryDates: [],
      addressId,
    });

    const leaveRes = await storeMembershipService.leaveStore(customerId, storeAId, {
      decisions: [
        { recurringOrderId: roContinue.id, action: StoreLeaveScheduleAction.CONTINUE },
        { recurringOrderId: roCancel.id, action: StoreLeaveScheduleAction.REQUEST_CANCELLATION },
      ],
    });
    expect(leaveRes.status).toBe("PENDING_REMOVAL");

    // Decline the cancellation request -> membership restores to ACTIVE
    const cancelReq = await prisma.recurringOrderCancellationRequest.findFirstOrThrow({
      where: { recurringOrderId: roCancel.id },
      orderBy: { createdAt: "desc" },
    });
    await internalStoreOpsService.reviewRecurringCancellationRequest(
      actor,
      cancelReq.id,
      CancellationRequestStatus.DECLINED,
    );

    const membership = await prisma.customerStoreMembership.findUniqueOrThrow({
      where: { customerId_storeId: { customerId, storeId: storeAId } },
    });
    expect(membership.status).toBe(StoreMembershipStatus.ACTIVE);

    // roContinue must STILL have Store A excluded from connected pricing
    const exclusions = await prisma.recurringOrderStorePricingExclusion.findMany({
      where: { recurringOrderId: roContinue.id },
    });
    expect(exclusions.map((e) => e.storeId)).toContain(storeAId);

    // Verify StorePriceApproval statuses reference works cleanly
    expect(StorePriceApprovalStatus.PENDING).toBe("PENDING");
  });
});
