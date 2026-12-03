// "This is basically a two dimensional parameter space that converges zero
// and infinity where null is the origin (zero) and unknown is infinity."
// — Robert
export type LocationPrecision =
	| "unknown"
	| "approximate"
	| "uncertain"
	| "approximate-uncertain";

export interface LocationInput {
	name?: string | null;
	sublocation?: string | null;
	city?: string | null;
	state?: string | null;
	postalCode?: string | null;
	country?: string | null;
	latitude?: number | null;
	longitude?: number | null;
	altitudeMeters?: number | null;
	precision?: LocationPrecision | null;
	timezone?: string | null;
}

export interface Location extends LocationInput {
	id: string;
	streetNumber?: string;
	streetName?: string;
	locality?: string;
	county?: string;
	countryCode?: string;
	displayName?: string;
}
