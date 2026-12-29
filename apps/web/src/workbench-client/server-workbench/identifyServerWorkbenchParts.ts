/**
 * What identifies these parts of a snapshot. A page names itself and moves to other addresses with
 * nobody asking, so neither its title nor its address makes it something else than was shown.
 */
export function identifyServerWorkbenchParts(parts: unknown): string {
	return (
		JSON.stringify(parts, (_key, value: unknown) =>
			typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'web'
				? { ...value, fileUrl: undefined, title: undefined, url: undefined }
				: value,
		) ?? ''
	);
}
