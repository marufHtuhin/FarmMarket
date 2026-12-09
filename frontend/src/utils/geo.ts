// Fallback hub + location data (used when the backend contract endpoints 404).
// Coordinates match backend/app/config.py (Bangladesh profile) and the legacy app.
export interface HubInfo {
  id: string;
  name: string;
  country: string;
  currency: string;
  lat: number;
  lon: number;
}

export const FALLBACK_HUBS: HubInfo[] = [
  { id: "dhaka", name: "Dhaka", country: "Bangladesh", currency: "BDT", lat: 23.8103, lon: 90.4125 },
  { id: "chattogram", name: "Chattogram", country: "Bangladesh", currency: "BDT", lat: 22.3569, lon: 91.7832 },
  { id: "khulna", name: "Khulna", country: "Bangladesh", currency: "BDT", lat: 22.8456, lon: 89.5403 },
  { id: "rajshahi", name: "Rajshahi", country: "Bangladesh", currency: "BDT", lat: 24.3745, lon: 88.6042 },
  // v7.26: all eight divisions (same order + coordinates as
  // backend/app/config.py HUB_PROFILES["bangladesh"]).
  { id: "barishal", name: "Barishal", country: "Bangladesh", currency: "BDT", lat: 22.7010, lon: 90.3535 },
  { id: "sylhet", name: "Sylhet", country: "Bangladesh", currency: "BDT", lat: 24.8949, lon: 91.8687 },
  { id: "rangpur", name: "Rangpur", country: "Bangladesh", currency: "BDT", lat: 25.7439, lon: 89.2752 },
  { id: "mymensingh", name: "Mymensingh", country: "Bangladesh", currency: "BDT", lat: 24.7471, lon: 90.4203 },
];

export interface CountryInfo {
  code: string;
  name: string;
  currency: string;
  hubs: Array<{ id: string; name: string; lat: number; lon: number }>;
}

export const FALLBACK_COUNTRIES: CountryInfo[] = [
  {
    code: "BD",
    name: "Bangladesh",
    currency: "BDT",
    hubs: [
      { id: "dhaka", name: "Dhaka", lat: 23.8103, lon: 90.4125 },
      { id: "chattogram", name: "Chattogram", lat: 22.3569, lon: 91.7832 },
      { id: "rajshahi", name: "Rajshahi", lat: 24.3745, lon: 88.6042 },
      { id: "khulna", name: "Khulna", lat: 22.8456, lon: 89.5403 },
      { id: "sylhet", name: "Sylhet", lat: 24.8949, lon: 91.8687 },
    ],
  },
  { code: "KE", name: "Kenya", currency: "KES", hubs: [{ id: "nairobi", name: "Nairobi", lat: -1.2921, lon: 36.8219 }] },
  { code: "NG", name: "Nigeria", currency: "NGN", hubs: [{ id: "lagos", name: "Lagos", lat: 6.5244, lon: 3.3792 }] },
  { code: "GH", name: "Ghana", currency: "GHS", hubs: [{ id: "accra", name: "Accra", lat: 5.6037, lon: -0.187 }] },
  { code: "TZ", name: "Tanzania", currency: "TZS", hubs: [{ id: "dar_es_salaam", name: "Dar es Salaam", lat: -6.7924, lon: 39.2083 }] },
  { code: "UG", name: "Uganda", currency: "UGX", hubs: [{ id: "kampala", name: "Kampala", lat: 0.3476, lon: 32.5825 }] },
];
