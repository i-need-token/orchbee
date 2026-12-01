import {
	createElement,
	useLayoutEffect,
	useState,
	useSyncExternalStore,
	type CSSProperties,
	type ReactNode,
} from 'react';

import type { MarkdownPreviewImage } from '../../../../markdown-preview-ports';
import { markdownImageSource } from '../../../../markdownImageSource';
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

/** A height as CSS takes it; null for one that is no length. */
function cssHeight(height: string | null): string | null {
	const match = /^\s*(\d+(?:\.\d+)?)(px|%)?\s*$/u.exec(height ?? '');
	return match === null ? null : `${match[1]}${match[2] ?? 'px'}`;
}

/**
 * An image of the document, from a file, from the document's own data or from the web over https, as
 * VS Code's preview loads them by default, and its description in its place while it has none to
 * show. An image on the web that does not show stands for itself by its address where the document
 * does not describe it.
 */
export function MarkdownImage({ alt, height, properties, source }: MarkdownImageProps): ReactNode {
	const { holdImage } = useMarkdownPreviewPorts();
	const named = markdownImageSource(source);
	const path = named.kind === 'file' ? named.path : null;
	const [held, setHeld] = useState<MarkdownPreviewImage | null>(null);
	useLayoutEffect(() => {
		const image = path === null ? null : holdImage(path);
		setHeld(image);
		// The next hold of the same image finds it loaded.
		return () => queueMicrotask(() => image?.release());
	}, [holdImage, path]);
	const state = useSyncExternalStore(held?.subscribe ?? NO_CHANGES, () => held?.getState() ?? null);
	/** The source on the web that did not load. */
	const [failed, setFailed] = useState<string | null>(null);
	const onWeb = named.kind === 'insecure' || named.kind === 'web';
	const showsItself = named.kind === 'content' || (named.kind === 'web' && failed !== source);
	const fileContent = state?.kind === 'image' ? state.source : undefined;
	const heightValue = cssHeight(height);
	const style: CSSProperties | undefined =
		heightValue === null ? undefined : { '--ob-comp-markdown-preview-image-height': heightValue };
	return createElement('img', {
		...properties,
		alt: alt === '' && onWeb && !showsItself ? source : alt,
		className: styles['image'],
		'data-image-path': path ?? undefined,
		'data-sized': heightValue === null ? undefined : '',
		draggable: false,
		onError: onWeb ? () => setFailed(source) : undefined,
		// A site is not told which page loads its image.
		referrerPolicy: 'no-referrer',
		src: showsItself ? source : fileContent,
		style,
	});
}
