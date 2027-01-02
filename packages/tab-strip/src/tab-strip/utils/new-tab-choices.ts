import type { TabStripNewTabChoice, TabStripNewTabSection } from '../types/tab-strip-options';

/**
 * What a section's submenu lists for `query`: the section's less used choices, and once something is
 * typed every choice of the section it names, so that none the section has is reported missing.
 */
export function findNewTabChoices(
	{ choices, more }: TabStripNewTabSection,
	query: string,
): readonly TabStripNewTabChoice[] {
	const needle = query.trim().toLocaleLowerCase();
	const rest = more?.choices ?? [];
	if (needle === '') return rest;
	return [...choices, ...rest].filter(({ label, otherNames = [] }) =>
		[label, ...otherNames].some((name) => name.toLocaleLowerCase().includes(needle)),
	);
}

/**
 * The sections a New Tab menu opened with, for as long as it is open: a choice that came since, as an
 * Agent that a lookup found, joins the end of its section's submenu, and no row moves under the
 * pointer. Without a submenu there it shows at the next opening.
 */
export function withLaterNewTabChoices(
	opened: readonly TabStripNewTabSection[],
	now: readonly TabStripNewTabSection[],
): readonly TabStripNewTabSection[] {
	return opened.map((section) => {
		const { choices, id, more } = section;
		const current = now.find((candidate) => candidate.id === id);
		if (more === undefined || current === undefined) return section;
		const known = new Set([...choices, ...more.choices].map((choice) => choice.id));
		const later = [...current.choices, ...(current.more?.choices ?? [])].filter(
			(choice) => !known.has(choice.id),
		);
		return { ...section, more: { ...more, choices: [...more.choices, ...later] } };
	});
}
