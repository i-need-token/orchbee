// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { memoryUserSettings } from '../../../../__tests__/memoryUserSettings';
import { WORKTREE_REPOSITORIES_KEY } from '../../../../user-settings';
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
