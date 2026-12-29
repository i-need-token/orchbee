import { workbenchMessages, type IntlShape } from '@orchbee/i18n';

/** How many names a sentence says at most. */
const SHOWN_NAMES = 3;

/**
 * The terminals or web pages a sentence about a Workspace's change of machine names: each name once,
 * with how many share it, as several idle terminals do; the first three, then how many more there are.
 */
export function formatWorkbenchMachineMoveNames(intl: IntlShape, names: readonly string[]): string {
	const counts = new Map<string, number>();
	for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
	const entries = [...counts];
	const words = entries
		.slice(0, SHOWN_NAMES)
		.map(([name, count]) => intl.formatMessage(workbenchMessages.machineMoveName, { count, name }));
	const more = entries.slice(SHOWN_NAMES).reduce((total, [, count]) => total + count, 0);
	if (more > 0) {
		words.push(intl.formatMessage(workbenchMessages.machineMoveNamesMore, { count: more }));
	}
	return intl.formatList(words, { style: 'long', type: 'conjunction' });
}
