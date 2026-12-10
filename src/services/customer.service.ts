import { NotFoundError } from "@/errors/app-error";
import { customerRepository } from "@/repositories/customer.repository";
import { prisma } from "@/repositories/prisma";
import { sessionRepository } from "@/repositories/session.repository";
import type { UpdateCustomerProfileInput } from "@/validations/customer.schema";

export interface CustomerProfileDto {
  id: string;
  name: string;
  email: string;
  mobile: string | null;
  status: "ACTIVE";
  createdAt: string;
  updatedAt: string;
}

function toProfileDto(customer: {
  id: string;
  name: string;
  email: string;
  mobile: string | null;
  createdAt: Date;
  updatedAt: Date;
}): CustomerProfileDto {
  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    mobile: customer.mobile,
    status: "ACTIVE",
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
  };
}

export class CustomerService {
  async getProfile(customerId: string): Promise<CustomerProfileDto> {
    const customer = await customerRepository.findActiveById(customerId);
    if (!customer) {
      throw new NotFoundError("Customer profile not found");
    }
    return toProfileDto(customer);
  }

  async updateProfile(
    customerId: string,
    input: UpdateCustomerProfileInput,
  ): Promise<CustomerProfileDto> {
    const existing = await customerRepository.findActiveById(customerId);
    if (!existing) {
      throw new NotFoundError("Customer profile not found");
    }

    const updated = await customerRepository.updateProfile(customerId, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
    });

    return toProfileDto(updated);
  }

  async deleteAccount(customerId: string): Promise<void> {
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      const existing = await customerRepository.findActiveById(customerId, tx);
      if (!existing) {
        throw new NotFoundError("Customer account not found or already deleted");
      }

      await sessionRepository.revokeAllActiveSessionsForCustomer(customerId, now, tx);
      await customerRepository.anonymizeAndSoftDelete(customerId, now, tx);
    });
  }
}

export const customerService = new CustomerService();
