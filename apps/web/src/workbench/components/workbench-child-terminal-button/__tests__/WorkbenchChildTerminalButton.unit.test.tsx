// @vitest-environment jsdom

import { OrchbeeI18nProvider, useOrchbeeIntl } from '@orchbee/i18n';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { newTabCatalog } from '../../../utils/new-tab-menu';
import { WorkbenchChildTerminalButton } from '../WorkbenchChildTerminalButton';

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

const lookForAgents = vi.fn<() => void>();
const start = vi.fn<(label: string) => void>();

/** The button of a Panel that can start Zsh and `agents`, as the Workbench offers them. */
function ButtonWithAgents({ agents }: { readonly agents: readonly string[] }): ReactNode {
	const intl = useOrchbeeIntl();
	const choices = (labels: readonly string[]) =>
		labels.map((label) => ({
			icon: 'terminal' as const,
			id: label,
			label,
			select: () => start(label),
		}));
	const sections = [
		{ choices: choices(['Zsh']), id: 'profiles' },
		{ choices: choices(agents), id: 'agents', label: 'Agents' },
	];
	const catalog = agents.length === 0 ? undefined : newTabCatalog(sections, intl);
	return (
		<WorkbenchChildTerminalButton creation={{ catalog, create: () => undefined, lookForAgents }} />
	);
}

const button = (agents: readonly string[]) => (
	<OrchbeeI18nProvider locale='en-US'>
		<ButtonWithAgents agents={agents} />
	</OrchbeeI18nProvider>
);

it('keeps the highlighted row while a lookup it asked for finds an Agent', async () => {
	const rendered = render(button([]));
	// No menu opens for the default profile alone, yet the lookup may find what makes it one.
	fireEvent.contextMenu(screen.getByRole('button'));
	expect(screen.queryByRole('menu')).toBeNull();
	expect(lookForAgents).toHaveBeenCalledOnce();

	rendered.rerender(button(['Amp', 'Pi']));
	fireEvent.click(screen.getByRole('button', { expanded: false }));
	const third = (await screen.findAllByRole('menuitem'))[2];
	if (third === undefined) throw new Error('The menu has no third row.');
	expect(lookForAgents).toHaveBeenCalledTimes(2);
	const rows = () => screen.getAllByRole('menuitem').map((row) => row.textContent);
	expect(rows()).toEqual(['Zsh', 'Amp', 'Pi']);
	rendered.rerender(button(['Amp', 'Codex', 'Pi']));
	expect(rows()).toEqual(['Zsh', 'Amp', 'Pi', 'Codex']);
	fireEvent.click(third);
	expect(start.mock.calls).toEqual([['Pi']]);
});
