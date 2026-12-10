import { z } from "zod";

export const INDIAN_OR_E164_MOBILE_REGEX = /^(\+91[6-9]\d{9}|[6-9]\d{9}|\+[1-9]\d{7,14})$/;

export const uuidSchema = z.string().uuid("Invalid UUID identifier");

export const mobileSchema = z
  .string()
  .trim()
  .regex(INDIAN_OR_E164_MOBILE_REGEX, "Invalid mobile number format");

export const latitudeSchema = z
  .number({ invalid_type_error: "Latitude must be a number" })
  .finite("Latitude must be a finite number")
  .min(-90, "Latitude must be >= -90")
  .max(90, "Latitude must be <= 90");

export const longitudeSchema = z
  .number({ invalid_type_error: "Longitude must be a number" })
  .finite("Longitude must be a finite number")
  .min(-180, "Longitude must be >= -180")
  .max(180, "Longitude must be <= 180");
