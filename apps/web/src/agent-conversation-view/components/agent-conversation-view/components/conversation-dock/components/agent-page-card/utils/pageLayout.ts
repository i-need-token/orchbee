import type {
	AgentPage,
	AgentPageChoice,
	AgentPageRow,
} from '../../../../../../../../agent-conversation-model';
import {
	editDiff,
	listsMessages,
	subagentName,
	type RewindPoint,
} from '../../../../../../../../agent-conversation-policy';
import { HOOKS_REVIEW, PLUGINS } from '../constants/page-titles';
import type { PageChoice, PageEntry, PageFact, PageLayout, PageLink } from '../types/page-layout';
import { messageEntries } from './messageEntries';
import { saysBusy, saysSignIn } from './page-words';
import { usageEntries } from './usageEntries';

/** A page's text is never taken to be broken to fewer characters a line than this. */
const NARROWEST = 40;
/** A line this long that goes on in lowercase was broken in the middle of a sentence. */
const SENTENCE = 60;
/** What stands beside a choice describes it from this many characters on. */
const DESCRIPTION = 33;

const REVIEWS = /^(?:Artifacts$|Action required\b)/u;
/** The pages whose last text is about the choice their mark stands on. */
const ABOUT_CHOICE = /^(?:Settings|Permission Config Editor)$/u;
const SERVERS = /^MCP(?: Servers)?$/u;
/** The page of the subagents, each under the message that started it, and of the Agents to choose. */
const AGENTS = 'Create New Agents';
/**
 * The titles that tell nothing where all of a page's choices stand under them, as that of the tasks
 * the Agent sent to the background itself, or of MCP servers, which names plugins for any of them.
 */
const TITLE_OF_ALL =
	/^(?:Agent Backgrounded|Available Agents(?: {2}\(active: .+\))?|Plugins \(.+\))$/u;
/** What Antigravity CLI puts before what a task printed once it ended, how long it took first. */
const TASK_ENDED =
	/^(?:Duration: (\S+)\s+)?(?:Command exited with code -?\d+\.\s*)?(?:Command output:[^\S\n]*\n+|No output from the command\.$)?/u;
/** What it says while one that goes on has printed nothing. */
const NO_OUTPUT = '(no output)';
/**
 * What the title of the page already asks in Orchbee's words, a key the card does without, and that
 * a plugin's servers take what is saved.
 */
const LEFT_OUT =
	/^\s*(?:Select a config scope to edit:|Press Enter to return\.|\S+ is enabled: its MCP servers restart\b.*)$/u;
/** What a page says beside its title where it shows one file's changes. */
const FILE_CHANGES = /\bchange \d+\/\d+\b/u;
/** The number of a line the person can comment on, which stands before each paragraph of a file. */
const GUTTER = /^[> ] {0,4}\d{0,4} {0,9}$/u;
const GUTTER_WIDTH = 10;
/** The squares Antigravity CLI draws its use of the context with, beside what they stand for. */
const PICTURE = /^(?:\S ){10,}\s+/u;
/** What a page says of the screen Antigravity CLI draws it on, or of its keys. */
const ASIDE_LINE = /^\s*(?:Tip: |\(widen the terminal to see a preview\)$)/u;
/** The page Antigravity CLI's first run begins with, and what it asks of the colors it draws in. */
const FIRST_RUN = 'Welcome to Antigravity CLI!';
const COLORS = 'Choose your color scheme:';
/** The title of what that page can bring over from another Agent, which each choice under it says. */
const BRINGS_OVER = 'Migration options:';
/** A hook as Antigravity CLI lists it: when it runs, and in the lines below for which tools and what. */
const HOOK = /^• (.+) \(\w+\)$/u;
const HOOK_TOOLS = /^ {2}Tools: (.+)$/u;
/** How a choice begins that goes on under it with all the person agrees to. */
const AGREES = /^Yes, I agree to /u;
/** A line that points to a page on the web by its name, and the title of several. */
const LINK = /^\s*-\s+([^:]+):\s+(https?:\/\/\S+)$/u;
const LINKS = 'Links:';
/**
 * A line that ends in an address too long for anyone to read, as that of a page to sign in on, with
 * what it says before that.
 */
const LONG_ADDRESS = /^(.*?)\s*(https?:\/\/\S{80,})$/u;
/** What the marketplace says of the plugins of others, which ends in where to read more on the web. */
const PLUGINS_OF_OTHERS = /^(Google does not control the availability\b.*): (https?:\/\/\S+)$/u;
const DRAWN = /[\u2500-\u257F]/u;
const VERSION = /^\d+\.\d+\.\d+\S*$/u;
/** What a line of its own starts with: the mark of a list, the name of a fact, or a path. */
const LINE_START =
	/^\s*(?:[•◦▪◉□⚠*+-]\s|\d+[.)]\s|[A-Z][\w ()-]{0,30}:(?:\s|$)|(?:[A-Za-z]:|~)[\\/])/u;
