import { getEnv } from "@/config/env";
import { ExternalServiceError } from "@/errors/app-error";
import type {
  MapsProvider,
  NormalizedLocationSuggestion,
  ReverseGeocodeResult,
} from "@/integrations/maps/maps-provider.interface";

const GEOAPIFY_BASE_URL = "https://api.geoapify.com/v1/geocode";
const GEOAPIFY_ATTRIBUTION = "Powered by Geoapify | © OpenStreetMap contributors";
const REQUEST_TIMEOUT_MS = 5000;

interface GeoapifyFeatureProperties {
  formatted?: string;
  address_line1?: string;
  city?: string;
  state?: string;
  postcode?: string;
  country?: string;
  lat?: number;
  lon?: number;
}

interface GeoapifyResponse {
  features?: Array<{
    properties?: GeoapifyFeatureProperties;
  }>;
}

export class GeoapifyMapsAdapter implements MapsProvider {
  private readonly fetchFn: typeof fetch;

  constructor(fetchFn: typeof fetch = fetch) {
    this.fetchFn = fetchFn;
  }

  isConfigured(): boolean {
    return Boolean(getEnv().GEOAPIFY_API_KEY);
  }

  private getApiKeyOrThrow(): string {
    const apiKey = getEnv().GEOAPIFY_API_KEY;
    if (!apiKey) {
      throw new ExternalServiceError("Maps provider is not configured");
    }
    return apiKey;
  }

  private async requestJson(url: URL): Promise<GeoapifyResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let response: Response;
    try {
      response = await this.fetchFn(url.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
    } catch (error) {
      throw new ExternalServiceError("Maps provider is temporarily unavailable", error);
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw new ExternalServiceError(
        `Maps provider returned unexpected status ${response.status}`,
      );
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch (error) {
      throw new ExternalServiceError("Maps provider returned invalid JSON", error);
    }

    if (!data || typeof data !== "object" || !Array.isArray((data as GeoapifyResponse).features)) {
      throw new ExternalServiceError("Maps provider returned an invalid response structure");
    }

    return data as GeoapifyResponse;
  }

  async reverseGeocode(latitude: number, longitude: number): Promise<ReverseGeocodeResult> {
    const apiKey = this.getApiKeyOrThrow();
    const url = new URL(`${GEOAPIFY_BASE_URL}/reverse`);
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("apiKey", apiKey);

    const payload = await this.requestJson(url);
    const props = payload.features?.[0]?.properties;

    if (!props || typeof props.formatted !== "string" || props.formatted.trim() === "") {
      throw new ExternalServiceError("No address found for the supplied coordinates");
    }

    return {
      formattedAddress: props.formatted,
      city: props.city ?? null,
      state: props.state ?? null,
      postalCode: props.postcode ?? null,
      country: props.country ?? null,
      latitude: typeof props.lat === "number" ? props.lat : latitude,
      longitude: typeof props.lon === "number" ? props.lon : longitude,
      attribution: GEOAPIFY_ATTRIBUTION,
    };
  }

  async autocomplete(query: string, limit = 5): Promise<NormalizedLocationSuggestion[]> {
    const apiKey = this.getApiKeyOrThrow();
    const url = new URL(`${GEOAPIFY_BASE_URL}/autocomplete`);
    url.searchParams.set("text", query);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("apiKey", apiKey);

    const payload = await this.requestJson(url);
    const features = payload.features ?? [];

    return features
      .map((feature) => feature.properties)
      .filter(
        (props): props is GeoapifyFeatureProperties =>
          Boolean(props) &&
          typeof props?.formatted === "string" &&
          typeof props.lat === "number" &&
          typeof props.lon === "number",
      )
      .map((props) => ({
        formattedAddress: props.formatted!,
        addressLine1: props.address_line1 ?? props.formatted!,
        city: props.city ?? null,
        state: props.state ?? null,
        postalCode: props.postcode ?? null,
        country: props.country ?? null,
        latitude: props.lat!,
        longitude: props.lon!,
        attribution: GEOAPIFY_ATTRIBUTION,
      }));
  }
}

let defaultMapsProvider: MapsProvider | null = null;

export function getMapsProvider(): MapsProvider {
  if (!defaultMapsProvider) {
    defaultMapsProvider = new GeoapifyMapsAdapter();
  }
  return defaultMapsProvider;
}

export function setMapsProviderForTests(provider: MapsProvider | null): void {
  defaultMapsProvider = provider;
}
