const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** VS Code's `compareFileNames`: numbers by value, case and accents aside, then by code unit. */
function compareNames(one: string, other: string): number {
	const result = collator.compare(one, other);
	if (result !== 0 || one === other) return result;
	return one < other ? -1 : 1;
}

/**
 * VS Code's `comparePaths`, which orders the Search view's files: segment by segment, lowercased and
 * by code unit, a file directly in a folder before what its subfolders hold, and the last segments
 * as file names.
 */
export function compareSearchPaths(one: string, other: string, separator: string): number {
	const oneParts = one.split(separator);
	const otherParts = other.split(separator);
	for (let index = 0; ; index += 1) {
		const oneLast = index === oneParts.length - 1;
		const otherLast = index === otherParts.length - 1;
		const onePart = oneParts[index] ?? '';
		const otherPart = otherParts[index] ?? '';
		if (oneLast && otherLast) return compareNames(onePart, otherPart);
		if (oneLast) return -1;
		if (otherLast) return 1;
		const oneLower = onePart.toLowerCase();
		const otherLower = otherPart.toLowerCase();
		if (oneLower !== otherLower) return oneLower < otherLower ? -1 : 1;
	}
}