const FACT = /^\s*([A-Z][\w ()-]{0,30}):\s+(\S.*)$/u;
const FACT_NAME = /^([A-Z][\w ()-]{0,30}):$/u;
/** The first of a plugin's MCP servers; the others stand in lines of their own below it. */
const SERVERS_FACT = /^MCP:\s/u;

const ADDS = /^\+ /u;
const MORE = /^⋯ (\d+) more\b/u;
const OPENED = /^[▸▾] /u;
/** How a server stands: it runs, it does not, it is turned off, or it starts. */
const STATED = /^([✓✗]) |^[-\u2800-\u28FF] /u;
const REVIEWED = /^([□✓✗]) (?:new|approved|rejected) /u;
const TIMED = /^\[(\d{2}:\d{2}:\d{2})\] /u;
const UNTRACKED = /^\? \[Untracked\] /u;
/** The one that applies now, or the conversation that is open among the earlier ones. */
const CURRENT = /^\[CURRENT\] |\s*\(current\)$/u;
const ASIDE = /^\((.+)\)$/u;

function stateOf(
	mark: string | undefined,
	value: string | null,
	title: string,
): PageChoice['state'] {
	const reviews = REVIEWS.test(title);
	if (mark === '✓' && title === PLUGINS) return 'installed';
	if (mark === '✓') return reviews ? 'approved' : 'up';
	if (mark === '✗') return reviews ? 'rejected' : 'down';
	if (!SERVERS.test(title)) return null;
	if (value === 'disabled') return 'off';
	return value === 'initializing...' ? 'starting' : null;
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

/** The pages on the web a block lists; null for a block that says anything else. */
function linksIn(block: readonly string[]): PageLink[] | null {
	const links: PageLink[] = [];
	for (const row of block) {
		if (row.trim() === LINKS) continue;
		const [, label = '', href = ''] = LINK.exec(row) ?? [];
		if (href === '') return null;
		links.push({ href, label });
	}
	return links.length === 0 ? null : links;
}

/** The lines of a paragraph, with the long addresses in them as links of their own. */
function linkedEntries(lines: readonly string[], key: string, form: boolean): PageEntry[] {
	const [, others = '', policy = ''] = PLUGINS_OF_OTHERS.exec(lines.join(' ')) ?? [];
	if (policy !== '') {
		return [
			{ key: `${key}:others`, kind: 'text', lines: [others] },
			{ key: `${key}:policy`, kind: 'links', links: [{ href: policy, label: 'Privacy Policy' }] },
		];
	}
	const at = lines.findIndex((line) => LONG_ADDRESS.test(line));
	if (at === -1) return lineEntries(lines, key, form);
	const [, words = '', href = ''] = LONG_ADDRESS.exec(lines[at] ?? '') ?? [];
	const before = [...lines.slice(0, at), ...(words.trim() === '' ? [] : [words])];
	return [
		...lineEntries(before, `${key}:before`, form),
		{ key: `${key}:link`, kind: 'links', links: [{ href, label: null }] },
		...linkedEntries(lines.slice(at + 1), `${key}:after`, form),
	];
}

/** A text of a page, a part for each of its paragraphs, lists and tables. */
function textEntries(
	rows: readonly string[],
	key: string,
	width: number,
	form = false,
): PageEntry[] {
	const kept = rows.filter((row) => !ASIDE_LINE.test(row)).map((row) => row.replace(PICTURE, ''));
	const parts = blocks(kept).flatMap((block, index): PageEntry[] => {
		const at = `${key}:${String(index)}`;
		if (block.some((row) => DRAWN.test(row))) {
			return [{ key: at, kind: 'output', text: block.join('\n') }];
		}
		const [only = ''] = block;
		if (block.length === 1 && VERSION.test(only)) return [{ key: at, kind: 'heading', text: only }];
		const links = linksIn(block);
		if (links !== null) return [{ key: at, kind: 'links', links }];
		return linkedEntries(unbroken(block, width), at, form);
	});
	return withFactsJoined(parts);
}

/**
 * A background task: what it is, then what it printed as it printed it. `scrolled` past its first
 * rows it may show only the latter.
 */
function taskEntries(rows: readonly string[], width: number, scrolled: boolean): PageEntry[] {
	const at = rows.indexOf('Output');
	const all = scrolled ? 0 : rows.length;
	const printed = rows
		.slice(at === -1 ? all : at + 1)
		.join('\n')
		.trim();
	const parts = textEntries(
		rows.slice(0, at === -1 ? all : at).filter((row) => !row.startsWith('Type:')),
		'about',
		width,
		true,
	);
	const [ended = '', took] = (at === -1 ? null : TASK_ENDED.exec(printed)) ?? [];
	if (took !== undefined) {
		parts.push({ facts: [{ label: 'Duration', value: took }], key: 'took', kind: 'facts' });
	}
	const text = printed.slice(ended.length);
	if (text === NO_OUTPUT) parts.push({ key: 'output', kind: 'text', lines: [text] });
	else if (text !== '') parts.push({ key: 'output', kind: 'output', text });
	return withFactsJoined(parts);
}

/** What one hook runs and for which tools, from the lines below the one that says when. */
function hookFacts(lines: readonly string[]): PageFact[] {
	const tools = HOOK_TOOLS.exec(lines[0] ?? '')?.[1];
	const command = lines
		.slice(tools === undefined ? 0 : 1)
		.map((line) => line.slice(2))
		.join('\n')
		.trim();
	return [
		...(tools === undefined ? [] : [{ label: 'Tools', value: tools }]),
		...(command === '' ? [] : [{ label: 'Command', value: command }]),
	];
}

/**
 * The hooks of a plugin, under what Antigravity CLI says of them: what each runs, by when it does,
 * or their file as it is where the CLI can't tell that.
 */
function hookEntries(rows: readonly string[], width: number): PageEntry[] {
	const warning = rows.findIndex((row) => row.startsWith('⚠'));
	const end = rows.indexOf('', Math.max(0, warning));
	const about = end === -1 ? rows : rows.slice(0, end);
	const hooks = end === -1 ? [] : rows.slice(end + 1);
	const entries = textEntries(
		about.filter((row) => !HOOKS_REVIEW.test(row.trimStart())),
		'about',
		width,
	);
	if (!hooks.some((row) => HOOK.test(row))) {
		const text = hooks.join('\n').trimEnd();
		return text === '' ? entries : [...entries, { key: 'output', kind: 'output', text }];
	}
	let last: string | null = null;
	let lines: string[] = [];
	const endHook = (): void => {
		const facts = hookFacts(lines);
		if (facts.length > 0) {
			entries.push({ facts, key: `hook:${String(entries.length)}`, kind: 'facts' });
		}
		lines = [];
	};
	for (const row of hooks) {
		const moment = HOOK.exec(row)?.[1];
		if (moment === undefined) {
			lines.push(row);
			continue;
		}
		endHook();
		if (moment !== last) {
			entries.push({ key: `moment:${String(entries.length)}`, kind: 'heading', text: moment });
		}
		last = moment;
	}
	endHook();
	return entries;
}

/** A page that holds only text. */
function writtenEntries(page: AgentPage, rows: readonly string[], width: number): PageEntry[] {
	if (page.note !== null && FILE_CHANGES.test(page.note)) {
		const diff = editDiff(
			rows.map((row) => row.replace(/^>/u, ' ')),
			'file',
		);
		if (diff !== null) return [{ diff, key: 'changes', kind: 'changes' }];
	}
	if (page.title === 'Task Details') {
		return taskEntries(rows, width, page.window !== null && page.window.first > 1);
	}
	if (page.title === 'Context Usage') {
		return usageEntries(rows.map((row) => row.replace(PICTURE, '')));
	}
	if (HOOKS_REVIEW.test(page.title)) return hookEntries(rows, width);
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
	title: string,
): PageChoice {
	const reviews = REVIEWS.test(title);
	const more = MORE.exec(row.text)?.[1];
	const mark = (reviews ? REVIEWED : STATED).exec(row.text)?.[1];
	const time = TIMED.exec(row.text)?.[1] ?? null;
	const adds = ADDS.test(row.text);
	const subagent = title === AGENTS && row.nested;
	const text = ((subagent ? subagentName(row.text) : null) ?? row.text)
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
		message: null,
		more: more === undefined ? null : Number(more),
		options: [],
		state: stateOf(mark, row.value, title),
		text: adds ? text.replace(/\.{3}$/u, '…') : text,
		time,
		value,
	};
}

