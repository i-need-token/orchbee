import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../../../../../../workbench-keyboard-scopes';
import {
	useFileOverlayHostDispatch,
	useFileOverlayHostReturnFocus,
	useFileOverlayHostRowView,
} from '../../../../contexts/file-overlay-host-store';
import styles from './FileOverlayWindowPart.module.css';

/** Focus anywhere in the part reaches the overlay's keys, then the File Bar's. */
const FILE_OVERLAY_KEYBOARD_SCOPE: WorkbenchKeyboardScope = { kind: 'file-overlay' };

interface FileOverlayWindowPartProps {
	/** Hears the part's element as it comes and goes. */
	readonly attach?: ((element: HTMLElement | null) => void) | undefined;
	readonly children: ReactNode;
	/** Whether the window shows the overlay's own views, which then act as the keys come into the part. */
	readonly front: boolean;
	/** Whether a drop now would open files here. */
	readonly lit?: boolean | undefined;
	/** The place in the window the part takes up. */
	readonly place: 'content' | 'row' | 'title-actions';
}

/**
 * One of the places in the Workspace's floating window that the overlay's own views take up, where
 * their keys apply. A part that goes away with the keys, as with the last of their tabs, gives them
 * back.
 */
export function FileOverlayWindowPart({
	attach,
	children,
	front,
	lit = false,
	place,
}: FileOverlayWindowPartProps): ReactNode {
	const reference = useRef<HTMLDivElement | null>(null);
	useWorkbenchKeyboardScope(reference, FILE_OVERLAY_KEYBOARD_SCOPE);
	const row = useFileOverlayHostRowView();
	const dispatch = useFileOverlayHostDispatch();
	const takeAction = useMemoizedFn(() => {
		if (!front || row === null || row.acting || row.tabId === null) return;
		dispatch({ id: row.tabId, type: 'tab-activated' });
	});
	const giveBack = useFileOverlayHostReturnFocus();
	const returnFocus = useMemoizedFn(() => giveBack());
	useLayoutEffect(() => {
		const part = reference.current;
		// The part's elements are still in the document while its layout Effects clean up.
		return () => {
			if (part?.contains(document.activeElement) === true) returnFocus();
		};
	}, [returnFocus]);
	const attachPart = useMemoizedFn((element: HTMLDivElement | null) => {
		reference.current = element;
		attach?.(element);
	});
	return (
		<div
			className={styles['part']}
			data-drop-target={lit || undefined}
			data-place={place}
			data-slot='file-overlay-window-part'
			data-workbench-focus-region='file-overlay'
			onFocus={takeAction}
			ref={attachPart}
		>
			{children}
		</div>
	);
}
