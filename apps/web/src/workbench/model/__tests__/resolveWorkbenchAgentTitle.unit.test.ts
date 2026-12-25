import { createOrchbeeIntl } from '@orchbee/i18n';
import { describe, expect, it } from 'vitest';

import type { WorkbenchAgentNames } from '../../types/workbench-agent-observation';
import { resolveWorkbenchAgentRowName } from '../../utils/workbench-agent-names';
import type { WorkbenchAgentTitleSource } from '../resolveWorkbenchAgentTitle';

// The TUI Agent row's rule: the name a person gave the Agent, then a person's Panel name or else a
// reported title, then the title of the Agent's conversation, then the terminal's own title, then the
// creation label, skipping blank text, automatic numbers and the provider's own names.
const intl = createOrchbeeIntl('en-US');

type Reported = Pick<WorkbenchAgentNames, 'name' | 'reportedTitle' | 'terminalTitle'>;

const TERMINAL = { creationLabel: 'review', customTitle: 'Login fix', naturalTask: 'Fix tests' };
const UNNAMED: Reported = { name: null, reportedTitle: null, terminalTitle: null };

function title(
	terminal: WorkbenchAgentTitleSource,
	reported?: Reported,
	agent = 'claude',
): string | null {
	const binding = '1:epoch:terminal';
	const { titleLabel } = resolveWorkbenchAgentRowName(
		intl,
		terminal,
		{ agent, binding, sequence: 1n, state: 'idle' },
		reported === undefined ? undefined : { ...reported, binding },
	);
	return titleLabel === '' ? null : titleLabel;
}

describe('resolveWorkbenchAgentTitle', () => {
	it('takes the first source that names the Agent, in the TUI order', () => {
		const reported = { name: 'scout', reportedTitle: 'Ship login', terminalTitle: 'Run tests' };
		const uncustomized = { ...TERMINAL, customTitle: undefined };
		expect(title(TERMINAL, reported)).toBe('scout');
		// A Panel name a person chose fixes the title ahead of a reported one.
		expect(title(TERMINAL, { ...reported, name: null })).toBe('Login fix');
		expect(title(uncustomized, { ...reported, name: null })).toBe('Ship login');
		// The title of the Agent's conversation follows those, ahead of the terminal's own title.
		const conversing = { ...uncustomized, conversationTitle: 'Cart totals' };
		expect(
			title({ ...TERMINAL, conversationTitle: 'Cart totals' }, { ...reported, name: null }),
		).toBe('Login fix');
		expect(title(conversing, { ...reported, name: null })).toBe('Ship login');
		expect(title(conversing, { ...UNNAMED, terminalTitle: 'Run tests' })).toBe('Cart totals');
		// Where the Session sends none, the one this window read stands in, but not a stand-in for one.
		const inFolder = { ...UNNAMED, terminalTitle: 'shop-api' };
		const read = (words: string | null) => ({
			...uncustomized,
			shownConversation: { title: words, untitled: 'New conversation' },
		});
		expect(title(read('Totals'), inFolder)).toBe('Totals');
		expect(title(read(null), inFolder)).toBe('shop-api');
		expect(title(uncustomized, { ...UNNAMED, terminalTitle: 'Run tests' })).toBe('Run tests');
		expect(title(uncustomized, UNNAMED)).toBe('review');
		// Until the Server has read the terminal's title, the one this window saw stands in.
		expect(title(uncustomized, { ...UNNAMED, terminalTitle: undefined })).toBe('Fix tests');
		expect(title(uncustomized)).toBe('Fix tests');
		expect(title({ creationLabel: '  build  ' })).toBe('build');
	});

	it('names nothing with blank text, an automatic number or only the provider', () => {
		expect(title({ creationLabel: '3', naturalTask: 'Claude Code' })).toBeNull();
		expect(
			title({ customTitle: '  ', creationLabel: 'claude-code', naturalTask: 'CLAUDE' }),
		).toBeNull();
		expect(title({ creationLabel: 'agent' }, undefined, 'cursor')).toBeNull();
		// A terminal's own title is never an automatic number, and a custom name hides the creation label.
		expect(title({ naturalTask: '42' })).toBe('42');
		expect(title({ creationLabel: 'review', customTitle: '7' })).toBeNull();
		// A reported title that only names the provider, or an automatic number, names nothing.
		expect(
			title(
				{ creationLabel: 'review' },
				{ ...UNNAMED, reportedTitle: 'Claude Code', terminalTitle: '12' },
			),
		).toBe('12');
		expect(title({}, { ...UNNAMED, reportedTitle: '5' })).toBeNull();
		// Gemini CLI's own title only reports its state and folder, so it names nothing either.
		const ready = { ...UNNAMED, terminalTitle: '◇  Ready (shop-api)' };
		expect(title({ creationLabel: '1' }, ready, 'gemini')).toBeNull();
		expect(
			title({ creationLabel: '1', naturalTask: '✦  Working… (shop-api)' }, undefined, 'gemini'),
		).toBeNull();
	});
});
