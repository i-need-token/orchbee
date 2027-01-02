// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { memoryUserSettings } from '../../../../__tests__/memoryUserSettings';
import { WORKTREE_REPOSITORIES_KEY, type UserSettingsControl } from '../../../../user-settings';
import type { WorkbenchRepository } from '../../../types/workbench-repositories';
import type { WorkbenchWorktreeFormAnswer } from '../../../types/workbench-worktree-form';
import { WorkbenchWorktreeFormDialog } from '../WorkbenchWorktreeFormDialog';

afterEach(cleanup);

function repository(root: string): WorkbenchRepository {
	return {
		base: null,
		branches: [],
		checkouts: [{ branch: 'main', linked: false, missing: false, path: root, workspaces: [] }],
		commonDirectory: `${root}/.git`,
		directory: root,
		moreBranches: false,
		name: root.split('/').at(-1) ?? root,
		root,
		stoodIn: true,
	};
}

/** Opens the form for a branch `x` of the repository at `root`, or of one that Git still looks for. */
function renderForm(root: string | null, settings: UserSettingsControl) {
	const answers: WorkbenchWorktreeFormAnswer[] = [];
	render(
		<OrchbeeI18nProvider locale='en-US'>
			<WorkbenchWorktreeFormDialog
				form={{
					draft: {
						added: [],
						bases: new Map(),
						keepsDefaults: false,
						name: 'x',
						path: '',
						ticks: new Map(),
					},
					finalFocus: () => null,
					key: 1,
					onCancel: () => undefined,
					onSubmit: (answer) => answers.push(answer),
					project: null,
					recalled: [],
					remembered: [],
					repositories:
						root === null
							? { kind: 'reading' }
							: {
									kind: 'found',
									survey: {
										groupName: null,
										repositories: [repository(root)],
										source: root,
										together: true,
									},
								},
					repositoriesIn: () => Promise.resolve(null),
				}}
				settings={settings}
			/>
		</OrchbeeI18nProvider>,
	);
	return answers;
}

// The form's summary is the person's only word on where a create starts and goes before it runs,
// so it follows the Server's own order: the repository's settings, then those for every one.
it.each([
	['/srv/app', 'develop · /trees/app-x'],
	['/srv/other', 'main or HEAD · /srv/other-worktrees/x'],
	// Until Git names the repository, its base is not promised.
	[null, 'Default base or HEAD'],
])('sums up what a create in %s takes', (root, summary) => {
	renderForm(
		root,
		memoryUserSettings({
			platform: 'linux',
			setKeys: [WORKTREE_REPOSITORIES_KEY],
			values: { 'worktrees.base': 'main' },
			worktreeRepositories: [
				{
					afterCreate: [],
					base: 'develop',
					directory: '/srv/app',
					path: '/trees/app-{branch}',
					root: '/srv/app',
				},
			],
		}),
	);
	expect(screen.getByText(summary)).toBeDefined();
});

// What the box keeps applies to every later worktree, so it holds only what the person ticked it
// for: never a value the repository takes anyway, nor one typed after the box was ticked and wrong.
it.each([
	{ base: 'release', kept: { base: 'release' }, path: '', ticked: true },
	{ base: 'release', kept: undefined, path: '', ticked: false },
	{ base: 'main', kept: { path: '/trees/{branch}' }, path: '/trees/x', ticked: true },
	{ base: 'main', kept: undefined, path: '/srv/app-worktrees/x', ticked: true },
])('keeps $kept of base $base and location $path', ({ base, kept, path, ticked }) => {
	const answers = renderForm(
		'/srv/app',
		memoryUserSettings({
			platform: 'linux',
			values: { 'worktrees.base': 'main' },
			worktreeRepositories: [],
		}),
	);
	fireEvent.click(screen.getByText('Base and location'));
	const type = (name: string, value: string) =>
		fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
	const box = () => screen.getByRole('checkbox', { name: 'Set as default for this repository' });
	type('Base', 'another');
	if (ticked) fireEvent.click(box());
	type('Base', base);
	type('Location', path);
	fireEvent.click(screen.getByRole('button', { name: 'Create' }));
	expect(answers.map(({ defaults }) => defaults)).toEqual([
		kept === undefined ? [] : [{ ...kept, repository: '/srv/app' }],
	]);
});
