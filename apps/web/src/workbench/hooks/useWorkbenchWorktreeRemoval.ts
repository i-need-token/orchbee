import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchWorktreeRemovalAnswer,
	WorkbenchWorktreeRemovalRequest,
} from '../types/workbench-worktree-removal';
import type { WorkbenchWorktreeRemovalFacts } from '../types/workbench-worktrees';
import { findActiveTerminalFocusTarget } from '../utils/workbench-terminal-focus-target';

/** How long the question waits for Git before it opens without the facts and fills them in. */
const FACTS_WAIT_MILLISECONDS = 400;

type Question = Omit<Parameters<WorkbenchWorktreeRemovalRequest>[0], 'facts'>;

/** What the removal question shows while it is open. */
export interface WorkbenchWorktreeRemovalModel extends Question {
	/** `reading` until Git answers; null where the Session cannot say. */
	readonly facts: WorkbenchWorktreeRemovalFacts | 'reading' | null;
	readonly finalFocus: () => HTMLElement | null;
	/** Changes with each request, so each question starts from its own facts and focus. */
	readonly key: number;
	/** Cancel, Escape and the backdrop: nothing is removed. */
	readonly onCancel: () => void;
	readonly onConfirm: (answer: WorkbenchWorktreeRemovalAnswer) => void;
}

interface Shown extends Question {
	readonly facts: WorkbenchWorktreeRemovalFacts | 'reading' | null;
	readonly id: number;
}

interface Pending {
	readonly id: number;
	readonly settle: (answer: WorkbenchWorktreeRemovalAnswer | null) => void;
}

interface UseWorkbenchWorktreeRemovalOptions {
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * The one owner of the removal question. Each request opens it once Git reports what the removal
 * would discard, or after a moment without it, and settles once: with what the person confirmed, or
 * with null on cancel, on the requester's abort, on a newer request, or on unmount. Closing returns
 * the keyboard to where it was when the question was asked, or to the active terminal when that
 * place is gone.
 */
export function useWorkbenchWorktreeRemoval({
	projectWorkspaceRuntime,
}: UseWorkbenchWorktreeRemovalOptions): {
	readonly removal: WorkbenchWorktreeRemovalModel | undefined;
	readonly request: WorkbenchWorktreeRemovalRequest;
} {
	const [shown, setShown] = React.useState<Shown | null>(null);
	const pending = React.useRef<Pending | null>(null);
	const sequence = React.useRef(0);
	const returnFocus = React.useRef<HTMLElement | null>(null);

	const finish = useMemoizedFn((id: number, answer: WorkbenchWorktreeRemovalAnswer | null) => {
		const current = pending.current;
		if (current?.id !== id) return;
		pending.current = null;
		setShown(null);
		current.settle(answer);
	});
	React.useEffect(
		() => () => {
			const current = pending.current;
			pending.current = null;
			current?.settle(null);
		},
		[],
	);

	const request = useMemoizedFn<
		void,
		Parameters<WorkbenchWorktreeRemovalRequest>,
		ReturnType<WorkbenchWorktreeRemovalRequest>
	>(
		({ facts, ...question }, signal) =>
			new Promise((resolve) => {
				const previous = pending.current;
				if (previous !== null) finish(previous.id, null);
				if (signal.aborted) {
					resolve(null);
					return;
				}
				const id = ++sequence.current;
				let known: Shown['facts'] = 'reading';
				let timer: ReturnType<typeof setTimeout> | undefined;
				const present = () => {
					clearTimeout(timer);
					if (pending.current?.id !== id) return;
					setShown((current) =>
						current?.id === id ? { ...current, facts: known } : { ...question, facts: known, id },
					);
				};
				const abort = () => finish(id, null);
				signal.addEventListener('abort', abort, { once: true });
				const focused = typeof document === 'undefined' ? null : document.activeElement;
				returnFocus.current =
					focused instanceof HTMLElement && focused !== document.body ? focused : null;
				pending.current = {
					id,
					settle: (answer) => {
						clearTimeout(timer);
						signal.removeEventListener('abort', abort);
						resolve(answer);
					},
				};
				// Git usually answers at once, so the question opens complete; otherwise it fills in.
				timer = setTimeout(present, FACTS_WAIT_MILLISECONDS);
				void facts.then(
					(value) => {
						known = value;
						present();
					},
					() => {
						known = null;
						present();
					},
				);
			}),
	);
	const finalFocus = useMemoizedFn((): HTMLElement | null => {
		const captured = returnFocus.current;
		returnFocus.current = null;
		return captured?.isConnected === true
			? captured
			: findActiveTerminalFocusTarget(projectWorkspaceRuntime);
	});

	if (shown === null) return { removal: undefined, request };
	const { id, ...question } = shown;
	return {
		removal: {
			...question,
			finalFocus,
			key: id,
			onCancel: () => finish(id, null),
			onConfirm: (answer) => finish(id, answer),
		},
		request,
	};
}
