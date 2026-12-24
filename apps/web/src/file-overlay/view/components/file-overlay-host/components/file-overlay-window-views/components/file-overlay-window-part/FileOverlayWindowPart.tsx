import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../../../../../../workbench-keyboard-scopes';
import {
	useFileOverlayHostReturnFocus,
	useFileOverlayHostRowTakesAction,
} from '../../../../contexts/file-overlay-host-store';
import styles from './FileOverlayWindowPart.module.css';

/** Focus anywhere in the part reaches the overlay's keys, then the File Bar's. */
const FILE_OVERLAY_KEYBOARD_SCOPE: WorkbenchKeyboardScope = { kind: 'file-overlay' };

interface FileOverlayWindowPartProps {
	/** Hears the part's element as it comes and goes. */
	readonly attach?: ((element: HTMLElement | null) => void) | undefined;
	readonly children: ReactNode;
	/** Whether a drop now would open files here. */
	readonly lit?: boolean | undefined;
	/** The place in the window the part takes up. */
	readonly place: 'content' | 'title-actions';
}

/**
 * One of the places in the Workspace's floating window that the overlay's own views take up, which act
 * as the keys come into it and whose keys apply there. A part that goes away with the keys, as with
 * the last of their tabs, gives them back.
 */
export function FileOverlayWindowPart({
	attach,
	children,
	lit = false,
	place,
}: FileOverlayWindowPartProps): ReactNode {
	const reference = useRef<HTMLDivElement | null>(null);
	useWorkbenchKeyboardScope(reference, FILE_OVERLAY_KEYBOARD_SCOPE);
	const rowTakesAction = useFileOverlayHostRowTakesAction();
	const takeAction = useMemoizedFn(() => rowTakesAction());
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
			// The content holds the keys until what it shows can take them, and keeps those of a press
			// where nothing takes them.
			tabIndex={place === 'content' ? -1 : undefined}
		>
			{children}
		</div>
	);
}
