import type {
	AgentPage,
	AgentPageChoice,
	AgentPageRow,
} from '../../../../../../../../agent-conversation-model';
import { editDiff, type EditDiff } from '../../../../../../../../agent-conversation-policy';

/** Something a page tells by a name for it, as what a background task ran. */
export interface PageFact {
	readonly label: string;
	readonly value: string;
}

/** A choice of a page without the marks Antigravity CLI draws beside its words. */
export interface PageChoice {
	readonly key: string;
	/** How a step names it. */
	readonly at: AgentPageChoice;
	readonly text: string;
	/** The title of the rows it stands under; null for none. */
	readonly heading: string | null;
	/** Whether it adds something to the page. */
	readonly adds: boolean;
	/** How many more choices it shows once chosen; null for one that shows none. */
	readonly more: number | null;
	/** The time of day it is from; null for one that has none. */
	readonly time: string | null;
	/** What it is set to, or what it is; null for neither. */
	readonly value: string | null;
	readonly checked: boolean | null;
	/** Whether it is the one that applies now. */
	readonly current: boolean;
	/** Whether the page's mark stands on it, or on what it offers. */
	readonly marked: boolean;
	/** What became of a file to review, or whether a server runs; null for any other choice. */
	readonly state: 'approved' | 'down' | 'rejected' | 'up' | null;
	/** More on it, once it is open. */
	readonly details: readonly PageEntry[];
	/** What it offers, once it is open. */
	readonly options: readonly PageChoice[];
}

/** One part of a page, which the card draws in one way. */
export type PageEntry =
	| { readonly kind: 'changes'; readonly key: string; readonly diff: EditDiff }
	| { readonly kind: 'choice'; readonly key: string; readonly choice: PageChoice }
	| { readonly kind: 'facts'; readonly key: string; readonly facts: readonly PageFact[] }
	| { readonly kind: 'heading'; readonly key: string; readonly text: string }
	/** Lines whose places matter, as a program's output or a table. */
	| { readonly kind: 'output'; readonly key: string; readonly text: string }
	| { readonly kind: 'text'; readonly key: string; readonly lines: readonly string[] };

export interface PageLayout {
	readonly entries: readonly PageEntry[];
	/** Whether what stands beside the choices describes them, rather than what they are set to. */
	readonly described: boolean;
}

/** A page's text is never taken to be broken to fewer characters a line than this. */
const NARROWEST = 40;
/** A line this long that goes on in lowercase was broken in the middle of a sentence. */
const SENTENCE = 60;
/** What stands beside a choice describes it from this many characters on. */
const DESCRIPTION = 33;

/** What a page says beside its title where it asks whether to go on. */
const ASKS = /\(y\/n\)$/u;
const REVIEWS = /^(?:Artifacts$|Action required\b)/u;
/** The pages whose last text is about the choice their mark stands on. */
const ABOUT_CHOICE = /^(?:Settings|Permission Config Editor)$/u;
/** What a page says beside its title where it shows one file's changes. */
const FILE_CHANGES = /\bchange \d+\/\d+\b/u;
/** The number of a line the person can comment on, which stands before each paragraph of a file. */
const GUTTER = /^[> ] {0,4}\d{0,4} {0,9}$/u;
const GUTTER_WIDTH = 10;
/** The squares Antigravity CLI draws its use of the context with, beside what they stand for. */
const PICTURE = /^(?:\S ){10,}\s+/u;
const TIP = /^\s*Tip: /u;
const DRAWN = /[\u2500-\u257F]/u;
const VERSION = /^\d+\.\d+\.\d+\S*$/u;
/** What a line of its own starts with: the mark of a list, or the name of a fact. */
const LINE_START = /^\s*(?:[•◦▪◉□⚠*+-]\s|\d+[.)]\s|[A-Z][\w ()-]{0,30}:(?:\s|$))/u;
const FACT = /^\s*([A-Z][\w ()-]{0,30}):\s+(\S.*)$/u;
const FACT_NAME = /^([A-Z][\w ()-]{0,30}):$/u;

