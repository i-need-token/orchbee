const NUMBER = /^\d+$/u;

function compareIdentifiers(left: readonly string[], right: readonly string[]): number {
	for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
		const a = left[index];
		const b = right[index];
		if (a === undefined || b === undefined) return a === undefined ? -1 : 1;
		if (a === b) continue;
		const isNumber = NUMBER.test(a);
		if (isNumber && NUMBER.test(b)) return Number(a) - Number(b);
		if (isNumber !== NUMBER.test(b)) return isNumber ? -1 : 1;
		return a < b ? -1 : 1;
	}
	return 0;
}

function identifiers(version: string): { readonly core: string[]; readonly stage: string[] } {
	const cut = version.indexOf('-');
	return cut === -1
		? { core: version.split('.'), stage: [] }
		: { core: version.slice(0, cut).split('.'), stage: version.slice(cut + 1).split('.') };
}

/** Semantic Versioning precedence: negative when `left` is the older version. */
export function compareReleaseVersions(left: string, right: string): number {
	const a = identifiers(left);
	const b = identifiers(right);
	const core = compareIdentifiers(a.core, b.core);
	if (core !== 0) return core;
	// A finished version is newer than its own pre-releases.
	if (a.stage.length === 0 || b.stage.length === 0) return b.stage.length - a.stage.length;
	return compareIdentifiers(a.stage, b.stage);
}
