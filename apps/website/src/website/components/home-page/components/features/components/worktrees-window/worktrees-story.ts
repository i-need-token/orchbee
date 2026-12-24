import { tellStory } from '../../../../../figure/tellStory';

/** The story of the worktrees: the person opens a new one from the Project's heading and starts Codex in
 * it, then removes one whose branch is merged, together with that branch. */
export const WORKTREES = tellStory(
	{
		goes: 700,
		press: 700,
		menu: 80,
		leads: 450,
		submenu: 450,
		picks: 350,
		picked: 700,
		asks: 80,
		types: 450,
		typed: 700,
		agreed: 350,
		creates: 120,
		created: 1300,
		starts: 350,
		started: 900,
		turns: 1500,
		turned: 700,
		choices: 80,
		chooses: 500,
		chosen: 700,
		confirms: 80,
		reads: 1000,
		agrees: 700,
		deletes: 100,
		gone: 1000,
	},
	{ still: ['started', 1000], rest: 2200 },
);

/** The branch of the new worktree and the folder it is checked out to. */
export const BRANCH = 'refunds';
export const FOLDERS = '~/code/shop-worktrees/';

/** The Workspace the person removes, and its branch. */
export const MERGED = 'photos';
export const MERGED_BRANCH = 'smaller-photos';
