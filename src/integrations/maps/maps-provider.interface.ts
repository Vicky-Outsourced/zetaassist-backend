export interface NormalizedLocationSuggestion {
  formattedAddress: string;
  addressLine1: string;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  attribution: string;
}

export interface ReverseGeocodeResult {
  formattedAddress: string;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  attribution: string;
}

export interface MapsProvider {
  isConfigured(): boolean;
  reverseGeocode(latitude: number, longitude: number): Promise<ReverseGeocodeResult>;
  autocomplete(query: string, limit?: number): Promise<NormalizedLocationSuggestion[]>;
}
