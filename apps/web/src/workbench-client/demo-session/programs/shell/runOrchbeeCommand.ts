import { websiteDemoMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import { demoTextWidth, span, type DemoLine } from '../../screen';
import { DEMO_AGENT_PROVIDERS, type DemoAgentLabel } from '../../terminal';
import {
	continuesDemoAgentList,
	demoAgentListCursor,
	readDemoAgentListCursor,
} from './agent-list-cursor';
import { orchbeeTableCell, orchbeeTableLabel, orchbeeTableRow } from './orchbee-table';
import type { DemoAgentListing, DemoAgentRead, DemoShellOutput } from './shell-environment';
import type { DemoShellIo } from './shell-io';

/** How many rows a read shows when `--lines` names none, and the most it shows. */
const DEFAULT_READ_LINES = 80;
const MAXIMUM_READ_LINES = 1_000;
/** The page `agent list` prints when `--limit` names none, and the largest it takes. */
const DEFAULT_LIST_LIMIT = 50;
const MAXIMUM_LIST_LIMIT = 100;
/**
 * The list's fixed columns, `#`, AGENT and STATE, and the widest its NAME column grows. HANDLE and
 * NAME take what they need, and CWD what an 80-cell row leaves of the 45 cells they share.
 */
const ORDINAL_WIDTH = 4;
const AGENT_WIDTH = 12;
const STATE_WIDTH = 9;
const NAME_WIDTH = 12;
const SHARED_WIDTH = 45;
/** How many candidates an ambiguous target lists. */
const CANDIDATES = 16;
/** How wide a value a failure quotes back may be, its quotes included. */
const TOKEN_WIDTH = 80;
/** What `agent read` requires, as its usage error names it in either language. */
const READ_REQUIREMENT = '<target> or --panel <id|selector> or --terminal <id|selector>';
/** The options of `agent read` that take a value, which is then no target. */
const READ_VALUE_OPTIONS = new Set(['--format', '--lines', '--panel', '--source', '--terminal']);
/** The names a target may give each Agent's kind by, as the Server's table of providers spells them. */
const KIND_NAMES: Readonly<Record<DemoAgentLabel, readonly string[]>> = {
	agy: ['agy', 'antigravity', 'antigravity-cli'],
	claude: ['claude', 'claude-code'],
	codex: ['codex'],
	opencode: ['opencode', 'opencode2', 'open-code'],
};
/** The highest row number an `agent:` target takes. */
const MAXIMUM_ORDINAL = 4_096;
/** The exit statuses of a usage error, and of a target the Session refused. */
const USAGE = 2;
const REFUSED = 3;

const STATE_MESSAGES = {
	blocked: websiteDemoMessages.cliStateBlocked,
	done: websiteDemoMessages.cliStateDone,
	idle: websiteDemoMessages.cliStateIdle,
	working: websiteDemoMessages.cliStateWorking,
} as const;

/**
 * The `orchbee` command of the demo shell: the parts of the real command line that the tour runs on
 * the simulated Session, with the real command's grammar, output and words, in plain text as the
 * real command prints it. Bare, it opens the terminal interface where the shell stands outside the
 * Session's Panels.
 */
export function runOrchbeeCommand(io: DemoShellIo): number {
	const [first, second, ...rest] = io.args;
	if (first === undefined) {
		const program = io.environment.terminalInterface();
		if (program === null) return 1;
		io.launch(program);
		return 0;
	}
	if (first === 'terminal' && second === 'read') {
		const panel = optionValue(rest, '--panel');
		if (panel !== undefined) {
			const lines = io.environment.readPanel(panel, readLineCount(rest));
			return printRead(
				io,
				lines === null ? { kind: 'no-target' } : { kind: 'read', lines },
				'panel',
				panel,
			);
		}
	}
	if (first === 'agent') {
		switch (second) {
			case 'list':
				return listAgents(io, rest);
			case 'read':
				return readAgent(io, rest);
			default:
				break;
		}
	}
	return fail(
		io,
		websiteDemoMessages.cliUnknownCommand,
		{ command: [first, second].filter((word) => word !== undefined).join(' ') },
		USAGE,
	);
}

/** The value after option `name`, which may also be written `name=value`; undefined when absent. */
function optionValue(words: readonly string[], name: string): string | undefined {
	for (const [index, word] of words.entries()) {
		if (word === name) return words[index + 1] ?? '';
		if (word.startsWith(`${name}=`)) return word.slice(name.length + 1);
	}
	return undefined;
}

/** The first word that is neither an option nor the value of one before it. */
function positionalWord(words: readonly string[]): string | undefined {
	let skip = false;
	for (const word of words) {
		if (skip) {
			skip = false;
		} else if (READ_VALUE_OPTIONS.has(word)) {
			skip = true;
		} else if (!word.startsWith('-')) {
			return word;
		}
	}
	return undefined;
}

/** Prints the failure `message` says, and gives the command's exit status. */
function fail(
	io: DemoShellIo,
	message: MessageDescriptor,
	values: Readonly<Record<string, string>>,
	status: number,
): number {
	io.print((intl) => [span(intl.formatMessage(message, values))]);
	return status;
}

/** A value a failure quotes back: quoted, and cut short inside its quotes where it is long. */
function token(value: string): string {
	return orchbeeTableLabel(value, TOKEN_WIDTH);
}

function listAgents(io: DemoShellIo, words: readonly string[]): number {
	const limitValue = optionValue(words, '--limit');
	const limit = limitValue === undefined ? DEFAULT_LIST_LIMIT : Number(limitValue);
	if (!/^\+?\d+$/u.test(limitValue ?? '1') || limit < 1 || limit > MAXIMUM_LIST_LIMIT) {
		return fail(io, websiteDemoMessages.cliInvalidLimit, { value: token(limitValue ?? '') }, USAGE);
	}
	const cursorValue = optionValue(words, '--cursor');
	const position = cursorValue === undefined ? null : readDemoAgentListCursor(cursorValue);
	if (cursorValue !== undefined && position === null) {
		return fail(io, websiteDemoMessages.cliInvalidCursor, { value: token(cursorValue) }, USAGE);
	}
	const list = io.environment.listAgents();
	if (position !== null && !continuesDemoAgentList(position, list)) {
		return fail(io, websiteDemoMessages.cliCursorRestart, {}, REFUSED);
	}
	const start = position?.offset ?? 0;
	const end = Math.min(start + limit, list.agents.length);
	const agents = list.agents.slice(start, end);
	let laidOut: { readonly locale: string; readonly rows: readonly string[] } | null = null;
	const rowsIn = (intl: IntlShape): readonly string[] => {
		if (laidOut?.locale !== intl.locale) {
			laidOut = { locale: intl.locale, rows: agentTable(agents, start, intl) };
		}
		return laidOut.rows;
	};
	io.print(
		...Array.from(
			{ length: agents.length + 1 },
			(_, index): DemoShellOutput =>
				(intl): DemoLine => [span(rowsIn(intl)[index] ?? '')],
		),
	);
	if (end < list.agents.length) {
		const cursor = demoAgentListCursor(list, end);
		io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliMoreAgents, { cursor }))]);
	}
	return 0;
}

