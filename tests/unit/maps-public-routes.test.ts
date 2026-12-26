import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAutocomplete, mockReverseGeocode } = vi.hoisted(() => ({
  mockAutocomplete: vi.fn(),
  mockReverseGeocode: vi.fn(),
}));

vi.mock("@/services/maps.service", () => ({
  mapsService: {
    autocomplete: mockAutocomplete,
    reverseGeocode: mockReverseGeocode,
  },
}));

import { GET as autocompleteGet } from "../../app/api/v1/maps/autocomplete/route";
import { GET as reverseGeocodeGet } from "../../app/api/v1/maps/reverse-geocode/route";

describe("Public maps routes (guest access)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows unauthenticated requests to /api/v1/maps/autocomplete", async () => {
    mockAutocomplete.mockResolvedValue({
      suggestions: [
        {
          formattedAddress: "RS Puram, Coimbatore",
          latitude: 11.01,
          longitude: 76.95,
        },
      ],
    });

    const res = await autocompleteGet(
      new NextRequest("http://localhost:3000/api/v1/maps/autocomplete?q=RS+Puram&limit=5"),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.suggestions).toHaveLength(1);
    expect(mockAutocomplete).toHaveBeenCalledWith("RS Puram", 5);
  });

  it("allows unauthenticated requests to /api/v1/maps/reverse-geocode", async () => {
    mockReverseGeocode.mockResolvedValue({
      formattedAddress: "Coimbatore, Tamil Nadu",
      latitude: 11.0168,
      longitude: 76.9558,
    });

    const res = await reverseGeocodeGet(
      new NextRequest(
        "http://localhost:3000/api/v1/maps/reverse-geocode?latitude=11.0168&longitude=76.9558",
      ),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.formattedAddress).toBe("Coimbatore, Tamil Nadu");
    expect(mockReverseGeocode).toHaveBeenCalledWith(11.0168, 76.9558);
  });
});