/** Adds a line of what an open choice tells: another of a plugin's MCP servers joins the first. */
function addDetail(details: string[], line: string): void {
	const above = details.at(-1);
	if (above !== undefined && SERVERS_FACT.test(above) && !FACT.test(line)) {
		details[details.length - 1] = `${above} · ${line.trim()}`;
	} else details.push(line);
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

/**
 * The rows the card shows of a page: not its buttons nor what becomes of a form, which stand in the
 * card's foot, nor what its title says already, nor the colors Antigravity CLI could draw its own
 * screen in, which shows nowhere here. What it says of a sign-in in place of a title is a text like
 * the others.
 */
function shownRows({ form, rows, title }: AgentPage): AgentPageRow[] {
	let colors = false;
	const said = saysSignIn(title) ? [title, ''] : [];
	const shown = rows.filter(({ kind, text }) => {
		if (kind === 'text' && text !== '') colors = title === FIRST_RUN && text === COLORS;
		if (colors && kind === 'choice') return false;
		if (form.length > 0 && saysBusy(text)) return false;
		return (
			kind !== 'button' && !LEFT_OUT.test(text) && (title !== FIRST_RUN || text !== BRINGS_OVER)
		);
	});
	const text = { checked: null, kind: 'text', marked: false, nested: false, value: null } as const;
	return [...said.map((line) => ({ ...text, text: line })), ...shown];
}

function partsOf(rows: readonly AgentPageRow[], title: string): PagePart[] {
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
				if (last?.kind === 'choice') addDetail(last.details, row.text);
				break;
			case 'heading':
				heading = row.text;
				parts.push({ kind: 'heading', text: row.text });
				break;
			case 'choice': {
				const at = { above: above.get(row.text) ?? 0, text: row.text };
				above.set(row.text, at.above + 1);
				const choice = choiceOf(row, at, heading, title);
				if (row.nested && last?.kind === 'choice') last.options.push(choice);
				else parts.push({ choice, details: [], kind: 'choice', options: [] });
			}
		}
	}
	return parts;
}

