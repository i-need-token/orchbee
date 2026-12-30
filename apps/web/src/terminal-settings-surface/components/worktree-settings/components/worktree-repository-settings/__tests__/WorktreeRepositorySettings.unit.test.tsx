// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { SettingsSnapshotSchema } from '@orchbee/workbench-client-protocol';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	memoryUserSettings,
	type MemoryUserSettingsOptions,
	type MemoryWorktreeRepository,
} from '../../../../../../__tests__/memoryUserSettings';
import type { TerminalSettingsFolderPicker } from '../../../../../types/terminal-settings-surface';
import { WorktreeRepositorySettings } from '../WorktreeRepositorySettings';

const REPOSITORIES: readonly MemoryWorktreeRepository[] = [
	{ afterCreate: ['pnpm install'], directory: '/home/me/code/app', root: '~/code/app' },
	{ afterCreate: [], directory: '/srv/api', root: '/srv/api' },
];

function show(options: MemoryUserSettingsOptions, selectFolder?: TerminalSettingsFolderPicker) {
	const settings = memoryUserSettings({ platform: 'linux', ...options });
	const edit = vi.spyOn(settings, 'edit');
	render(
		<OrchbeeI18nProvider locale='en-US'>
			<WorktreeRepositorySettings query='' selectFolder={selectFolder} userSettings={settings} />
		</OrchbeeI18nProvider>,
	);
	return { edit, settings };
}

const type = (label: string, value: string): void => {
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
const press = (name: string): void => {
	fireEvent.click(screen.getByRole('button', { name }));
};

afterEach(cleanup);

// Every edit writes the whole list, so a slip in one repository's page would lose the others'.
describe('WorktreeRepositorySettings', () => {
	it('adds the picked folder after the listed ones and writes only what was set', async () => {
		const { edit } = show({ worktreeRepositories: REPOSITORIES }, () =>
			Promise.resolve({ kind: 'selected', path: '/srv/web' }),
		);
		press('Add repository');
		press('Select Folder…');
		await screen.findByDisplayValue('/srv/web');
		type('Base', ' develop ');
		press('Done');
		await waitFor(() => expect(screen.queryByLabelText('Folder')).toBeNull());
		expect(edit.mock.calls).toEqual([
			[
				[
					{
						key: 'worktrees.repositories',
						value: [
							{ after_create: ['pnpm install'], root: '~/code/app' },
							{ root: '/srv/api' },
							{ base: 'develop', root: '/srv/web' },
						],
					},
				],
			],
		]);
	});

	it('says what stops a draft, keeps it, and drops it when left again', async () => {
		const { edit } = show({ worktreeRepositories: REPOSITORIES });
		press('Edit: /srv/api');
		type('Folder', '/home/me/code/app');
		type('Location', '~/trees/{repo}');
		press('Done');
		expect(screen.getByText('This repository is already in the list.')).toBeDefined();
		expect(
			screen.getByText('Include {branch}, so each worktree gets its own folder.'),
		).toBeDefined();
		press('Back');
		expect(screen.queryByLabelText('Folder')).toBeNull();
		expect(edit).not.toHaveBeenCalled();
	});

	it('takes only a folder that names one place, since a relative one would never be found', async () => {
		const { edit } = show({ worktreeRepositories: [] });
		press('Add repository');
		for (const folder of ['code/app', './app', '~me/app']) {
			type('Folder', folder);
			press('Done');
			expect(screen.getByRole('alert').textContent).toMatch(/full path/u);
		}
		expect(edit).not.toHaveBeenCalled();
		type('Folder', '~/code/app');
		press('Done');
		await waitFor(() => expect(edit).toHaveBeenCalledOnce());
	});

	it('removes one repository after a confirmation and the key with the last one', async () => {
		const { edit, settings } = show({ worktreeRepositories: REPOSITORIES });
		for (const root of ['~/code/app', '/srv/api']) {
			press(`Edit: ${root}`);
			press('Remove');
			expect(screen.getByText(/The repository, its worktrees and their files stay/u)).toBeDefined();
			press('Remove from the list');
			await waitFor(() => expect(screen.queryByText(root)).toBeNull());
		}
		expect(edit.mock.calls.map(([changes]) => changes)).toEqual([
			[{ key: 'worktrees.repositories', value: [{ root: '/srv/api' }] }],
			[{ key: 'worktrees.repositories', restore: true }],
		]);
		expect(settings.getSnapshot().snapshot?.worktreeRepositories).toEqual([]);
	});

	it('asks before it replaces settings that changed elsewhere', async () => {
		const { edit, settings } = show({ worktreeRepositories: REPOSITORIES });
		press('Edit: /srv/api');
		type('Base', 'develop');
		await settings.edit([
			{
				key: 'worktrees.repositories',
				value: [{ after_create: ['make'], root: '/srv/api' }],
			},
		]);
		edit.mockClear();
		press('Done');
		await screen.findByText(/changed elsewhere/u);
		expect(edit).not.toHaveBeenCalled();
		press('Done');
		await waitFor(() => expect(screen.queryByLabelText('Folder')).toBeNull());
		expect(edit.mock.calls).toHaveLength(1);
	});

	const field = 'worktrees.repositories';
	it.each<[string, MemoryUserSettingsOptions]>([
		[
			'says so',
			{
				diagnostics: SettingsSnapshotSchema.unwrap().shape.diagnostics.parse({
					items: [{ disposition: 'defaulted', field, reason: 'invalid-value' }],
					omittedCount: 0,
				}).items,
			},
		],
		['has no room to say so', { omittedDiagnostics: 1, setKeys: [field] }],
	])('edits nothing while the reader refuses the list and %s', (_, options) => {
		show({ ...options, worktreeRepositories: [] });
		expect(screen.getByRole('button', { name: 'Add repository' })).toHaveProperty('disabled', true);
		expect(screen.getByText(/none of it applies/u)).toBeDefined();
	});
});
