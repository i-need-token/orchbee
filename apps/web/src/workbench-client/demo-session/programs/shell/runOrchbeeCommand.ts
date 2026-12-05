import { websiteDemoMessages, type IntlShape } from '@orchbee/i18n';

import { demoTextWidth, span, truncateDemoLine, type DemoLine, type DemoStyle } from '../../screen';
import type { DemoAgentLabel } from '../../terminal';
import type {
	DemoAgentListing,
	DemoAgentListingState,
	DemoAgentStartPlace,
	DemoShellOutput,
} from './shell-environment';
import type { DemoShellIo } from './shell-io';

/** The version the demo reports, as the release that ships this demo does. */
const DEMO_ORCHBEE_VERSION = '0.1.0-beta.28';
const AGENT_LABELS: readonly DemoAgentLabel[] = ['claude', 'codex', 'gemini', 'opencode'];
const PRODUCT_NAMES: Readonly<Record<DemoAgentLabel, string>> = {
	claude: 'Claude Code',
	codex: 'Codex',
	gemini: 'Gemini CLI',
	opencode: 'opencode',
};
/** How many rows `agent read` shows when `--lines` names none: the real command reads 80. */
const DEFAULT_READ_LINES = 80;
/** How often `agent wait` looks at the Agent again. */
const WAIT_POLL_MILLISECONDS = 200;
const ERROR: DemoStyle = { foreground: 'red' };
const DIM: DemoStyle = { dim: true };
const BOLD: DemoStyle = { bold: true };

const STATE_MESSAGES = {
	blocked: websiteDemoMessages.cliStateBlocked,
	done: websiteDemoMessages.cliStateDone,
	idle: websiteDemoMessages.cliStateIdle,
	working: websiteDemoMessages.cliStateWorking,
} as const;

const STARTED_MESSAGES = {
	child: websiteDemoMessages.cliStartedChild,
	here: websiteDemoMessages.cliStartedHere,
	'new-tab': websiteDemoMessages.cliStartedNewTab,
	'split-down': websiteDemoMessages.cliStartedSplitDown,
	'split-right': websiteDemoMessages.cliStartedSplitRight,
} as const;

const STATE_STYLES: Readonly<Record<DemoAgentListingState, DemoStyle>> = {
	blocked: { foreground: 'yellow' },
	done: { foreground: 'green' },
	idle: DIM,
	working: { foreground: 'cyan' },
};

/**
 * The `orchbee` command of the demo shell: the parts of the real command line that act on the
 * simulated Session, with the real command's grammar, output shape and words.
 */
export function runOrchbeeCommand(io: DemoShellIo): number | Promise<number> {
	const [first, second, ...rest] = io.args;
	if (first === undefined) {
		const program = io.environment.terminalInterface();
		if (program !== null) {
			io.launch(program);
			return 0;
		}
		io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliTui))]);
		return 0;
	}
	if (first === '--version' || first === '-V') {
		io.print([span(`orchbee ${DEMO_ORCHBEE_VERSION}`)]);
		return 0;
	}
	if (first === '--help' || first === '-h' || first === 'help') {
		printHelp(io);
		return 0;
	}
	if (first === 'agent') {
		switch (second) {
			case 'list':
				return listAgents(io, rest);
			case 'start':
				return startAgent(io, rest);
			case 'prompt':
				return promptAgent(io, rest);
			case 'read':
				return readAgent(io, rest);
			case 'wait':
				return waitAgent(io, rest);
			default:
				break;
		}
	}
	return refuse(io, [first, second].filter((word) => word !== undefined).join(' '));
}

