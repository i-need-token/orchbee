/** A row's identity, which the list's element identities hold, so it holds no white space. */
export function quickOpenRowId(key: string): string {
	return key.replaceAll(/[%\s]/gu, (unit) => `%${unit.codePointAt(0)?.toString(16) ?? ''};`);
}
