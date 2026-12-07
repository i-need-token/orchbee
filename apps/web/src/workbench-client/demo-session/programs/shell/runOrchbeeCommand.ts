import { websiteDemoMessages, type IntlShape } from '@orchbee/i18n';

import { demoTextWidth, span, truncateDemoLine, type DemoLine, type DemoStyle } from '../../screen';
import { DEMO_AGENT_PROVIDERS } from '../../terminal';
import type { DemoAgentListing, DemoAgentListingState, DemoShellOutput } from './shell-environment';
import type { DemoShellIo } from './shell-io';

/** How many rows `agent read` shows when `--lines` names none: the real command reads 80. */
const DEFAULT_READ_LINES = 80;
const ERROR: DemoStyle = { foreground: 'red' };
const DIM: DemoStyle = { dim: true };
const BOLD: DemoStyle = { bold: true };

const STATE_MESSAGES = {
	blocked: websiteDemoMessages.cliStateBlocked,
	done: websiteDemoMessages.cliStateDone,
	idle: websiteDemoMessages.cliStateIdle,
	working: websiteDemoMessages.cliStateWorking,
} as const;

const STATE_STYLES: Readonly<Record<DemoAgentListingState, DemoStyle>> = {
	blocked: { foreground: 'yellow' },
	done: { foreground: 'green' },
	idle: DIM,
	working: { foreground: 'cyan' },
};

/**
 * The `orchbee` command of the demo shell: the parts of the real command line that the tour runs on
 * the simulated Session, with the real command's grammar, output shape and words. Bare, it opens the
 * terminal interface where the shell stands outside the Session's Panels.
 */
export function runOrchbeeCommand(io: DemoShellIo): number {
	const [first, second, ...rest] = io.args;
	if (first === undefined) {
		const program = io.environment.terminalInterface();
		if (program === null) return 1;
		io.launch(program);
		return 0;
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
	return refuse(io, [first, second].filter((word) => word !== undefined).join(' '));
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
		DEMO_AGENT_PROVIDERS[agent.agent],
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
