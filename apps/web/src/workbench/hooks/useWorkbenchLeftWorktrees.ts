import type { ActionExecution } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sameDirectorySpelling } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type { WorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchLeftWorktrees, WorkbenchWorktrees } from '../types/workbench-worktrees';

type FindLeft = ReturnType<WorkbenchWorktrees['leftBy']>;

interface UseWorkbenchLeftWorktreesOptions {
	readonly workspaces: readonly WorkbenchWorkspace[];
	readonly worktrees: WorkbenchWorktrees | undefined;
}

/** What a person can do with what a closed Workspace left. */
export type WorkbenchLeftWorktreesAnswer = 'delete' | 'reopen';

/** The offer as the status line shows it. */
export interface WorkbenchLeftWorktreesOffer extends Pick<WorkbenchLeftWorktrees, 'name' | 'path'> {
	readonly answer: (answer: WorkbenchLeftWorktreesAnswer) => void;
	/** Nobody answered in the time it stands. */
	readonly end: () => void;
}

interface WorkbenchLeftWorktreesState {
	/**
	 * Runs what the person chose to do with them. The offer goes meanwhile, and comes back with what
	 * is left then where that did not complete.
	 */
	readonly answer: (start: (left: WorkbenchLeftWorktrees) => ActionExecution<void>) => void;
	/** Called as a Workspace is about to close; what it returns is called once it has closed. */
	readonly closing: (workspaceId: string) => () => void;
	readonly end: () => void;
	/** What the Workspace that closed last left on disk, while the window offers to reopen or delete it. */
	readonly left: WorkbenchLeftWorktrees | null;
}

/**
 * The worktrees of the Workspace that the person closed last, which stay on disk: Close ends at
 * once, and what it kept is offered afterwards. Anything that opens them again takes the offer away.
 */
export function useWorkbenchLeftWorktrees({
	workspaces,
	worktrees,
}: UseWorkbenchLeftWorktreesOptions): WorkbenchLeftWorktreesState {
	const [offered, setOffered] = React.useState<{
		readonly find: FindLeft;
		readonly left: WorkbenchLeftWorktrees;
	} | null>(null);
	/** Only the newest look may offer: the person has closed something else since an earlier one. */
	const look = React.useRef(0);
	React.useEffect(
		() => () => {
			look.current += 1;
		},
		[],
	);
	const offer = async (find: FindLeft): Promise<void> => {
		look.current += 1;
		const own = look.current;
		const left = await find().catch(() => null);
		if (look.current === own) setOffered(left === null ? null : { find, left });
	};
	const closing = useMemoizedFn((workspaceId: string) => {
		// From here on it is another Workspace that closed last.
		look.current += 1;
		setOffered(null);
		const find = worktrees?.leftBy(workspaceId);
		return (): void => {
			if (find !== undefined) void offer(find);
		};
	});
	const end = useMemoizedFn(() => setOffered(null));
	const answer = useMemoizedFn(
		async (start: (left: WorkbenchLeftWorktrees) => ActionExecution<void>): Promise<void> => {
			if (offered === null) return;
			setOffered(null);
			const own = look.current;
			const result = await start(offered.left).completion;
			if (result.kind !== 'completed' && look.current === own) await offer(offered.find);
		},
	);
	const path = offered?.left.path;
	const opened =
		path !== undefined &&
		workspaces.some(
			({ directory }) => directory !== null && sameDirectorySpelling(directory.path, path),
		);
	if (opened) setOffered(null);
	return { answer, closing, end, left: offered?.left ?? null };
}
