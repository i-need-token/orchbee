import * as React from 'react';
import { createPortal } from 'react-dom';

import styles from './PointerDragLabel.module.css';

interface PointerDragLabelProps {
	/** What the drag carries, by name. */
	readonly children: string;
	/** Where the pointer is, in the window's coordinates. */
	readonly clientX: number;
	readonly clientY: number;
	readonly ownerDocument: Document;
}

/**
 * A drag's label beside the pointer, for a drag that follows the pointer itself rather than through
 * a `PointerDragCarrier`, drawn as the carrier draws its own.
 */
export function PointerDragLabel({
	children,
	clientX,
	clientY,
	ownerDocument,
}: PointerDragLabelProps): React.ReactNode {
	return createPortal(
		<div
			aria-hidden='true'
			className={styles['label']}
			style={{
				'--ob-comp-pointer-drag-label-block-start': `${clientY}px`,
				'--ob-comp-pointer-drag-label-inline-start': `${clientX}px`,
			}}
		>
			{children}
		</div>,
		ownerDocument.body,
	);
}
