/** VS Code's `compareFileNames` for a locale: numeric, case- and accent-insensitive, then by code unit. */
export function scmNameComparer(locale: string): (one: string, other: string) => number {
	const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
	return (one, other) => {
		const result = collator.compare(one, other);
		if (result !== 0 || one === other) return result;
		return one < other ? -1 : 1;
	};
}
