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

function sections(
	agents: readonly string[],
	submenuIcon: TabStripNewTabSection['submenuIcon'],
): readonly TabStripNewTabSection[] {
	const choices = (labels: readonly string[]) =>
		labels.map((label) => ({
			icon: 'terminal' as const,
			id: label,
			label,
			select: () => undefined,
		}));
	return [
		{ choices: choices(['Zsh']), id: 'profiles' },
		{ choices: choices(agents), id: 'agents', label: 'Agents', submenuIcon },
		{ choices: choices(['New Web Page']), id: 'pages' },
	];
}

it.each([
	{ listed: 'in a submenu', submenuIcon: 'agent' as const },
	{ listed: 'among the rows', submenuIcon: undefined },
])('moves no row as an Agent is found while the Agents stand $listed', async ({ submenuIcon }) => {
	const menu = (agents: readonly string[]) => (
		<OrchbeeI18nProvider locale='en-US'>
			<TabRowAreaMenu
				entries={undefined}
				newTabSections={sections(agents, submenuIcon)}
				onRestore={undefined}
			/>
		</OrchbeeI18nProvider>
	);
	const rendered = render(menu(['Amp', 'Pi']));
	fireEvent.click(screen.getByRole('button'));
	fireEvent.click(await screen.findByRole('menuitem', { name: 'New Tab' }));
	await screen.findByRole('menuitem', { name: 'Zsh' });
	if (submenuIcon !== undefined) {
		fireEvent.click(screen.getByRole('menuitem', { name: 'Agents' }));
	}
	await screen.findByRole('menuitem', { name: 'Pi' });
	const rows = () => screen.getAllByRole('menuitem').map((row) => row.textContent);
	const before = rows();
	rendered.rerender(menu(['Amp', 'Codex', 'Pi']));
	expect(rows()).toEqual(before);
});
