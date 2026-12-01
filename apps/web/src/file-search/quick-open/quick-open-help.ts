import type { QuickOpenEntry } from './quick-open-rows';
import { quickOpenRowId } from './quickOpenRowId';

/** The prefixes Quick Open's text can start with, in VS Code's order; empty for the files session. */
export const QUICK_OPEN_PREFIXES = ['', ':', '::', '%', '>'] as const;

export type QuickOpenPrefix = (typeof QUICK_OPEN_PREFIXES)[number];

/** The help's copy, in the person's language. */
export interface QuickOpenHelpTexts {
	readonly descriptions: Readonly<Record<QuickOpenPrefix, string>>;
	readonly helpPlaceholder: string;
	readonly helpRow: (prefix: string, description: string) => string;
}

/**
 * The rows of Quick Open's help, as VS Code lists its quick access providers: each prefix with what
 * it is for and the keys that go there, whose names hold the text typed after the help's own prefix.
 * Choosing one puts its prefix in the field.
 */
export function quickOpenHelpEntries(
	typed: string,
	{ descriptions, helpRow }: QuickOpenHelpTexts,
	keysOf: (prefix: QuickOpenPrefix) => string | undefined,
): QuickOpenEntry[] {
	return QUICK_OPEN_PREFIXES.flatMap((prefix): QuickOpenEntry[] => {
		const label = prefix === '' ? '…' : prefix;
		if (!label.includes(typed)) return [];
		const description = descriptions[prefix];
		return [
			{
				accessibleName: helpRow(label, description),
				completes: prefix,
				description,
				id: quickOpenRowId(`prefix:${prefix}`),
				keys: keysOf(prefix),
				kind: 'item',
				label,
				value: { kind: 'prefix' },
			},
		];
	});
}
