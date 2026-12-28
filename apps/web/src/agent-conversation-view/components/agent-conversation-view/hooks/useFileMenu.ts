import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, type MouseEvent } from 'react';

import type { AgentConversationViewPorts } from '../../../agent-conversation-view-ports';

/** A file whose menu a person asked for, the point the menu opens at, and where the keys go back. */
export interface FileMenuRequest {
	/** The file's path, as the conversation names it. */
	readonly path: string;
	/** Copies the file's whole path, which is looked for from when the menu opens. */
	readonly copyPath: () => Promise<boolean>;
	readonly x: number;
	readonly y: number;
	/** What had the keys when the menu was asked for, which takes them back once it closes. */
	readonly focus: HTMLElement | null;
}

/** The attribute a file's name, or a line that is a file's, carries in the list: the file's path. */
const FILE_NAME = '[data-file-path]';

/** The view's file menu, and how a person asks for it. */
interface FileMenu {
	/** The menu asked for last; null while none is. */
	readonly request: FileMenuRequest | null;
	/** Takes the list's context menu event: on a file's name, or on a line that names one, it asks. */
	readonly ask: (event: MouseEvent<HTMLElement>) => void;
	readonly close: () => void;
}

/**
 * The one file menu of a conversation's list. The menu button on a file's name, or anywhere on a line
 * that is a file's, opens it at the pointer; the menu key on a line that names a file, such as a
 * step's, opens it below the first name the line has. Elsewhere the list keeps the system's own menu,
 * as for a selection, and on a touch screen a long press stays the system's.
 */
export function useFileMenu(
	touch: boolean,
	offerPath: AgentConversationViewPorts['copyPath'],
): FileMenu {
	const [request, setRequest] = useState<FileMenuRequest | null>(null);
	const ask = useMemoizedFn((event: MouseEvent<HTMLElement>) => {
		const { currentTarget, target } = event;
		if (touch || !(target instanceof HTMLElement)) return;
		// The menu key, which no button of the pointer presses, on a line that has the keys; the
		// list itself names no one file.
		const keyed =
			event.button !== 2 &&
			target !== currentTarget &&
			target === target.ownerDocument.activeElement;
		const name =
			target.closest<HTMLElement>(FILE_NAME) ??
			(keyed ? target.querySelector<HTMLElement>(FILE_NAME) : null);
		const path = name?.dataset['filePath'];
		if (name === null || name === undefined || path === undefined) return;
		event.preventDefault();
		const box = name.getBoundingClientRect();
		const focus = target.ownerDocument.activeElement;
		setRequest({
			copyPath: offerPath(path),
			focus: focus instanceof HTMLElement ? focus : null,
			path,
			x: keyed ? box.left : event.clientX,
			y: keyed ? box.bottom : event.clientY,
		});
	});
	const close = useMemoizedFn(() => setRequest(null));
	return { ask, close, request };
}
