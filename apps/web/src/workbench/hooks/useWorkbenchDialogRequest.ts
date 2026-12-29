import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { findActiveTerminalFocusTarget } from '../utils/workbench-terminal-focus-target';

/** The dialog of the request that is open. */
interface WorkbenchRequestedDialog<Content, Answer> {
	readonly content: Content;
	/** Where the keys go once it closes. */
	readonly finalFocus: () => HTMLElement | null;
	/** Changes with each request, so each dialog starts from its own content and focus. */
	readonly key: number;
	/** Closes it with what the person chose; null for nothing, as Cancel, Escape and the backdrop do. */
	readonly settle: (answer: Answer | null) => void;
}

interface Pending<Answer> {
	readonly id: number;
	readonly settle: (answer: Answer | null) => void;
}

/**
 * The one owner of a dialog that a command opens and waits for. Each request settles once: with what
 * the person chose, or with null on cancel, on the requester's abort, on a newer request, or on
 * unmount. `open` runs as the request is made: the first content it shows opens the dialog, at once
 * or as soon as it is known, and later content takes its place, until the request settles. Closing
 * returns the keyboard to where it was when the request was made, or to the active terminal when that
 * place is gone, as when Start Agent closed to make it.
 */
export function useWorkbenchDialogRequest<Content, Answer>(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
): {
	readonly dialog: WorkbenchRequestedDialog<Content, Answer> | null;
	readonly request: (
		signal: AbortSignal,
		open: (show: (content: Content) => void) => void,
	) => Promise<Answer | null>;
} {
	const [shown, setShown] = React.useState<{
		readonly content: Content;
		readonly id: number;
	} | null>(null);
	const pending = React.useRef<Pending<Answer> | null>(null);
	const sequence = React.useRef(0);
	const returnFocus = React.useRef<HTMLElement | null>(null);

	const finish = useMemoizedFn((id: number, answer: Answer | null): void => {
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
	const request = useMemoizedFn(
		(
			signal: AbortSignal,
			open: (show: (content: Content) => void) => void,
		): Promise<Answer | null> =>
			new Promise((resolve) => {
				const previous = pending.current;
				if (previous !== null) finish(previous.id, null);
				if (signal.aborted) {
					resolve(null);
					return;
				}
				const id = ++sequence.current;
				const abort = () => finish(id, null);
				signal.addEventListener('abort', abort, { once: true });
				const focused = typeof document === 'undefined' ? null : document.activeElement;
				returnFocus.current =
					focused instanceof HTMLElement && focused !== document.body ? focused : null;
				pending.current = {
					id,
					settle: (answer) => {
						signal.removeEventListener('abort', abort);
						resolve(answer);
					},
				};
				open((content) => {
					if (pending.current?.id === id) setShown({ content, id });
				});
			}),
	);
	const finalFocus = useMemoizedFn((): HTMLElement | null => {
		const captured = returnFocus.current;
		returnFocus.current = null;
		return captured?.isConnected === true
			? captured
			: findActiveTerminalFocusTarget(projectWorkspaceRuntime);
	});

	return {
		dialog:
			shown === null
				? null
				: {
						content: shown.content,
						finalFocus,
						key: shown.id,
						settle: (answer) => finish(shown.id, answer),
					},
		request,
	};
}
