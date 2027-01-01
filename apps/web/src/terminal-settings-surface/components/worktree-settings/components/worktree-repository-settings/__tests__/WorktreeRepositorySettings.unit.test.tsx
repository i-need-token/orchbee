// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import {
	memoryUserSettings,
	type MemoryUserSettings,
} from '../../../../../../__tests__/memoryUserSettings';
import { WORKTREE_REPOSITORIES_KEY } from '../../../../../../user-settings';
import { WorktreeRepositorySettings } from '../WorktreeRepositorySettings';

afterEach(cleanup);

function show(userSettings: MemoryUserSettings): void {
	render(
		<OrchbeeI18nProvider locale='en-US'>
			<WorktreeRepositorySettings query='' selectFolder={undefined} userSettings={userSettings} />
		</OrchbeeI18nProvider>,
	);
}

// The file takes the list whole, so an edit that forgot anything would delete it there.
it('keeps the other repositories and the last change, answered or not', async () => {
	const other = {
		afterCreate: ['pnpm install', 'pnpm build'],
		base: 'develop',
		directory: '/srv/other',
		path: '/trees/{branch}',
		root: '/srv/other',
	};
	const settings = memoryUserSettings({
		platform: 'linux',
		setKeys: [WORKTREE_REPOSITORIES_KEY],
		worktreeRepositories: [{ afterCreate: [], directory: '/home/me/app', root: '~/app' }, other],
	});
	show(settings);
	fireEvent.click(screen.getByRole('button', { name: 'Edit: ~/app' }));
	const base = screen.getByRole('textbox', { name: 'Default base' });
	const commands = screen.getByRole('textbox', { name: 'Setup commands' });
	fireEvent.change(base, { target: { value: 'main' } });
	fireEvent.blur(base);
	fireEvent.change(commands, { target: { value: 'pnpm install\n\npnpm test' } });
	fireEvent.blur(commands);
	await waitFor(() =>
		expect(settings.getSnapshot().snapshot?.worktreeRepositories).toEqual([
			{
				afterCreate: ['pnpm install', 'pnpm test'],
				base: 'main',
				directory: '/home/me/app',
				root: '~/app',
			},
			other,
		]),
	);
});

// The Server sends no repository for a list it refuses, as for one the file leaves empty.
it.each([
	{ disabled: true, mistakes: [WORKTREE_REPOSITORIES_KEY] },
	{ disabled: false, mistakes: [] },
])('edits a list without repositories only where it has no mistake', ({ disabled, mistakes }) => {
	show(
		memoryUserSettings({
			mistakes,
			setKeys: [WORKTREE_REPOSITORIES_KEY],
			worktreeRepositories: [],
		}),
	);
	expect(screen.getByRole('button', { name: 'Add repository' })).toHaveProperty(
		'disabled',
		disabled,
	);
});
