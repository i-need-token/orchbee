import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuTrigger,
} from '@orchbee/ui/components';
import {
	useLayoutEffect,
	useRef,
	useSyncExternalStore,
	type KeyboardEvent,
	type ReactNode,
} from 'react';

import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import { createImagePreviewHandle } from '../../createImagePreviewHandle';
import type { ImagePreviewHandle } from '../../image-preview-handle';
import type { ImagePreviewDocument } from '../../ImagePreviewDocument';
import type { ImageViewerViewState } from '../../ImageViewer';
import { CodeEditorErrorPlaceholder } from '../code-editor-error-placeholder/CodeEditorErrorPlaceholder';
import { CodeEditorPlaceholder } from '../code-editor-placeholder/CodeEditorPlaceholder';
import styles from './ImagePreview.module.css';
import { useImageViewer } from './useImageViewer';

interface ImagePreviewProps {
	readonly document: ImagePreviewDocument;
	/** The file's name: the image's alternative text. */
	readonly name: string;
	/** Receives a handle as each document's image shows or is refused, and null as it goes. */
	readonly onHandle?: ((handle: ImagePreviewHandle | null) => void) | undefined;
	/** Reopens the file in the text editor, offered when the content is no image. */
	readonly onOpenAsText: () => void;
	/** Shows the next image, or the previous one, for an arrow key that has nothing to move. */
	readonly onStep: (by: -1 | 1) => void;
	readonly platform: KeyboardShortcutPlatform;
	/** The key the file's zoom and scroll are kept under. */
	readonly viewStateKey: string;
	readonly viewStates: CodeEditorViewStates<ImageViewerViewState>;
}

/** The way each arrow key steps, and the one it moves a zoomed image along. */
const ARROW_KEYS: Readonly<Record<string, { readonly axis: 'x' | 'y'; readonly by: -1 | 1 }>> = {
	ArrowDown: { axis: 'y', by: 1 },
	ArrowLeft: { axis: 'x', by: -1 },
	ArrowRight: { axis: 'x', by: 1 },
	ArrowUp: { axis: 'y', by: -1 },
};
const ZOOM_IN_KEYS: ReadonlySet<string> = new Set(['Equal', 'NumpadAdd']);
const ZOOM_OUT_KEYS: ReadonlySet<string> = new Set(['Minus', 'NumpadSubtract']);

/**
 * VS Code's image preview: the image over a checkerboard, fitted until zoomed, or the reason it
 * shows none. Content that does not decode keeps the viewer mounted behind VS Code's message, so
 * the next image reuses it. The arrow keys step from image to image, and move one that is larger than
 * the viewer instead; plus and minus zoom.
 */
export function ImagePreview({
	document,
	name,
	onHandle,
	onOpenAsText,
	onStep,
	platform,
	viewStateKey,
	viewStates,
}: ImagePreviewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const rootReference = useRef<HTMLDivElement>(null);
	const viewerReference = useRef<HTMLDivElement>(null);
	const imageReference = useRef<HTMLImageElement>(null);
	const state = useSyncExternalStore(document.subscribe, document.getState);
	const { outcome, viewer } = useImageViewer({
		element: viewerReference,
		image: imageReference,
		picture: state.kind === 'image' ? state.picture : null,
		platform,
		viewStateKey,
		viewStates,
	});

	let message: ReactNode = null;
	if (state.kind === 'error') {
		message = <CodeEditorErrorPlaceholder error={state.error} onRetry={() => document.retry()} />;
	} else if (outcome === 'undecodable') {
		message = (
			<CodeEditorPlaceholder
				actions={[{ label: intl.formatMessage(codeEditorMessages.openAsText), run: onOpenAsText }]}
				message={intl.formatMessage(codeEditorMessages.imageLoadFailed)}
			/>
		);
	}

	const refused = message !== null;
	const settled = refused || outcome === 'decoded';
	useLayoutEffect(() => {
		const root = rootReference.current;
		const image = viewerReference.current;
		const focused = root?.ownerDocument.activeElement ?? null;
		// The keys stay with the file as its content turns into an image or out of one.
		if (refused && focused === image) root?.focus({ preventScroll: true });
		else if (!refused && focused === root) image?.focus({ preventScroll: true });
	}, [refused]);
	useLayoutEffect(() => {
		const shown = refused ? rootReference.current : viewerReference.current;
		if (onHandle === undefined || !settled || shown === null || viewer === null) return undefined;
		const focus = (options?: FocusOptions): void =>
			shown.focus({ ...options, preventScroll: true });
		onHandle(createImagePreviewHandle({ document, focus, viewer }));
		return () => onHandle(null);
	}, [document, onHandle, refused, settled, viewer]);

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		// The context menu's keys come here too, though it shows elsewhere in the page.
		if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const arrow = event.shiftKey ? undefined : ARROW_KEYS[event.code];
		if (arrow !== undefined) {
			if (viewer?.movesAlong(arrow.axis) === true) return;
			onStep(arrow.by);
		} else if (ZOOM_IN_KEYS.has(event.code)) viewer?.zoomIn();
		else if (ZOOM_OUT_KEYS.has(event.code) && !event.shiftKey) viewer?.zoomOut();
		else return;
		event.preventDefault();
	};

	return (
		<div
			className={styles['root']}
			data-refused={refused ? '' : undefined}
			data-slot='image-preview'
			ref={rootReference}
			onKeyDown={handleKeyDown}
			// The message takes the keys as a whole, as VS Code's does, and keeps them until the image has
			// them.
			tabIndex={-1}
		>
			<ContextMenu disabled={outcome !== 'decoded'}>
				<ContextMenuTrigger
					aria-label={intl.formatMessage(codeEditorMessages.imagePreview, { name })}
					className={styles['viewer']}
					ref={viewerReference}
					role='img'
					tabIndex={0}
				>
					<img alt={name} className={styles['image']} draggable={false} ref={imageReference} />
				</ContextMenuTrigger>
				<ContextMenuContent className={styles['menu']} finalFocus={viewerReference}>
					<ContextMenuItem onClick={() => viewer?.copyImage()}>
						{intl.formatMessage(codeEditorMessages.imageCopy)}
					</ContextMenuItem>
				</ContextMenuContent>
			</ContextMenu>
			{message}
		</div>
	);
}