const ADDS = /^\+ /u;
const MORE = /^⋯ (\d+) more\b/u;
const OPENED = /^[▸▾] /u;
const STATED = /^([✓✗]) /u;
const REVIEWED = /^([□✓✗]) (?:new|approved|rejected) /u;
const TIMED = /^\[(\d{2}:\d{2}:\d{2})\] /u;
const UNTRACKED = /^\? \[Untracked\] /u;
const CURRENT = /\s*\(current\)$/u;
const ASIDE = /^\((.+)\)$/u;

function stateOf(mark: string | undefined, reviews: boolean): PageChoice['state'] {
	if (mark === '✓') return reviews ? 'approved' : 'up';
	if (mark === '✗') return reviews ? 'rejected' : 'down';
	return null;
}

/**
 * The lines of a text without the breaks that only fit it to the Agent's screen: where the first
 * word of a line would not have fitted on the one above it, or goes on with its sentence.
 */
function unbroken(rows: readonly string[], width: number): string[] {
	const lines: string[] = [];
	let above = '';
	for (const row of rows) {
		const words = row.trimStart();
		const [first = ''] = words.split(' ', 1);
		const line = lines.at(-1);
		const goesOn =
			above.length + 1 + first.length > width ||
			(above.length >= SENTENCE && /^\p{Ll}/u.test(words));
		if (line !== undefined && above !== '' && goesOn && !LINE_START.test(row)) {
			// A word longer than a line, as a path, goes on where it was cut, and any at a hyphen.
			const cut = /\S-$/u.test(above) || (above.length >= width && !above.trim().includes(' '));
			lines[lines.length - 1] = `${line}${cut ? '' : ' '}${words}`;
		} else lines.push(row);
		above = row.trimEnd();
	}
	return lines;
}

/** Splits rows at the empty ones. */
function blocks(rows: readonly string[]): string[][] {
	const parts: string[][] = [[]];
	for (const row of rows) {
		if (row.trim() !== '') parts.at(-1)?.push(row);
		else if (parts.at(-1)?.length !== 0) parts.push([]);
	}
	return parts.filter((part) => part.length > 0);
}

/**
 * A block's lines as facts and text, in order. One fact alone is a line of text like any other,
 * except in a form, whose other fields read so.
 */
function lineEntries(lines: readonly string[], key: string, form: boolean): PageEntry[] {
	const entries: PageEntry[] = [];
	let facts: { readonly fact: PageFact; readonly lines: readonly string[] }[] = [];
	let text: string[] = [];
	const endText = (): void => {
		if (text.length === 0) return;
		const indent = Math.min(...text.map((line) => line.length - line.trimStart().length));
		entries.push({
			key: `${key}:${String(entries.length)}`,
			kind: 'text',
			lines: text.map((line) => line.slice(indent)),
		});
		text = [];
	};
	const endFacts = (): void => {
		if (facts.length > 1 || (form && facts.length > 0)) {
			endText();
			entries.push({
				facts: facts.map(({ fact }) => fact),
				key: `${key}:${String(entries.length)}`,
				kind: 'facts',
			});
		} else text.push(...facts.flatMap((one) => one.lines));
		facts = [];
	};
	for (let at = 0; at < lines.length; at += 1) {
		const line = lines[at] ?? '';
		const next = lines[at + 1] ?? '';
		const fact = FACT.exec(line);
		const name = FACT_NAME.exec(line)?.[1];
		if (fact !== null) {
			facts.push({ fact: { label: fact[1] ?? '', value: fact[2] ?? '' }, lines: [line] });
		} else if (name !== undefined && /^ {2,}\S/u.test(next)) {
			facts.push({ fact: { label: name, value: next.trim() }, lines: [line, next] });
			at += 1;
		} else if (name !== undefined && form && lines.length === 1) {
			facts.push({ fact: { label: name, value: '' }, lines: [line] });
		} else {
			endFacts();
			text.push(line);
		}
	}
	endFacts();
	endText();
	return entries;
}

