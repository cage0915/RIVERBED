export type LocatedPeak = {
    name: string;
    latitude: number;
    longitude: number;
    elevation?: number | null;
};

const EARTH_RADIUS_METRES = 6_378_137;
export const MINIMUM_FAMILY_CONTOUR_METRES = 400;
const FAMILY_CONTOUR_PADDING_METRES = 100;

export function mountainFamilyCentre(peaks: readonly LocatedPeak[]) {
    if (peaks.length === 0) return null;
    return {
        latitude: peaks.reduce((sum, peak) => sum + peak.latitude, 0) / peaks.length,
        longitude: peaks.reduce((sum, peak) => sum + peak.longitude, 0) / peaks.length,
    };
}

export function mountainOffsetMetres(
    centre: { latitude: number; longitude: number },
    peak: { latitude: number; longitude: number },
) {
    const radians = Math.PI / 180;
    return {
        east:
            (peak.longitude - centre.longitude) *
            radians *
            EARTH_RADIUS_METRES *
            Math.cos(centre.latitude * radians),
        north:
            (peak.latitude - centre.latitude) * radians * EARTH_RADIUS_METRES,
    };
}

export function mountainFamilyContourBoundary(peaks: readonly LocatedPeak[]) {
    const centre = mountainFamilyCentre(peaks);
    if (!centre) return MINIMUM_FAMILY_CONTOUR_METRES;
    const furthestAxis = peaks.reduce((maximum, peak) => {
        const offset = mountainOffsetMetres(centre, peak);
        return Math.max(maximum, Math.abs(offset.east), Math.abs(offset.north));
    }, 0);
    return Math.max(
        MINIMUM_FAMILY_CONTOUR_METRES,
        Math.ceil((2 * (furthestAxis + FAMILY_CONTOUR_PADDING_METRES)) / 20) * 20,
    );
}

export function mountainFamilyContourMarkers(peaks: readonly LocatedPeak[]) {
    const centre = mountainFamilyCentre(peaks);
    if (!centre) return [];
    const boundary = mountainFamilyContourBoundary(peaks);
    return peaks.map((peak) => {
        const offset = mountainOffsetMetres(centre, peak);
        return {
            name: peak.name,
            left: 50 + (offset.east / boundary) * 100,
            top: 50 - (offset.north / boundary) * 100,
        };
    });
}
