import { describe, expect, it } from "vitest";
import { AddressLabel } from "@/generated/prisma/client";
import { createAddressSchema, updateAddressSchema } from "@/validations/address.schema";

describe("address schemas", () => {
  it("normalizes valid address labels and rejects invalid ones", () => {
    const parsed = createAddressSchema.parse({
      label: "Home",
      recipientName: "Asha Kumar",
      mobile: "9876543210",
      fullAddress: "123 DB Road, RS Puram, Coimbatore",
      latitude: 11.0168,
      longitude: 76.9558,
    });
    expect(parsed.label).toBe(AddressLabel.HOME);

    expect(() =>
      createAddressSchema.parse({
        label: "Gym",
        recipientName: "Asha",
        mobile: "9876543210",
        fullAddress: "123 DB Road, Coimbatore",
        latitude: 11.0168,
        longitude: 76.9558,
      }),
    ).toThrow();
  });

  it("enforces coordinate bounds and rejects unknown fields", () => {
    expect(() =>
      createAddressSchema.parse({
        label: "Work",
        recipientName: "Asha",
        mobile: "9876543210",
        fullAddress: "123 DB Road, Coimbatore",
        latitude: 95,
        longitude: 76.9558,
      }),
    ).toThrow();

    expect(() =>
      createAddressSchema.parse({
        label: "Work",
        recipientName: "Asha",
        mobile: "9876543210",
        fullAddress: "123 DB Road, Coimbatore",
        latitude: 11.0168,
        longitude: -190,
      }),
    ).toThrow();

    expect(() =>
      createAddressSchema.parse({
        label: "Work",
        recipientName: "Asha",
        mobile: "9876543210",
        fullAddress: "123 DB Road, Coimbatore",
        latitude: 11.0168,
        longitude: 76.9558,
        customerId: "spoofed-id",
      }),
    ).toThrow();
  });

  it("requires at least one field on update", () => {
    expect(() => updateAddressSchema.parse({})).toThrow();
  });
});
