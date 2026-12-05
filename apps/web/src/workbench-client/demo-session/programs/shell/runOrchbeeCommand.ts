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
const DEMO_SESSION_NAME = 'default';
const AGENT_LABELS: readonly DemoAgentLabel[] = ['claude', 'codex', 'gemini', 'opencode'];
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
 * simulated Session, with the real command's output shape and words.
 */
export function runOrchbeeCommand(io: DemoShellIo): number {
	const [first, second, ...rest] = io.args;
	if (first === undefined) {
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
	if (first === 'agent' && second === 'list') return listAgents(io);
	if (first === 'agent' && second === 'start') return startAgent(io, rest);
	if (first === 'agent' && second === 'prompt') return promptAgent(io, rest);
	const command = [first, second].filter((word) => word !== undefined).join(' ');
	io.print((intl) => [
		span(intl.formatMessage(websiteDemoMessages.cliUnknownCommand, { command }), ERROR),
	]);
	return 2;
}

function printHelp(io: DemoShellIo): void {
	const rows = [
		['agent list', websiteDemoMessages.cliCommandAgentList],
		['agent start <agent>', websiteDemoMessages.cliCommandAgentStart],
		['agent prompt --panel <handle> <text>', websiteDemoMessages.cliCommandAgentPrompt],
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

function listAgents(io: DemoShellIo): number {
	const agents = io.environment.listAgents();
	if (agents.length === 0) {
		io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliNoAgents), DIM)]);
		return 0;
	}
	const columns = io.columns;
	let laidOut: { readonly locale: string; readonly rows: readonly DemoLine[] } | null = null;
	const rowsIn = (intl: IntlShape): readonly DemoLine[] => {
		if (laidOut?.locale !== intl.locale) {
			laidOut = { locale: intl.locale, rows: layOutAgentTable(agents, intl, columns) };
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
	return 0;
}

function layOutAgentTable(
	agents: readonly DemoAgentListing[],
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
		String(index + 1),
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

function startAgent(io: DemoShellIo, words: readonly string[]): number {
	let label: string | null = null;
	let place: DemoAgentStartPlace = 'new-tab';
	let prompt: string | null = null;
	for (let index = 0; index < words.length; index += 1) {
		const word = words[index];
		if (word === '--split') {
			const direction = words[index + 1];
			index += 1;
			if (direction === 'right') place = 'split-right';
			else if (direction === 'down') place = 'split-down';
			else return refuse(io, `--split ${direction ?? ''}`.trim());
		} else if (word === '--child') {
			place = 'child';
		} else if (word === '--new-tab') {
			place = 'new-tab';
		} else if (word === '--prompt') {
			prompt = words[index + 1] ?? null;
			index += 1;
		} else if (word !== undefined && label === null && !word.startsWith('-')) {
			label = word;
		} else if (word !== undefined) {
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
	const outcome = io.environment.startAgent({ label: agent, place, prompt });
	if (outcome.kind === 'no-room') {
		io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliNoRoom), ERROR)]);
		return 1;
	}
	const { panel, terminal } = outcome;
	const values = { panel, session: DEMO_SESSION_NAME, terminal: terminal ?? '' };
	const started = STARTED_MESSAGES[place];
	const target = terminal === null ? `--panel ${panel}` : `--terminal ${terminal}`;
	io.print(
		(intl) => [span(intl.formatMessage(started, values))],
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
	if (outcome.kind === 'missing') {
		io.print((intl) => [
			span(intl.formatMessage(websiteDemoMessages.cliNoAgentThere, { target }), ERROR),
		]);
		return 1;
	}
	const { panel } = outcome;
	io.print((intl) => [span(intl.formatMessage(websiteDemoMessages.cliSent, { panel }))]);
	return 0;
}

function refuse(io: DemoShellIo, command: string): number {
	io.print((intl) => [
		span(intl.formatMessage(websiteDemoMessages.cliUnknownCommand, { command }), ERROR),
	]);
	return 2;
}
