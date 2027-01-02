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

type Question = Parameters<WorkbenchWorktreeRemovalRequest>[0];

/** One worktree as the removal question shows it. */
export interface WorkbenchWorktreeRemovalShownPart extends Omit<
	Question['parts'][number],
	'facts'
> {
	/** `reading` until Git answers; null where the Session cannot say. */
	readonly facts: WorkbenchWorktreeRemovalFacts | 'reading' | null;
}

/** What the removal question shows once it opens. */
interface Shown extends Omit<Question, 'parts'> {
	readonly parts: readonly WorkbenchWorktreeRemovalShownPart[];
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
 * The removal question, which opens once Git reports what the removal would discard, in each of its
 * worktrees, or after a moment without it, and settles with what the person confirmed.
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
	>(({ parts, ...question }, signal) =>
		openDialog(signal, (show) => {
			const shown = parts.map(
				(part): WorkbenchWorktreeRemovalShownPart => ({ ...part, facts: 'reading' }),
			);
			let open = false;
			const update = (): void => {
				open = true;
				show({ ...question, parts: [...shown] });
			};
			// Git usually answers at once, so the question opens complete; otherwise it fills in.
			const late = setTimeout(update, FACTS_WAIT_MILLISECONDS);
			for (const [index, part] of parts.entries()) {
				const fill = (known: WorkbenchWorktreeRemovalFacts | null): void => {
					shown[index] = { ...part, facts: known };
					const complete = shown.every(({ facts }) => facts !== 'reading');
					if (complete) clearTimeout(late);
					if (complete || open) update();
				};
				void part.facts.then(fill, () => fill(null));
			}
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
