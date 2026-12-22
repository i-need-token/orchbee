import type { PageEntry, PageFact } from '../types/page-layout';

/** A part of what fills the context, after the mark it has in the picture Antigravity CLI draws. */
const PART = /^\S ([A-Z][\w -]*): (\S.*)$/u;
/** The title of a list under the parts, before the command that opens what it lists. */
const LIST = /^([A-Z][\w -]*) · \/\S+$/u;
/** One thing of such a list, and how much of the context it fills. */
const LISTED = /^└ (.+): (\S+ tokens)$/u;
/** The Agent's own folder for a conversation's files, before the name of one. */
const OWN_FOLDER = /^.*[\\/]brain[\\/][\da-f-]{36}[\\/]/u;
/** What says how to set it up outside the conversation, or only leads on to the parts. */
const LEFT_OUT = /^(?:Related: |To override, set |Token usage by category$)/u;

/**
 * The page that tells what fills the context: how full it is, then its parts by name, and what some
 * of them hold.
 */
export function usageEntries(rows: readonly string[]): PageEntry[] {
	const facts: PageFact[] = [];
	const lines: string[] = [];
	const lists: { readonly facts: PageFact[]; readonly title: string }[] = [];
	for (const row of rows) {
		const line = row.trim();
		const [, label, value] = PART.exec(line) ?? [];
		const [, listed, size] = LISTED.exec(line) ?? [];
		const title = LIST.exec(line)?.[1];
		const list = lists.at(-1);
		if (label !== undefined && value !== undefined) facts.push({ label, value });
		else if (title !== undefined) lists.push({ facts: [], title });
		else if (list !== undefined && listed !== undefined && size !== undefined) {
			list.facts.push({ label: listed.replace(OWN_FOLDER, ''), value: size });
		} else if (line !== '' && !LEFT_OUT.test(line)) lines.push(line);
	}
	return [
		...lines.map((line): PageEntry => ({ key: line, kind: 'text', lines: [line] })),
		{ facts, key: 'parts', kind: 'facts' },
		...lists.flatMap(({ facts: held, title }): PageEntry[] => [
			{ key: `title:${title}`, kind: 'heading', text: title },
			{ facts: held, key: `list:${title}`, kind: 'facts' },
		]),
	];
}
