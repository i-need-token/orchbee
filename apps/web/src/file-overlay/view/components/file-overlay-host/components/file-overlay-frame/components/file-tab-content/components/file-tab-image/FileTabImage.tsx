import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';

import {
	codeEditorCompactness,
	imageZoomText,
	type ImagePreviewHandle,
	type ImageViewerScale,
	type loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../file-session';
import { fileViewKind } from '../../../../../../../../../file-previews';
import {
	useFileOverlayHostContentAlone,
	useFileOverlayHostEditor,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostPlatform,
	useFileOverlayHostPublishImage,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabFolderImages } from '../../hooks/useFileTabFolderImages';
import { useFileTabImageActions } from '../../hooks/useFileTabImageActions';
import { useFileTabViews } from '../../hooks/useFileTabViews';
import { FileTabImageToolbar } from '../file-tab-image-toolbar/FileTabImageToolbar';
import styles from './FileTabImage.module.css';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;
type ImagePreviewProps = ComponentProps<CodeEditorRuntime['ImagePreview']>;

interface FileTabImageProps {
	readonly document: ImagePreviewProps['document'];
	readonly name: string;
	/** Shows the text of an image that does not show, this once. */
	readonly onOpenAsText: () => void;
	/** Shows the text of a file that has one, as files of its kind open from then on. */
	readonly onShowCode: () => void;
	/** The file, whose folder's images the preview steps through; null for one that no folder holds. */
	readonly resource: FileResource | null;
	readonly runtime: CodeEditorRuntime;
	readonly tabId: string;
	readonly viewStateKey: string;
	readonly viewStates: ImagePreviewProps['viewStates'];
}

/** The scales VS Code's Select Zoom Level offers. */
const SCALES: readonly ImageViewerScale[] = [10, 5, 2, 1, 0.5, 0.2, 'fit'];

const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * The active tab's image preview, which takes the keys an ask gave its tab once the image shows, or
 * the message that says why it does not. The image preview's commands act on it, the row under it and
 * the arrow keys step through the images of its folder, and an SVG file's turns into its text.
 */
export function FileTabImage({
	document,
	name,
	onOpenAsText,
	onShowCode,
	resource,
	runtime,
	tabId,
	viewStateKey,
	viewStates,
}: FileTabImageProps): ReactNode {
	const intl = useOrchbeeIntl();
	const platform = useFileOverlayHostPlatform();
	const { quickInput } = useFileOverlayHostEditor();
	const focusRequest = useFileOverlayHostFocusRequest();
	// The preview moves from image to image, and a handle is its tab's alone.
	const [held, setHeld] = useState<{
		readonly handle: ImagePreviewHandle;
		readonly tabId: string;
	} | null>(null);
	const onHandle = useMemoizedFn((handle: ImagePreviewHandle | null) => {
		setHeld(handle === null ? null : { handle, tabId });
	});
	const handle = held?.tabId === tabId ? held.handle : null;
	const takeKeys = useMemoizedFn((options: FocusOptions) => held?.handle.focus(options));
	useFileOverlayHostOfferContentFocus(tabId, handle === null ? null : takeKeys);
	useFileOverlayHostPublishImage(handle);
	const showsImage = useSyncExternalStore(
		handle?.subscribeStatus ?? subscribeToNothing,
		() => handle !== null && handle.status().image !== null,
	);
	const image = showsImage ? handle : null;
	const images = useFileTabFolderImages(resource);
	// Picture-in-picture that lays the image out anew shows it alone, the overlay's or a Panel's.
	const root = useRef<HTMLDivElement>(null);
	const overlayInPip = useFileOverlayHostContentAlone();
	const isCompact = () => codeEditorCompactness.isCompact(root.current);
	const panelInPip = useSyncExternalStore(codeEditorCompactness.subscribe, isCompact);
	const svg = fileViewKind(name) === 'svg';
	const showCode = useMemoizedFn(() => {
		onShowCode();
		focusRequest.ask();
	});
	const selectZoomLevel = async (
		shown: ImagePreviewHandle,
		context: ActionExecutionContext,
	): Promise<ActionResult<void>> => {
		const outcome = await quickInput.pick<ImageViewerScale>({
			entries: SCALES.map((scale) => ({
				id: String(scale),
				kind: 'item' as const,
				label: imageZoomText(intl, scale),
				value: scale,
			})),
			placeholder: intl.formatMessage(codeEditorMessages.imageSelectZoomLevelPlaceholder),
			signal: context.signal,
			title: intl.formatMessage(codeEditorMessages.imageSelectZoomLevel),
		});
		if (outcome.kind === 'cancelled') return CANCELLED;
		context.markCommitted();
		shown.setScale(outcome.value);
		shown.focus();
		return COMPLETED;
	};
	useFileTabImageActions({
		actualSize: zooms(image, (shown) => shown.setScale(1)),
		fit: zooms(image, (shown) => shown.setScale('fit')),
		next:
			images === null || images.position === images.count ? undefined : stepping(images.step, 1),
		previous: images === null || images.position === 1 ? undefined : stepping(images.step, -1),
		reopenAsText: svg
			? () => {
					showCode();
					return COMPLETED;
				}
			: undefined,
		selectZoomLevel: image === null ? undefined : (context) => selectZoomLevel(image, context),
		zoomIn: zooms(image, (shown) => shown.zoomIn()),
		zoomOut: zooms(image, (shown) => shown.zoomOut()),
	});
	useFileTabViews('svg', svg ? 'preview' : null, showCode);
	return (
		<div className={styles['root']} ref={root}>
			<div className={styles['preview']}>
				<runtime.ImagePreview
					document={document}
					name={name}
					onHandle={onHandle}
					onOpenAsText={onOpenAsText}
					onStep={(by) => images?.step(by)}
					platform={platform}
					viewStateKey={viewStateKey}
					viewStates={viewStates}
				/>
			</div>
			{overlayInPip || panelInPip ? null : (
				<FileTabImageToolbar
					count={images?.count ?? null}
					handle={handle}
					position={images?.position ?? 1}
					onPointerEnter={() => images?.refresh()}
				/>
			)}
		</div>
	);
}

/** A command that changes how large the shown image is; undefined without one. */
function zooms(
	image: ImagePreviewHandle | null,
	zoom: (image: ImagePreviewHandle) => void,
): (() => ActionResult<void>) | undefined {
	if (image === null) return undefined;
	return () => {
		zoom(image);
		return COMPLETED;
	};
}

/** A command that shows the next image, or the previous one. */
function stepping(step: (by: -1 | 1) => void, by: -1 | 1): () => ActionResult<void> {
	return () => {
		step(by);
		return COMPLETED;
	};
}
