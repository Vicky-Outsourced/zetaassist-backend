import type { AddressLabel, CustomerAddress } from "@/generated/prisma/client";

const LABEL_MAP: Record<AddressLabel, "Home" | "Work" | "Other"> = {
  HOME: "Home",
  WORK: "Work",
  OTHER: "Other",
};

export interface TransactionAddressSnapshot {
  label: "Home" | "Work" | "Other";
  recipientName: string;
  mobile: string;
  fullAddress: string;
  latitude: number;
  longitude: number;
}

export function buildAddressSnapshot(address: CustomerAddress): TransactionAddressSnapshot {
  return {
    label: LABEL_MAP[address.label],
    recipientName: address.recipientName,
    mobile: address.mobile,
    fullAddress: address.fullAddress,
    latitude: Number(address.latitude),
    longitude: Number(address.longitude),
  };
}