/**
 * A page's rows as the card draws them, by how Antigravity CLI writes its pages. `points` are what the
 * choices of the page that lists the person's messages stand for.
 */
export function pageLayout(page: AgentPage, points: readonly (RewindPoint | null)[]): PageLayout {
	if (listsMessages(page)) return { described: true, entries: messageEntries(page, points) };
	const { title } = page;
	const rows = shownRows(page);
	const texts = rows.flatMap(({ kind, text }) => (kind === 'text' ? [text] : []));
	const width = Math.max(NARROWEST, ...texts.map(({ length }) => length));
	if (texts.length === rows.length) {
		return { described: false, entries: writtenEntries(page, texts, width) };
	}
	const parts = partsOf(rows, title);
	// A setting says what it does once it is open; before that the person has not asked.
	const end = parts.at(-1);
	const about = ABOUT_CHOICE.test(title) && end?.kind === 'text' ? end : null;
	const asked = (part: Extract<PagePart, { readonly kind: 'choice' }>): boolean =>
		title === 'Settings' ? part.options.length > 0 : part.choice.marked;
	let described = rows.some(
		({ nested, value }) => !nested && value !== null && value.length >= DESCRIPTION,
	);
	// As the page of agents opens, its mark stands on the Agent in use, below every subagent.
	const lists = parts.some(
		(part) => title === AGENTS && part.kind === 'choice' && part.choice.heading === null,
	);
	const listed: PageEntry[] = [];
	const aside: PageEntry[] = [];
	const [heading, other] = parts.filter(({ kind }) => kind === 'heading');
	const first = parts.find(({ kind }) => kind === 'heading' || kind === 'choice');
	const untold =
		heading?.kind === 'heading' &&
		heading === first &&
		other === undefined &&
		TITLE_OF_ALL.test(heading.text);
	parts.forEach((part, index) => {
		if (part === about || (untold && part === heading)) return;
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
				let value: string | null = null;
				if (part.details.length === 1 && choice.value === null) {
					value = ASIDE.exec(detail)?.[1] ?? null;
				} else if (part.details.length > 0 && AGREES.test(choice.at.text)) {
					value = [choice.at.text, ...part.details].join(' ');
					described = true;
				}
				// What a plugin does stands beside its name already.
				const said = (line: string): boolean =>
					choice.value !== null && FACT.exec(line)?.[2] === choice.value;
				const details = value === null ? part.details.filter((line) => !said(line)) : [];
				const more = about !== null && asked(part) ? about.lines : [];
				listed.push({
					choice: {
						...choice,
						details: textEntries([...details, ...more], key, width, details.length > 0),
						marked:
							(choice.marked && !(lists && choice.heading !== null)) ||
							options.some(({ marked }) => marked),
						options,
						value: value ?? choice.value,
					},
					key: choice.key,
					kind: 'choice',
				});
			}
		}
	});
	// What the page of agents is called says what the paths on it are for.
	if (title === AGENTS && aside.length > 0) {
		aside.unshift({ key: 'about', kind: 'text', lines: [title] });
	}
	return { described, entries: [...listed, ...aside] };
}