/**
 * The real list's text: fixed columns, the long ones cut with an ellipsis, and NAME `-` for every
 * Agent no `orchbee agent name` named.
 */
function agentTable(agents: readonly DemoAgentListing[], first: number, intl: IntlShape): string[] {
	const headers = [
		'#',
		intl.formatMessage(websiteDemoMessages.cliHeaderHandle),
		intl.formatMessage(websiteDemoMessages.cliHeaderAgent),
		intl.formatMessage(websiteDemoMessages.cliHeaderName),
		intl.formatMessage(websiteDemoMessages.cliHeaderState),
		intl.formatMessage(websiteDemoMessages.cliHeaderDirectory),
	];
	const handleWidth = Math.max(
		demoTextWidth(headers[1] ?? ''),
		...agents.map((agent) => demoTextWidth(agent.handle)),
	);
	const nameWidth = Math.min(NAME_WIDTH, demoTextWidth(headers[3] ?? ''));
	const directoryWidth = Math.max(0, SHARED_WIDTH - handleWidth - nameWidth);
	const widths = [ORDINAL_WIDTH, handleWidth, AGENT_WIDTH, nameWidth, STATE_WIDTH, directoryWidth];
	const rows = agents.map((agent, index) => [
		String(first + index + 1),
		agent.handle,
		orchbeeTableCell(DEMO_AGENT_PROVIDERS[agent.agent], AGENT_WIDTH),
		'-',
		intl.formatMessage(STATE_MESSAGES[agent.state]),
		orchbeeTableCell(agent.directory, directoryWidth),
	]);
	return [headers, ...rows].map((row) => orchbeeTableRow(row, widths));
}