/** The parts with the facts that follow one another together, whose names then line up. */
function withFactsJoined(parts: readonly PageEntry[]): PageEntry[] {
	const joined: PageEntry[] = [];
	for (const part of parts) {
		const last = joined.at(-1);
		if (part.kind === 'facts' && last?.kind === 'facts') {
			joined[joined.length - 1] = { ...last, facts: [...last.facts, ...part.facts] };
		} else joined.push(part);
	}
	return joined;
}

/** A text of a page, a part for each of its paragraphs, lists and tables. */
function textEntries(
	rows: readonly string[],
	key: string,
	width: number,
	form = false,
): PageEntry[] {
	const kept = rows.filter((row) => !TIP.test(row)).map((row) => row.replace(PICTURE, ''));
	const parts = blocks(kept).flatMap((block, index): PageEntry[] => {
		const at = `${key}:${String(index)}`;
		if (block.some((row) => DRAWN.test(row))) {
			return [{ key: at, kind: 'output', text: block.join('\n') }];
		}
		const [only = ''] = block;
		if (block.length === 1 && VERSION.test(only)) return [{ key: at, kind: 'heading', text: only }];
		return lineEntries(unbroken(block, width), at, form);
	});
	return withFactsJoined(parts);
}

/** A background task: what it is, then what it printed as it printed it. */
function taskEntries(rows: readonly string[], width: number): PageEntry[] {
	const at = rows.indexOf('Output');
	const about = at === -1 ? rows : rows.slice(0, at);
	const printed =
		at === -1
			? ''
			: rows
					.slice(at + 1)
					.join('\n')
					.trim();
	const facts = textEntries(
		about.filter((row) => !row.startsWith('Type:')),
		'about',
		width,
	);
	return printed === '' ? facts : [...facts, { key: 'output', kind: 'output', text: printed }];
}

/** A page that holds only text. */
function writtenEntries(page: AgentPage, rows: readonly string[], width: number): PageEntry[] {
	if (page.note !== null && FILE_CHANGES.test(page.note)) {
		const diff = editDiff(rows.map((row) => row.replace(/^>/u, ' ')));
		if (diff !== null) return [{ diff, key: 'changes', kind: 'changes' }];
	}
	if (page.title === 'Task Details') return taskEntries(rows, width);
	const filled = rows.filter((row) => row !== '');
	const numbered =
		filled.some((row) => /\d/u.test(row.slice(0, GUTTER_WIDTH))) &&
		filled.every((row) => GUTTER.test(row.slice(0, GUTTER_WIDTH)));
	const text = numbered ? rows.map((row) => row.slice(GUTTER_WIDTH)) : rows;
	return textEntries(
		text,
		'text',
		numbered ? Math.max(NARROWEST, width - GUTTER_WIDTH) : width,
		page.field?.search === false,
	);
}

function choiceOf(
	row: AgentPageRow,
	at: AgentPageChoice,
	heading: string | null,
	reviews: boolean,
): PageChoice {
	const more = MORE.exec(row.text)?.[1];
	const mark = (reviews ? REVIEWED : STATED).exec(row.text)?.[1];
	const time = TIMED.exec(row.text)?.[1] ?? null;
	const adds = ADDS.test(row.text);
	const text = row.text
		.replace(reviews ? REVIEWED : STATED, '')
		.replace(ADDS, '')
		.replace(OPENED, '')
		.replace(TIMED, '')
		.replace(UNTRACKED, '')
		.replace(CURRENT, '');
	// What a file to review can take is on its buttons.
	let value = reviews ? null : row.value;
	const applies = CURRENT.test(row.text) || value === 'current';
	if (value === 'current') value = null;
	return {
		adds,
		at,
		checked: row.checked,
		current: applies,
		details: [],
		heading,
		key: `${at.text}\n${String(at.above)}`,
		marked: row.marked,
		more: more === undefined ? null : Number(more),
		options: [],
		state: stateOf(mark, reviews),
		text: adds ? text.replace(/\.{3}$/u, '…') : text,
		time,
		value,
	};
}

