import { BusinessRuleError, ConflictError, NotFoundError } from "@/errors/app-error";
import { AddressLabel, type CustomerAddress } from "@/generated/prisma/client";
import { addressRepository } from "@/repositories/address.repository";
import { prisma } from "@/repositories/prisma";
import type { CreateAddressInput, UpdateAddressInput } from "@/validations/address.schema";

export type CustomerAddressLabel = "Home" | "Work" | "Other";

export interface AddressDto {
  id: string;
  label: CustomerAddressLabel;
  recipientName: string;
  mobile: string;
  fullAddress: string;
  latitude: number;
  longitude: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

const LABEL_TO_DISPLAY: Record<AddressLabel, CustomerAddressLabel> = {
  [AddressLabel.HOME]: "Home",
  [AddressLabel.WORK]: "Work",
  [AddressLabel.OTHER]: "Other",
};

function toAddressDto(address: CustomerAddress): AddressDto {
  return {
    id: address.id,
    label: LABEL_TO_DISPLAY[address.label],
    recipientName: address.recipientName,
    mobile: address.mobile,
    fullAddress: address.fullAddress,
    latitude: Number(address.latitude),
    longitude: Number(address.longitude),
    isDefault: address.isDefault,
    createdAt: address.createdAt.toISOString(),
    updatedAt: address.updatedAt.toISOString(),
  };
}

export class AddressService {
  async listAddresses(customerId: string): Promise<AddressDto[]> {
    const addresses = await addressRepository.listByCustomer(customerId);
    return addresses.map(toAddressDto);
  }

  async getAddress(customerId: string, addressId: string): Promise<AddressDto> {
    const address = await addressRepository.findByIdAndCustomer(addressId, customerId);
    if (!address) {
      throw new NotFoundError("Address not found");
    }
    return toAddressDto(address);
  }

  async createAddress(customerId: string, input: CreateAddressInput): Promise<AddressDto> {
    const created = await prisma.$transaction(async (tx) => {
      const existingCount = await addressRepository.countByCustomer(customerId, tx);
      const shouldBeDefault = existingCount === 0 || input.isDefault === true;

      if (shouldBeDefault && existingCount > 0) {
        await addressRepository.unsetDefaultForCustomer(customerId, undefined, tx);
      }

      return addressRepository.create(
        {
          customerId,
          label: input.label,
          recipientName: input.recipientName,
          mobile: input.mobile,
          fullAddress: input.fullAddress,
          latitude: input.latitude,
          longitude: input.longitude,
          isDefault: shouldBeDefault,
        },
        tx,
      );
    });

    return toAddressDto(created);
  }

  async updateAddress(
    customerId: string,
    addressId: string,
    input: UpdateAddressInput,
  ): Promise<AddressDto> {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await addressRepository.findByIdAndCustomer(addressId, customerId, tx);
      if (!existing) {
        throw new NotFoundError("Address not found");
      }

      let nextIsDefault = existing.isDefault;

      if (input.isDefault === true && !existing.isDefault) {
        await addressRepository.unsetDefaultForCustomer(customerId, addressId, tx);
        nextIsDefault = true;
      } else if (input.isDefault === false && existing.isDefault) {
        const replacement = await addressRepository.findMostRecentOtherAddress(
          customerId,
          addressId,
          tx,
        );
        if (!replacement) {
          throw new BusinessRuleError(
            "Cannot unset default address when no other saved address exists",
          );
        }
        await addressRepository.updateById(addressId, { isDefault: false }, tx);
        await addressRepository.updateById(replacement.id, { isDefault: true }, tx);
        nextIsDefault = false;
      }

      return addressRepository.updateById(
        addressId,
        {
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(input.recipientName !== undefined ? { recipientName: input.recipientName } : {}),
          ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
          ...(input.fullAddress !== undefined ? { fullAddress: input.fullAddress } : {}),
          ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
          ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
          ...(input.isDefault !== undefined ? { isDefault: nextIsDefault } : {}),
        },
        tx,
      );
    });

    return toAddressDto(updated);
  }

  async setDefaultAddress(customerId: string, addressId: string): Promise<AddressDto> {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await addressRepository.findByIdAndCustomer(addressId, customerId, tx);
      if (!existing) {
        throw new NotFoundError("Address not found");
      }

      if (existing.isDefault) {
        return existing;
      }

      await addressRepository.unsetDefaultForCustomer(customerId, addressId, tx);
      return addressRepository.updateById(addressId, { isDefault: true }, tx);
    });

    return toAddressDto(updated);
  }

  async deleteAddress(customerId: string, addressId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const existing = await addressRepository.findByIdAndCustomer(addressId, customerId, tx);
      if (!existing) {
        throw new NotFoundError("Address not found");
      }

      const isReferenced = await addressRepository.hasActiveTransactionReferences(addressId, tx);
      if (isReferenced) {
        throw new ConflictError(
          "Address cannot be deleted while associated with an active booking, purchase, recurring order, or custom request",
        );
      }

      await addressRepository.deleteById(addressId, tx);

      if (existing.isDefault) {
        const replacement = await addressRepository.findMostRecentOtherAddress(
          customerId,
          addressId,
          tx,
        );
        if (replacement) {
          await addressRepository.updateById(replacement.id, { isDefault: true }, tx);
        }
      }
    });
  }
}

export const addressService = new AddressService();
