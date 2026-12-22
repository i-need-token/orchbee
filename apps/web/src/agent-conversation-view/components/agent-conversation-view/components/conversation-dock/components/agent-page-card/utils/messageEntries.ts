import type { AgentPage, AgentPageRow } from '../../../../../../../../agent-conversation-model';
import type { PageChoice, PageEntry, PageMessage } from '../types/page-layout';

const AGE = /^\((?:just now|(\d+)([dhm]) ago)\)/u;
const CHANGED = /\b(\d+) files? changed \+(\d+) [-−](\d+)/u;
/** What Antigravity CLI says of a message whose steps it no longer keeps. */
const CLEARED = /\bcan't rewind here\b/u;
const CURRENT = '(current)';
const CUT = /\.{3}$/u;

const UNITS = { d: 'day', h: 'hour', m: 'minute' } as const;

function ageOf(said: string): PageMessage['age'] {
	const age = AGE.exec(said);
	if (age === null) return null;
	const [, count, unit] = age;
	return unit === 'd' || unit === 'h' || unit === 'm'
		? { count: Number(count), unit: UNITS[unit] }
		: { count: 0, unit: 'second' };
}

function messageOf(said: string): PageMessage {
	const [, files, added, removed] = CHANGED.exec(said) ?? [];
	return {
		age: ageOf(said),
		changed:
			files === undefined
				? null
				: { added: Number(added), files: Number(files), removed: Number(removed) },
		kept: !CLEARED.test(said),
	};
}

/**
 * The rows of the page that lists the person's messages to go back to, each with what Antigravity
 * CLI says under it, and where the conversation is now after the last one.
 */
export function messageEntries({ rows }: AgentPage): PageEntry[] {
	const above = new Map<string, number>();
	const entries: PageEntry[] = [];
	const choiceOf = ({ marked, text }: AgentPageRow, said: string): PageChoice => {
		const at = { above: above.get(text) ?? 0, text };
		above.set(text, at.above + 1);
		const current = text === CURRENT;
		return {
			adds: false,
			at,
			checked: null,
			current,
			details: [],
			heading: null,
			key: `${text}\n${String(at.above)}`,
			marked,
			message: current ? null : messageOf(said),
			more: null,
			options: [],
			state: null,
			text: current ? '' : text.replace(CUT, '…'),
			time: null,
			value: null,
		};
	};
	rows.forEach((row, index) => {
		if (row.kind !== 'choice') return;
		const next = rows[index + 1];
		const choice = choiceOf(row, next?.kind === 'detail' ? next.text : '');
		entries.push({ choice, key: choice.key, kind: 'choice' });
	});
	return entries;
}
