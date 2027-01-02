// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import type { TabStripNewTabSection } from '@orchbee/tab-strip';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { TabRowAreaMenu } from '../TabRowAreaMenu';

beforeEach(() => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			disconnect() {}
			observe() {}
		},
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function sections(more: readonly string[]): readonly TabStripNewTabSection[] {
	const choices = (labels: readonly string[]) =>
		labels.map((label) => ({
			icon: 'terminal' as const,
			id: label,
			label,
			select: () => undefined,
		}));
	return [
		{ choices: choices(['Zsh']), id: 'profiles' },
		{
			choices: choices(['Claude Code']),
			id: 'agents',
			more: { choices: choices(more), icon: 'agent', label: 'More Agents' },
		},
		{ choices: choices(['New Web Page']), id: 'pages' },
	];
}

it('moves no row of the open New Tab menu as an Agent is found', async () => {
	const menu = (more: readonly string[]) => (
		<OrchbeeI18nProvider locale='en-US'>
			<TabRowAreaMenu entries={undefined} newTabSections={sections(more)} onRestore={undefined} />
		</OrchbeeI18nProvider>
	);
	const rendered = render(menu(['Amp', 'Pi']));
	fireEvent.click(screen.getByRole('button'));
	fireEvent.click(await screen.findByRole('menuitem', { name: 'New Tab' }));
	fireEvent.click(await screen.findByRole('menuitem', { name: 'More Agents' }));
	await screen.findByRole('menuitem', { name: 'Pi' });
	const rows = () => screen.getAllByRole('menuitem').map((row) => row.textContent);
	const before = rows();
	rendered.rerender(menu(['Amp', 'Codex', 'Pi']));
	expect(rows()).toEqual(before);
});
