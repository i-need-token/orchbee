import type { PageEntry, PageFact } from '../types/page-layout';

/** A part of what fills the context, after the mark it has in the picture Antigravity CLI draws. */
const PART = /^\S ([A-Z][\w -]*): (\S.*)$/u;
/** What says how to set it up outside the conversation, or only leads on to the parts. */
const LEFT_OUT = /^(?:Related: |To override, set |Token usage by category$)/u;

/** The page that tells what fills the context: how full it is, then its parts by name. */
export function usageEntries(rows: readonly string[]): PageEntry[] {
	const facts: PageFact[] = [];
	const lines: string[] = [];
	for (const row of rows) {
		const line = row.trim();
		const [, label, value] = PART.exec(line) ?? [];
		if (label !== undefined && value !== undefined) facts.push({ label, value });
		else if (line !== '' && !LEFT_OUT.test(line)) lines.push(line);
	}
	return [
		...lines.map((line): PageEntry => ({ key: line, kind: 'text', lines: [line] })),
		{ facts, key: 'parts', kind: 'facts' },
	];
}