function printHelp(io: DemoShellIo): void {
	const rows = [
		['agent list [--limit <n>]', websiteDemoMessages.cliCommandAgentList],
		[
			'agent start <agent> [--split right|down | --child | --here]',
			websiteDemoMessages.cliCommandAgentStart,
		],
		['agent prompt --panel <panel> <text>', websiteDemoMessages.cliCommandAgentPrompt],
		['agent read --panel <panel> [--lines <n>]', websiteDemoMessages.cliCommandAgentRead],
		['agent wait --panel <panel> --until idle', websiteDemoMessages.cliCommandAgentWait],
	] as const;
	const commandWidth = Math.max(...rows.map(([command]) => demoTextWidth(command))) + 3;
	io.print(
		(intl) => [span(intl.formatMessage(websiteDemoMessages.cliUsage))],
		[],
		(intl) => [span(intl.formatMessage(websiteDemoMessages.cliCommands), BOLD)],
		...rows.map(
			([command, description]): DemoShellOutput =>
				(intl) => [
					span(`  ${command.padEnd(commandWidth)}`, { foreground: 'cyan' }),
					span(intl.formatMessage(description)),
				],
		),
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

/** The Agent a command names: by `--panel`, `--terminal`, or a handle given as its first word. */
function targetOf(words: readonly string[]): string | null {
	const named = optionValue(words, '--panel') ?? optionValue(words, '--terminal');
	if (named !== undefined) return named;
	return words.find((word) => word.startsWith('@')) ?? null;
}

function listAgents(io: DemoShellIo, words: readonly string[]): number {
	const all = io.environment.listAgents();
	const limit = Number.parseInt(optionValue(words, '--limit') ?? '', 10);
	const cursor = Number.parseInt(optionValue(words, '--cursor') ?? '', 10);
	const start = Number.isFinite(cursor) ? Math.max(0, cursor) : 0;
	const end = Number.isFinite(limit) ? start + Math.max(1, limit) : all.length;
	const agents = all.slice(start, end);
	if (agents.length === 0) {
		io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliNoAgents), DIM)]);
		return 0;
	}
	const columns = io.columns;
	let laidOut: { readonly locale: string; readonly rows: readonly DemoLine[] } | null = null;
	const rowsIn = (intl: IntlShape): readonly DemoLine[] => {
		if (laidOut?.locale !== intl.locale) {
			laidOut = { locale: intl.locale, rows: layOutAgentTable(agents, start, intl, columns) };
		}
		return laidOut.rows;
	};
	io.print(
		...Array.from(
			{ length: agents.length + 1 },
			(_, index): DemoShellOutput =>
				(intl) =>
					rowsIn(intl)[index] ?? [],
		),
	);
	if (end < all.length) {
		const next = String(end);
		io.print((intl) => [
			span(intl.formatMessage(websiteDemoMessages.cliMoreAgents, { cursor: next }), DIM),
		]);
	}
	return 0;
}

function layOutAgentTable(
	agents: readonly DemoAgentListing[],
	first: number,
	intl: IntlShape,
	columns: number,
): DemoLine[] {
	const header = [
		'#',
		intl.formatMessage(websiteDemoMessages.cliHeaderHandle),
		intl.formatMessage(websiteDemoMessages.cliHeaderAgent),
		intl.formatMessage(websiteDemoMessages.cliHeaderName),
		intl.formatMessage(websiteDemoMessages.cliHeaderState),
		intl.formatMessage(websiteDemoMessages.cliHeaderDirectory),
	];
	const cells = agents.map((agent, index) => [
		String(first + index + 1),
		agent.handle,
		agent.agent,
		agent.name,
		intl.formatMessage(STATE_MESSAGES[agent.state]),
		agent.directory,
	]);
	const widths = header.map((title, column) =>
		Math.max(demoTextWidth(title), ...cells.map((row) => demoTextWidth(row[column] ?? ''))),
	);
	const pad = (text: string, column: number): string =>
		column === widths.length - 1
			? text
			: `${text}${' '.repeat(Math.max(0, (widths[column] ?? 0) - demoTextWidth(text)))}  `;
	const headerLine = truncateDemoLine(
		[span(header.map((title, column) => pad(title, column)).join(''), BOLD)],
		columns,
	);
	const rows = cells.map((row, index) => {
		const styles: readonly (DemoStyle | undefined)[] = [
			DIM,
			{ foreground: 'cyan' },
			undefined,
			undefined,
			STATE_STYLES[agents[index]?.state ?? 'idle'],
			DIM,
		];
		return truncateDemoLine(
			row.map((text, column) => span(pad(text, column), styles[column])),
			columns,
		);
	});
	return [headerLine, ...rows];
}

/** The prompt an Agent's own arguments give it: the last word that is not an option. */
function promptOf(args: readonly string[]): string | null {
	const words = args.filter((word, index) => {
		if (word.startsWith('-')) return false;
		const before = args[index - 1];
		// `gemini -i <prompt>` and `opencode --prompt <prompt>` name the prompt after an option.
		return (
			before === undefined ||
			!before.startsWith('-') ||
			/^(?:-i|--prompt(?:-interactive)?)$/u.test(before)
		);
	});
	const prompt = words.at(-1);
	return prompt === undefined || prompt.length === 0 ? null : prompt;
}

