import type { Address, DistrictMap } from './model';

/** Camera/label geometry only. The rendered and lookup boundaries stay complete. */
export function mapFocusGeometry(geo: DistrictMap, agencyId?: string, address?: Address | null): DistrictMap {
  // SF's Farallon Islands belong to District 4, but a citywide opening camera
  // should keep the populated city readable. Offshore searches use full extent.
  if (agencyId !== 'san-francisco' || (address && address.lon < -122.6)) return geo;
  return {
    ...geo,
    features: geo.features.map((feature) => {
      if (feature.geometry.type !== 'MultiPolygon') return feature;
      const coordinates = feature.geometry.coordinates.filter((polygon) =>
        polygon[0].some(([lon]) => lon > -122.6),
      );
      return coordinates.length
        ? { ...feature, geometry: { ...feature.geometry, coordinates } }
        : feature;
    }),
  };
}
