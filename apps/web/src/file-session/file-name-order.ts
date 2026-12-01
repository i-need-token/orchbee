/** Orders two entries' names. */
export type FileNameComparer = (one: string, other: string) => number;

/**
 * VS Code's `compareFileNames` for a locale, the host's without one: numbers by value, case and
 * accents aside, then by code unit.
 */
export function fileNameComparer(locale?: string): FileNameComparer {
	const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
	return (one, other) => {
		const result = collator.compare(one, other);
		if (result !== 0 || one === other) return result;
		return one < other ? -1 : 1;
	};
}

/**
 * VS Code's `comparePaths`, which orders lists of files: folder by folder, lowercased and by code
 * unit, a file directly in a folder before what its subfolders hold, and the last segments as names.
 */
export function compareFilePaths(
	one: string,
	other: string,
	separator: string,
	compareNames: FileNameComparer,
): number {
	const oneParts = one.split(separator);
	const otherParts = other.split(separator);
	for (let index = 0; ; index += 1) {
		const oneEnds = index === oneParts.length - 1;
		const otherEnds = index === otherParts.length - 1;
		const onePart = oneParts[index] ?? '';
		const otherPart = otherParts[index] ?? '';
		if (oneEnds && otherEnds) return compareNames(onePart, otherPart);
		if (oneEnds) return -1;
		if (otherEnds) return 1;
		const oneFolder = onePart.toLowerCase();
		const otherFolder = otherPart.toLowerCase();
		if (oneFolder !== otherFolder) return oneFolder < otherFolder ? -1 : 1;
	}
}