function readLineCount(words: readonly string[]): number {
	const requested = optionValue(words, '--lines');
	return requested !== undefined && /^\d+$/u.test(requested)
		? Math.min(MAXIMUM_READ_LINES, Number(requested))
		: DEFAULT_READ_LINES;
}

function readAgent(io: DemoShellIo, words: readonly string[]): number {
	const lines = readLineCount(words);
	const panel = optionValue(words, '--panel');
	const terminal = optionValue(words, '--terminal');
	const word = positionalWord(words)?.replace(/^@(?=[a-z]+:)/u, '');
	if (panel !== undefined || terminal !== undefined) {
		const handle = panel ?? terminal ?? '';
		const resource = panel === undefined ? 'terminal' : 'panel';
		return printRead(io, io.environment.readAgent(handle, lines), resource, handle);
	}
	if (word === undefined) {
		return fail(io, websiteDemoMessages.cliReadNoTarget, { requirement: READ_REQUIREMENT }, USAGE);
	}
	if (word.startsWith('panel:') || word.startsWith('terminal:')) {
		const resource = word.startsWith('panel:') ? 'panel' : 'terminal';
		return printRead(io, io.environment.readAgent(word, lines), resource, word);
	}
	// What the list names: `agent:` and a row's number or an Agent kind, or a bare word, which the
	// Session takes for a kind once no session or name matches it.
	const selector = word.startsWith('agent:') ? word.slice('agent:'.length) : word;
	const ordinal =
		word.startsWith('agent:') && /^[1-9]\d*$/u.test(selector) ? Number(selector) : null;
	const kind = selector.trim().toLowerCase();
	const { agents } = io.environment.listAgents();
	const matches = agents.flatMap((agent, index) =>
		(
			ordinal === null
				? KIND_NAMES[agent.agent].includes(kind)
				: ordinal <= MAXIMUM_ORDINAL && index + 1 === ordinal
		)
			? [{ agent, index }]
			: [],
	);
	const [match, ...others] = matches;
	if (match === undefined) return fail(io, websiteDemoMessages.cliNoAgentThere, {}, REFUSED);
	if (others.length === 0) {
		return printRead(io, io.environment.readAgent(match.agent.target, lines), 'panel', word);
	}
	io.print(
		(intl) => [span(intl.formatMessage(websiteDemoMessages.cliAgentsAmbiguous))],
		...matches
			.slice(0, CANDIDATES)
			.map(({ agent, index }): DemoLine => [span(`  agent:${index + 1}  panel=${agent.handle}`)]),
	);
	return REFUSED;
}

function printRead(
	io: DemoShellIo,
	read: DemoAgentRead,
	resource: 'panel' | 'terminal',
	target: string,
): number {
	switch (read.kind) {
		case 'no-target':
			return fail(
				io,
				websiteDemoMessages.cliNoTarget,
				{ resource, target: `"${target}"` },
				REFUSED,
			);
		case 'no-agent':
			return fail(io, websiteDemoMessages.cliNoAgentThere, {}, REFUSED);
		case 'read':
			io.print(...read.lines.map((line): DemoLine => [span(line)]));
			return 0;
	}
}
