import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef, type ReactNode } from 'react';

import type {
	HtmlPreviewHandle,
	HtmlPreviewPorts,
	HtmlPreviewText,
} from '../../html-preview-ports';
import { HtmlPreviewer } from '../../HtmlPreviewer';
import styles from './HtmlPreview.module.css';

interface HtmlPreviewProps {
	/** The preview's accessible name. */
	readonly label: string;
	/** Receives a handle once the page shows, and null as the preview goes. */
	readonly onHandle: (handle: HtmlPreviewHandle | null) => void;
	readonly ports: HtmlPreviewPorts;
	/** Whether the preview is in sight; out of sight the page stays as the person left it. */
	readonly shown: boolean;
	/** The page's text, which the preview keeps for as long as it shows. */
	readonly text: HtmlPreviewText;
}

/** An HTML file's text as a page, whose scripts run apart from Orchbee's and from the machine. */
export function HtmlPreview({ label, onHandle, ports, shown, text }: HtmlPreviewProps): ReactNode {
	const container = useRef<HTMLDivElement>(null);
	const previewer = useRef<HtmlPreviewer | null>(null);
	const isShown = useMemoizedFn(() => shown);
	useEffect(() => {
		if (container.current === null) return undefined;
		const created = new HtmlPreviewer({
			container: container.current,
			label,
			onShown: () =>
				onHandle({
					focus: (options) => created.focus(options),
					refresh: () => created.refresh(),
				}),
			ports,
			text,
		});
		previewer.current = created;
		created.setShown(isShown());
		return () => {
			previewer.current = null;
			created.dispose();
			onHandle(null);
		};
	}, [isShown, label, onHandle, ports, text]);
	useEffect(() => previewer.current?.setShown(shown), [shown]);
	return <div className={styles['root']} data-slot='html-preview' ref={container} />;
}
