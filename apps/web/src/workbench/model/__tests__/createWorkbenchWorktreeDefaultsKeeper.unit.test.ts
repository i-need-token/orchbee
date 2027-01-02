import { expect, it, vi } from 'vitest';

import { memoryUserSettings } from '../../../__tests__/memoryUserSettings';
import { WORKTREE_REPOSITORIES_KEY } from '../../../user-settings';
import { createWorkbenchWorktreeDefaultsKeeper } from '../createWorkbenchWorktreeDefaultsKeeper';

const defaults = [{ base: 'release', repository: '/home/me/app' }];

// The file takes the list whole, so what an edit forgot would be deleted there.
it('changes one value of one repository and leaves the rest of the list', async () => {
	const own = {
		afterCreate: ['pnpm install'],
		base: 'develop',
		directory: '/home/me/app',
		path: '/trees/{branch}',
		root: '~/app',
	};
	const other = { afterCreate: [], base: 'main', directory: '/srv/other', root: '/srv/other' };
	const settings = memoryUserSettings({
		platform: 'linux',
		setKeys: [WORKTREE_REPOSITORIES_KEY],
		worktreeRepositories: [other, own],
	});
	const onNotSaved = vi.fn<() => void>();
	createWorkbenchWorktreeDefaultsKeeper(settings, onNotSaved)(defaults);
	await vi.waitFor(() =>
		expect(settings.getSnapshot().snapshot?.worktreeRepositories).toEqual([
			other,
			{ ...own, base: 'release' },
		]),
	);
	expect(onNotSaved).not.toHaveBeenCalled();
});

// The Server sends no repository for a list it refuses, and saving one would drop the file's.
it('leaves a list with a mistake alone and says that nothing was saved', () => {
	const settings = memoryUserSettings({
		mistakes: [WORKTREE_REPOSITORIES_KEY],
		platform: 'linux',
		setKeys: [WORKTREE_REPOSITORIES_KEY],
		worktreeRepositories: [],
	});
	const edit = vi.spyOn(settings, 'edit');
	const onNotSaved = vi.fn<() => void>();
	createWorkbenchWorktreeDefaultsKeeper(settings, onNotSaved)(defaults);
	expect(edit).not.toHaveBeenCalled();
	expect(onNotSaved).toHaveBeenCalledOnce();
});
