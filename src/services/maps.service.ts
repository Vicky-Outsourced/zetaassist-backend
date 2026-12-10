import { getMapsProvider } from "@/integrations/maps/geoapify-maps.adapter";
import type {
  NormalizedLocationSuggestion,
  ReverseGeocodeResult,
} from "@/integrations/maps/maps-provider.interface";

export class MapsService {
  async reverseGeocode(latitude: number, longitude: number): Promise<ReverseGeocodeResult> {
    return getMapsProvider().reverseGeocode(latitude, longitude);
  }

  async autocomplete(
    query: string,
    limit = 5,
  ): Promise<{ suggestions: NormalizedLocationSuggestion[] }> {
    const suggestions = await getMapsProvider().autocomplete(query, limit);
    return { suggestions };
  }
}

export const mapsService = new MapsService();
