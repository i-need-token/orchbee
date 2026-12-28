import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Dialog, DialogContent, DialogTitle } from '@orchbee/ui/components';
import { useRef, type ReactNode } from 'react';

import type { MermaidImage } from '../../../../../mermaid-diagram';
import styles from './DiagramLightbox.module.css';

interface DiagramLightboxProps {
	readonly image: MermaidImage;
	/** The diagram's accessible name, which names the window too. */
	readonly label: string;
	readonly open: boolean;
	readonly onOpenChange: (open: boolean) => void;
}

/** How many times its drawn size a diagram shows at most, when the window has room for it. */
const ENLARGED_SCALE = 2;

/**
 * A diagram shown large over the window, as a conversation's images open: twice its drawn size, or
 * as large as the window holds, with a button and Escape to close it. It has the keyboard itself, so
 * that nothing on it is marked before a person uses Tab.
 */
export function DiagramLightbox({
	image,
	label,
	onOpenChange,
	open,
}: DiagramLightboxProps): ReactNode {
	const intl = useOrchbeeIntl();
	const popup = useRef<HTMLDivElement>(null);
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				className={styles['root']}
				closeLabel={intl.formatMessage(markdownPreviewMessages.diagramClose)}
				initialFocus={popup}
				ref={popup}
			>
				<DialogTitle className={styles['title']}>{label}</DialogTitle>
				<img
					alt={label}
					className={styles['image']}
					height={Math.ceil(image.height * ENLARGED_SCALE)}
					src={image.url}
					width={Math.ceil(image.width * ENLARGED_SCALE)}
				/>
			</DialogContent>
		</Dialog>
	);
}
