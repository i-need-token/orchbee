import {
	createElement,
	useLayoutEffect,
	useState,
	useSyncExternalStore,
	type CSSProperties,
	type ReactNode,
} from 'react';

import { markdownLinkTarget } from '../../../../markdown-links';
import type { MarkdownPreviewImage } from '../../../../markdown-preview-ports';
import { useMarkdownPreviewPorts } from '../../contexts/markdown-preview-ports-context';
import type { MarkdownElementProperties } from '../../utils/markdownElementProperties';
import styles from './MarkdownImage.module.css';

interface MarkdownImageProps {
	readonly alt: string;
	/** As the document writes it: a length in pixels or a percentage; null for the image's own. */
	readonly height: string | null;
	readonly properties: MarkdownElementProperties;
	/** What the document names as the image. */
	readonly source: string;
}

const NO_CHANGES = (): (() => void) => () => undefined;

/** The address an image shows from as it stands: its own content, when the document holds it. */
function ownContent(source: string): string | null {
	return /^data:image\//iu.test(source) ? source : null;
}

/** The path of the image file that the document names; null for an address. */
function filePath(source: string): string | null {
	const target = markdownLinkTarget(source);
	return target.kind === 'path' ? target.path : null;
}

/** A height as CSS takes it; null for one that is no length. */
function cssHeight(height: string | null): string | null {
	const match = /^\s*(\d+(?:\.\d+)?)(px|%)?\s*$/u.exec(height ?? '');
	return match === null ? null : `${match[1]}${match[2] ?? 'px'}`;
}

/**
 * An image of the document, from a file or from the document's own data, and its description in its
 * place while it has none to show, as for an image on the web, which the window does not load.
 */
export function MarkdownImage({ alt, height, properties, source }: MarkdownImageProps): ReactNode {
	const { holdImage } = useMarkdownPreviewPorts();
	const path = filePath(source);
	const [held, setHeld] = useState<MarkdownPreviewImage | null>(null);
	useLayoutEffect(() => {
		const image = path === null ? null : holdImage(path);
		setHeld(image);
		// The next hold of the same image finds it loaded.
		return () => queueMicrotask(() => image?.release());
	}, [holdImage, path]);
	const state = useSyncExternalStore(held?.subscribe ?? NO_CHANGES, () => held?.getState() ?? null);
	const shown = state?.kind === 'image' ? state.source : ownContent(source);
	const heightValue = cssHeight(height);
	const style: CSSProperties | undefined =
		heightValue === null ? undefined : { '--ob-comp-markdown-preview-image-height': heightValue };
	return createElement('img', {
		...properties,
		alt,
		className: styles['image'],
		'data-image-path': path ?? undefined,
		'data-sized': heightValue === null ? undefined : '',
		draggable: false,
		src: shown ?? undefined,
		style,
	});
}
