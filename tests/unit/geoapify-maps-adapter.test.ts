import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/config/env";
import { ExternalServiceError } from "@/errors/app-error";
import { GeoapifyMapsAdapter } from "@/integrations/maps/geoapify-maps.adapter";

describe("GeoapifyMapsAdapter", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetEnvCache();
    process.env.GEOAPIFY_API_KEY = "test-geoapify-key";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  it("reports missing configuration gracefully and throws 503 when invoked", async () => {
    delete process.env.GEOAPIFY_API_KEY;
    resetEnvCache();

    const adapter = new GeoapifyMapsAdapter();
    expect(adapter.isConfigured()).toBe(false);
    await expect(adapter.reverseGeocode(11.0168, 76.9558)).rejects.toBeInstanceOf(
      ExternalServiceError,
    );
    await expect(adapter.autocomplete("RS Puram")).rejects.toBeInstanceOf(ExternalServiceError);
  });

  it("normalizes reverseGeocode response with Geoapify attribution", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                formatted: "RS Puram, Coimbatore, Tamil Nadu 641002, India",
                city: "Coimbatore",
                state: "Tamil Nadu",
                postcode: "641002",
                country: "India",
                lat: 11.0085,
                lon: 76.9512,
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const adapter = new GeoapifyMapsAdapter(fetchMock as unknown as typeof fetch);
    const result = await adapter.reverseGeocode(11.0085, 76.9512);

    expect(result).toEqual({
      formattedAddress: "RS Puram, Coimbatore, Tamil Nadu 641002, India",
      city: "Coimbatore",
      state: "Tamil Nadu",
      postalCode: "641002",
      country: "India",
      latitude: 11.0085,
      longitude: 76.9512,
      attribution: "Powered by Geoapify | © OpenStreetMap contributors",
    });
  });

  it("normalizes autocomplete suggestions", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                formatted: "Race Course Road, Coimbatore",
                address_line1: "Race Course Road",
                city: "Coimbatore",
                state: "Tamil Nadu",
                postcode: "641018",
                country: "India",
                lat: 11.0,
                lon: 76.97,
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const adapter = new GeoapifyMapsAdapter(fetchMock as unknown as typeof fetch);
    const suggestions = await adapter.autocomplete("Race Course", 5);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.addressLine1).toBe("Race Course Road");
    expect(suggestions[0]?.attribution).toContain("Geoapify");
  });

  it("throws 503 ExternalServiceError on HTTP errors, timeouts, or invalid payloads", async () => {
    const serverErrFetch = vi.fn().mockResolvedValue(new Response("error", { status: 502 }));
    await expect(
      new GeoapifyMapsAdapter(serverErrFetch as unknown as typeof fetch).reverseGeocode(11, 76),
    ).rejects.toBeInstanceOf(ExternalServiceError);

    const networkErrFetch = vi.fn().mockRejectedValue(new Error("AbortError"));
    await expect(
      new GeoapifyMapsAdapter(networkErrFetch as unknown as typeof fetch).autocomplete("Coimbatore"),
    ).rejects.toBeInstanceOf(ExternalServiceError);

    const badPayloadFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    await expect(
      new GeoapifyMapsAdapter(badPayloadFetch as unknown as typeof fetch).reverseGeocode(11, 76),
    ).rejects.toBeInstanceOf(ExternalServiceError);
  });
});
