import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, type ReactNode } from 'react';

import { useFileOverlayHostOfferContentFocus } from '../../../../../../contexts/file-overlay-host-store';
import styles from './FileTabPreviewMessage.module.css';

interface FileTabPreviewMessageProps {
	/** Why the active tab's preview does not show. */
	readonly children: ReactNode;
	readonly tabId: string;
}

/** What stands in the place of a preview that does not show, and takes the keys its tab is given. */
export function FileTabPreviewMessage({ children, tabId }: FileTabPreviewMessageProps): ReactNode {
	const reference = useRef<HTMLDivElement>(null);
	const takeKeys = useMemoizedFn((options: FocusOptions) =>
		reference.current?.focus({ ...options, preventScroll: true }),
	);
	useFileOverlayHostOfferContentFocus(tabId, takeKeys);
	return (
		<div className={styles['root']} ref={reference} tabIndex={-1}>
			{children}
		</div>
	);
}
