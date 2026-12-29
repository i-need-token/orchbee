import { useMemoizedFn } from '@orchbee/foundation/react';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchWorktreeFormAnswer,
	WorkbenchWorktreeFormRequest,
} from '../types/workbench-worktree-form';
import { useWorkbenchDialogRequest } from './useWorkbenchDialogRequest';

/** What the New Worktree form shows once it opens. */
interface Shown {
	/** The Branch field's starting text. */
	readonly branch: string;
	/** The repository's main checkout, once Git reports it, for the location line. */
	readonly repositoryRoot: string | null;
}

/** What the New Worktree form shows while it is open. */
export interface WorkbenchWorktreeFormModel extends Shown {
	readonly finalFocus: () => HTMLElement | null;
	/** Changes with each request, so a new form starts from its own prefill. */
	readonly key: number;
	/** Cancel, Escape, the close button and the backdrop: nothing is created. */
	readonly onCancel: () => void;
	readonly onSubmit: (answer: WorkbenchWorktreeFormAnswer) => void;
}

interface UseWorkbenchWorktreeFormOptions {
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/** The New Worktree form, which opens at once and settles with what it submitted. */
export function useWorkbenchWorktreeForm({
	projectWorkspaceRuntime,
}: UseWorkbenchWorktreeFormOptions): {
	readonly form: WorkbenchWorktreeFormModel | undefined;
	readonly request: WorkbenchWorktreeFormRequest;
} {
	const { dialog, request: openDialog } = useWorkbenchDialogRequest<
		Shown,
		WorkbenchWorktreeFormAnswer
	>(projectWorkspaceRuntime);
	const request = useMemoizedFn<
		void,
		Parameters<WorkbenchWorktreeFormRequest>,
		ReturnType<WorkbenchWorktreeFormRequest>
	>(({ branch, repository }, signal) =>
		openDialog(signal, (show) => {
			show({ branch, repositoryRoot: null });
			// Its location fills in when Git answers.
			void repository.then(
				(repositoryRoot) => show({ branch, repositoryRoot }),
				() => undefined,
			);
		}),
	);

	return {
		form:
			dialog === null
				? undefined
				: {
						...dialog.content,
						finalFocus: dialog.finalFocus,
						key: dialog.key,
						onCancel: () => dialog.settle(null),
						onSubmit: dialog.settle,
					},
		request,
	};
}