/** A page's rows, each choice with what it opens to, and the lines of each text together. */
type PagePart =
	| {
			readonly kind: 'choice';
			readonly choice: PageChoice;
			readonly details: string[];
			readonly options: PageChoice[];
	  }
	| { readonly kind: 'heading'; readonly text: string }
	| { readonly kind: 'text'; readonly lines: string[] };

function partsOf(rows: readonly AgentPageRow[], reviews: boolean): PagePart[] {
	const above = new Map<string, number>();
	const parts: PagePart[] = [];
	let heading: string | null = null;
	for (const row of rows) {
		const last = parts.at(-1);
		switch (row.kind) {
			case 'text':
				if (last?.kind === 'text') last.lines.push(row.text);
				else parts.push({ kind: 'text', lines: [row.text] });
				break;
			case 'detail':
				if (last?.kind === 'choice') last.details.push(row.text);
				break;
			case 'heading':
				heading = row.text;
				parts.push({ kind: 'heading', text: row.text });
				break;
			case 'choice': {
				const at = { above: above.get(row.text) ?? 0, text: row.text };
				above.set(row.text, at.above + 1);
				const choice = choiceOf(row, at, heading, reviews);
				if (row.nested && last?.kind === 'choice') last.options.push(choice);
				else parts.push({ choice, details: [], kind: 'choice', options: [] });
			}
		}
	}
	return parts;
}

/** Whether the page asks to confirm that the person leaves it, over what it showed before. */
export function asksToLeave({ note }: AgentPage): boolean {
	return note !== null && ASKS.test(note);
}

/** A page's rows as the card draws them, by how Antigravity CLI writes its pages. */
export function pageLayout(page: AgentPage): PageLayout {
	const { rows, title } = page;
	if (asksToLeave(page)) return { described: false, entries: [] };
	const texts = rows.flatMap(({ kind, text }) => (kind === 'text' ? [text] : []));
	const width = Math.max(NARROWEST, ...texts.map(({ length }) => length));
	if (texts.length === rows.length) {
		return { described: false, entries: writtenEntries(page, texts, width) };
	}
	const parts = partsOf(rows, REVIEWS.test(title));
	// A setting says what it does once it is open; before that the person has not asked.
	const end = parts.at(-1);
	const about = ABOUT_CHOICE.test(title) && end?.kind === 'text' ? end : null;
	const asked = (part: Extract<PagePart, { readonly kind: 'choice' }>): boolean =>
		title === 'Settings' ? part.options.length > 0 : part.choice.marked;
	const listed: PageEntry[] = [];
	const aside: PageEntry[] = [];
	parts.forEach((part, index) => {
		if (part === about) return;
		const key = `${part.kind}:${String(index)}`;
		switch (part.kind) {
			case 'heading':
				listed.push({ key, kind: 'heading', text: part.text });
				break;
			case 'text': {
				const said = textEntries(part.lines, key, width);
				const [only] = said;
				// A line that leads to the choices stays before them; more than that is for whoever
				// looks for it, after them.
				const leads = said.length === 1 && only?.kind === 'text' && only.lines.length === 1;
				(index === 0 && !leads ? aside : listed).push(...said);
				break;
			}
			case 'choice': {
				const { choice, options } = part;
				const [detail = ''] = part.details;
				const value =
					part.details.length === 1 && choice.value === null
						? (ASIDE.exec(detail)?.[1] ?? null)
						: null;
				const details = value === null ? part.details : [];
				const more = about !== null && asked(part) ? about.lines : [];
				listed.push({
					choice: {
						...choice,
						details: textEntries([...details, ...more], key, width, details.length > 0),
						marked: choice.marked || options.some(({ marked }) => marked),
						options,
						value: value ?? choice.value,
					},
					key: choice.key,
					kind: 'choice',
				});
			}
		}
	});
	return {
		described: rows.some(({ value }) => value !== null && value.length >= DESCRIPTION),
		entries: [...listed, ...aside],
	};
}
