import { useMemoizedFn } from '@orchbee/foundation/react';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchMachineMoveQuestion,
	WorkbenchMachineMoveRequest,
	WorkbenchMachineMoveTerminals,
} from '../types/workbench-machine-move';
import { useWorkbenchDialogRequest } from './useWorkbenchDialogRequest';

/** What the question before a Workspace goes to another machine shows once it opens. */
interface Shown extends Omit<WorkbenchMachineMoveQuestion, 'terminals'> {
	/** `reading` until the Session tells of them. */
	readonly terminals: WorkbenchMachineMoveTerminals | 'reading';
}

/** What the question before a Workspace goes to another machine shows while it is open. */
export interface WorkbenchMachineMoveModel extends Shown {
	readonly finalFocus: () => HTMLElement | null;
	/** Changes with each request, so each question starts with its box checked. */
	readonly key: number;
	/** Cancel, Escape and the backdrop: nothing changes. */
	readonly onCancel: () => void;
	/** Moves the Workspace, and with `along` what can go along. */
	readonly onConfirm: (along: boolean) => void;
}

interface UseWorkbenchMachineMoveOptions {
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * The question before a Workspace goes to another machine, which opens at once, fills in what the
 * Session tells later, and settles with whether what is open goes along.
 */
export function useWorkbenchMachineMove({
	projectWorkspaceRuntime,
}: UseWorkbenchMachineMoveOptions): {
	readonly move: WorkbenchMachineMoveModel | undefined;
	readonly request: WorkbenchMachineMoveRequest;
} {
	const { dialog, request: openDialog } = useWorkbenchDialogRequest<Shown, boolean>(
		projectWorkspaceRuntime,
	);
	const request = useMemoizedFn<
		void,
		Parameters<WorkbenchMachineMoveRequest>,
		ReturnType<WorkbenchMachineMoveRequest>
	>(({ terminals, ...question }, signal) =>
		openDialog(signal, (show) => {
			if (!(terminals instanceof Promise)) {
				show({ ...question, terminals });
				return;
			}
			show({ ...question, terminals: 'reading' });
			void terminals.then((told) => show({ ...question, terminals: told }));
		}),
	);

	return {
		move:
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
