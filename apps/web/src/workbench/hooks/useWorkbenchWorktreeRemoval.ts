import { useMemoizedFn } from '@orchbee/foundation/react';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchWorktreeRemovalAnswer,
	WorkbenchWorktreeRemovalRequest,
} from '../types/workbench-worktree-removal';
import type { WorkbenchWorktreeRemovalFacts } from '../types/workbench-worktrees';
import { useWorkbenchDialogRequest } from './useWorkbenchDialogRequest';

/** How long the question waits for Git before it opens without the facts and fills them in. */
const FACTS_WAIT_MILLISECONDS = 400;

/** What the removal question shows once it opens. */
interface Shown extends Omit<Parameters<WorkbenchWorktreeRemovalRequest>[0], 'facts'> {
	/** `reading` until Git answers; null where the Session cannot say. */
	readonly facts: WorkbenchWorktreeRemovalFacts | 'reading' | null;
}

/** What the removal question shows while it is open. */
export interface WorkbenchWorktreeRemovalModel extends Shown {
	readonly finalFocus: () => HTMLElement | null;
	/** Changes with each request, so each question starts from its own facts and focus. */
	readonly key: number;
	/** Cancel, Escape and the backdrop: nothing is removed. */
	readonly onCancel: () => void;
	readonly onConfirm: (answer: WorkbenchWorktreeRemovalAnswer) => void;
}

interface UseWorkbenchWorktreeRemovalOptions {
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * The removal question, which opens once Git reports what the removal would discard, or after a
 * moment without it, and settles with what the person confirmed.
 */
export function useWorkbenchWorktreeRemoval({
	projectWorkspaceRuntime,
}: UseWorkbenchWorktreeRemovalOptions): {
	readonly removal: WorkbenchWorktreeRemovalModel | undefined;
	readonly request: WorkbenchWorktreeRemovalRequest;
} {
	const { dialog, request: openDialog } = useWorkbenchDialogRequest<
		Shown,
		WorkbenchWorktreeRemovalAnswer
	>(projectWorkspaceRuntime);
	const request = useMemoizedFn<
		void,
		Parameters<WorkbenchWorktreeRemovalRequest>,
		ReturnType<WorkbenchWorktreeRemovalRequest>
	>(({ facts, ...question }, signal) =>
		openDialog(signal, (show) => {
			// Git usually answers at once, so the question opens complete; otherwise it fills in.
			const late = setTimeout(
				() => show({ ...question, facts: 'reading' }),
				FACTS_WAIT_MILLISECONDS,
			);
			const fill = (known: WorkbenchWorktreeRemovalFacts | null): void => {
				clearTimeout(late);
				show({ ...question, facts: known });
			};
			void facts.then(fill, () => fill(null));
		}),
	);

	return {
		removal:
			dialog === null
				? undefined
				: {
						...dialog.content,
						finalFocus: dialog.finalFocus,
						key: dialog.key,
						onCancel: () => dialog.settle(null),
						onConfirm: dialog.settle,
					},
		request,
	};
}
