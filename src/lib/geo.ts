export interface Coordinates {
  lat: number;
  lng: number;
}

export interface OfficeSite {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export const PRESET_SITES: OfficeSite[] = [
  {
    id: 'hq-indiranagar',
    name: 'Indiranagar HQ',
    lat: 12.9784,
    lng: 77.6408,
    radiusMeters: 200,
  },
  {
    id: 'client-whitefield',
    name: 'Whitefield Client Site',
    lat: 12.9698,
    lng: 77.75,
    radiusMeters: 250,
  },
  {
    id: 'sf-downtown',
    name: 'Market St. Office',
    lat: 37.7897,
    lng: -122.4014,
    radiusMeters: 200,
  },
];

const EARTH_RADIUS_METERS = 6_371_000;

/**
 * Computes the great-circle distance in meters between two WGS-84 coordinates
 * using the Haversine formula.
 */
export function haversineDistanceMeters(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  return Math.round(
    2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
  );
}

/**
 * Offsets coordinates by approximate north and east meters for remote-location simulation.
 */
export function offsetCoordinatesMeters(
  origin: Coordinates,
  northMeters: number,
  eastMeters: number
): Coordinates {
  const dLat = (northMeters / EARTH_RADIUS_METERS) * (180 / Math.PI);
  const dLng =
    (eastMeters /
      (EARTH_RADIUS_METERS * Math.cos((origin.lat * Math.PI) / 180))) *
    (180 / Math.PI);

  return {
    lat: Number((origin.lat + dLat).toFixed(6)),
    lng: Number((origin.lng + dLng).toFixed(6)),
  };
}

export function formatCoords(coords: Coordinates): string {
  return `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${meters} m`;
}

interface BigDataCloudResponse {
  locality?: string;
  city?: string;
  principalSubdivision?: string;
  countryCode?: string;
  localityInfo?: {
    administrative?: Array<{ name?: string; order?: number }>;
    informative?: Array<{ name?: string; description?: string; order?: number }>;
  };
}

/**
 * Reverse-geocodes coordinates using BigDataCloud's free client-side API
 * (no API key required). Falls back gracefully to formatted coordinates offline.
 */
export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<string> {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
    lat
  )}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`;

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as BigDataCloudResponse;

    const parts: string[] = [];
    const subLocality = data.localityInfo?.administrative
      ?.filter((item) => item.name && item.name !== data.city && item.name !== data.principalSubdivision)
      ?.sort((a, b) => (b.order ?? 0) - (a.order ?? 0))?.[0]?.name;

    if (data.locality && !parts.includes(data.locality)) {
      parts.push(data.locality);
    } else if (subLocality) {
      parts.push(subLocality);
    }

    if (data.city && !parts.includes(data.city)) {
      parts.push(data.city);
    }

    if (parts.length === 0 && data.principalSubdivision) {
      parts.push(data.principalSubdivision);
    }

    if (parts.length > 0 && data.countryCode) {
      return `${parts.join(', ')}, ${data.countryCode}`;
    }
    if (parts.length > 0) {
      return parts.join(', ');
    }

    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  } catch {
    return `${lat.toFixed(4)}, ${lng.toFixed(4)} (coordinates)`;
  }
}