function startAgent(io: DemoShellIo, words: readonly string[]): number {
	const separator = words.indexOf('--');
	const options = separator === -1 ? words : words.slice(0, separator);
	const args = separator === -1 ? [] : words.slice(separator + 1);
	let label: string | null = null;
	let place: DemoAgentStartPlace = 'new-tab';
	let panel: string | null = null;
	let focus = false;
	for (let index = 0; index < options.length; index += 1) {
		const word = options[index];
		if (word === undefined) continue;
		if (word === '--split') {
			const direction = options[index + 1];
			index += 1;
			if (direction === 'right') place = 'split-right';
			else if (direction === 'down') place = 'split-down';
			else return refuse(io, `--split ${direction ?? ''}`.trim());
		} else if (word === '--child') {
			place = 'child';
		} else if (word === '--here') {
			place = 'here';
		} else if (word === '--new-tab') {
			place = 'new-tab';
		} else if (word === '--panel') {
			panel = options[index + 1] ?? null;
			index += 1;
		} else if (word === '--current') {
			panel = null;
		} else if (word === '--cwd' || word === '--timeout') {
			// The demo starts every Agent in its Panel's folder and never waits past its own pace.
			index += 1;
		} else if (word === '--focus') {
			focus = true;
		} else if (word === '--no-focus') {
			focus = false;
		} else if (label === null && !word.startsWith('-')) {
			label = word;
		} else {
			return refuse(io, word);
		}
	}
	const agent = AGENT_LABELS.find((candidate) => candidate === label);
	if (agent === undefined) {
		const typed = label ?? '';
		io.print((intl) => [
			span(intl.formatMessage(websiteDemoMessages.cliUnknownAgent, { agent: typed }), ERROR),
		]);
		return 2;
	}
	const outcome = io.environment.startAgent({
		focus,
		label: agent,
		panel,
		place,
		prompt: promptOf(args),
	});
	switch (outcome.kind) {
		case 'no-room':
			io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliNoRoom), ERROR)]);
			return 1;
		case 'no-panel':
			io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliNoPanel), ERROR)]);
			return 2;
		case 'own-panel':
			io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliOwnPanel), ERROR)]);
			return 2;
		case 'busy': {
			const busy = { panel: outcome.panel };
			io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliBusy, busy), ERROR)]);
			return 1;
		}
		case 'started':
			break;
	}
	const values = {
		panel: outcome.panel,
		product: PRODUCT_NAMES[agent],
		terminal: outcome.terminal ?? '',
	};
	const target =
		outcome.terminal === null ? `--panel ${outcome.panel}` : `--terminal ${outcome.terminal}`;
	io.print(
		(intl) => [span(intl.formatMessage(STARTED_MESSAGES[place], values))],
		(intl) => [span(intl.formatMessage(websiteDemoMessages.cliNext, { target }), DIM)],
	);
	return 0;
}

function promptAgent(io: DemoShellIo, words: readonly string[]): number {
	let handle: string | null = null;
	const text: string[] = [];
	for (let index = 0; index < words.length; index += 1) {
		const word = words[index];
		if (word === undefined) continue;
		if ((word === '--panel' || word === '--terminal') && handle === null) {
			handle = words[index + 1] ?? null;
			index += 1;
		} else if (handle === null && word.startsWith('@')) {
			handle = word;
		} else {
			text.push(word);
		}
	}
	const target = handle ?? '';
	const outcome =
		handle === null || text.length === 0
			? ({ kind: 'missing' } as const)
			: io.environment.promptAgent(handle, text.join(' '));
	if (outcome.kind === 'missing') return noAgentThere(io, target);
	const { panel } = outcome;
	io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliSent, { panel }))]);
	return 0;
}

function readAgent(io: DemoShellIo, words: readonly string[]): number {
	const target = targetOf(words);
	const count = Number.parseInt(optionValue(words, '--lines') ?? '', 10);
	const lines =
		target === null
			? null
			: io.environment.readAgent(
					target,
					Number.isFinite(count) ? Math.max(1, Math.min(1_000, count)) : DEFAULT_READ_LINES,
				);
	if (lines === null) return noAgentThere(io, target ?? '');
	io.print(...lines.map((line): DemoLine => [span(line)]));
	return 0;
}

async function waitAgent(io: DemoShellIo, words: readonly string[]): Promise<number> {
	const target = targetOf(words);
	if (target === null || io.environment.agentState(target) === null) {
		return noAgentThere(io, target ?? '');
	}
	// With no condition named, a wait ends on any state that asks something of the person.
	const conditions = (optionValue(words, '--until') ?? 'idle,done,blocked')
		.split(',')
		.filter((condition) => condition.length > 0);
	const started = io.now();
	for (;;) {
		const current = io.environment.agentState(target);
		if (current === null) return noAgentThere(io, target);
		// A finished turn leaves its Agent waiting for the next prompt, which `idle` names too.
		const matched = conditions.filter(
			(condition) =>
				condition === current.state || (condition === 'idle' && current.state === 'done'),
		);
		if (matched.length > 0) {
			const values = {
				conditions: matched.join(','),
				elapsed: String(Math.round(io.now() - started)),
				handle: target,
				sequence: String(current.sequence),
			};
			io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliWaitMatched, values))]);
			return 0;
		}
		await io.wait(WAIT_POLL_MILLISECONDS);
	}
}

function noAgentThere(io: DemoShellIo, target: string): number {
	io.print((intl) => [
		span(intl.formatMessage(websiteDemoMessages.cliNoAgentThere, { target }), ERROR),
	]);
	return 1;
}

function refuse(io: DemoShellIo, command: string): number {
	io.print((intl) => [
		span(intl.formatMessage(websiteDemoMessages.cliUnknownCommand, { command }), ERROR),
	]);
	return 2;
}
