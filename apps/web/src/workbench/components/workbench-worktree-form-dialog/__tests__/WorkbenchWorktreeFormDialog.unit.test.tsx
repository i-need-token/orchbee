// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { memoryUserSettings } from '../../../../__tests__/memoryUserSettings';
import { WORKTREE_REPOSITORIES_KEY } from '../../../../user-settings';
import type { WorkbenchWorktreeFormAnswer } from '../../../types/workbench-worktree-form';
import { WorkbenchWorktreeFormDialog } from '../WorkbenchWorktreeFormDialog';

afterEach(cleanup);

// The form's summary is the person's only word on where a create starts and goes before it runs,
// so it follows the Server's own order: the repository's settings, then those for every one.
it.each([
	['/srv/app', 'develop · /trees/app-x'],
	['/srv/other', 'main or HEAD · /srv/other-worktrees/x'],
	// Until Git names the repository, its base is not promised.
	[null, 'Default base or HEAD · ../{repo}-worktrees/{branch}'],
])('sums up what a create in %s takes', (repositoryRoot, summary) => {
	render(
		<OrchbeeI18nProvider locale='en-US'>
			<WorkbenchWorktreeFormDialog
				branch='x'
				repositoryRoot={repositoryRoot}
				settings={memoryUserSettings({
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
				})}
				onCancel={() => undefined}
				onSubmit={() => undefined}
			/>
		</OrchbeeI18nProvider>,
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
	const answers: WorkbenchWorktreeFormAnswer[] = [];
	render(
		<OrchbeeI18nProvider locale='en-US'>
			<WorkbenchWorktreeFormDialog
				branch='x'
				repositoryRoot='/srv/app'
				settings={memoryUserSettings({
					platform: 'linux',
					values: { 'worktrees.base': 'main' },
					worktreeRepositories: [],
				})}
				onCancel={() => undefined}
				onSubmit={(answer) => answers.push(answer)}
			/>
		</OrchbeeI18nProvider>,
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
		kept === undefined ? undefined : { ...kept, repository: '/srv/app' },
	]);
});
