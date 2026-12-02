import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';

import {
	imageZoomText,
	type ImagePreviewHandle,
	type ImageViewerScale,
	type loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { FILE_OVERLAY_IMAGE_ACTION_IDS } from '../../../../../../../../../file-overlay-actions';
import {
	useFileOverlayHostEditor,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostPlatform,
	useFileOverlayHostPublishImage,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabImageActions } from '../../hooks/useFileTabImageActions';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';
import { isSvgPath } from '../../utils/isSvgPath';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;
type ImagePreviewProps = ComponentProps<CodeEditorRuntime['ImagePreview']>;

interface FileTabImageProps {
	readonly document: ImagePreviewProps['document'];
	readonly name: string;
	readonly onOpenAsText: () => void;
	readonly runtime: CodeEditorRuntime;
	readonly tabId: string;
	readonly viewStateKey: string;
	readonly viewStates: ImagePreviewProps['viewStates'];
}

const NO_ITEMS: readonly FileTabTitleItem[] = [];

const REOPEN_AS_TEXT: readonly FileTabTitleItem[] = [
	{
		actionId: FILE_OVERLAY_IMAGE_ACTION_IDS.reopenAsText,
		icon: 'go-to-file',
		id: 'imagePreview.reopenAsText',
		input: undefined,
		label: codeEditorMessages.imageReopenAsText,
	},
];

/** The scales VS Code's Select Zoom Level offers. */
const SCALES: readonly ImageViewerScale[] = [10, 5, 2, 1, 0.5, 0.2, 'fit'];

const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * The active tab's image preview, which takes the keys an ask gave its tab once the image shows, or
 * the message that says why it does not. VS Code's image preview commands act on it, and an SVG file's
 * turns into its text.
 */
export function FileTabImage({
	document,
	name,
	onOpenAsText,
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
	const svg = isSvgPath(name);
	const openAsText = useMemoizedFn(() => {
		onOpenAsText();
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
		reopenAsText: svg
			? () => {
					openAsText();
					return COMPLETED;
				}
			: undefined,
		selectZoomLevel: image === null ? undefined : (context) => selectZoomLevel(image, context),
		zoomIn:
			image === null
				? undefined
				: () => {
						image.zoomIn();
						return COMPLETED;
					},
		zoomOut:
			image === null
				? undefined
				: () => {
						image.zoomOut();
						return COMPLETED;
					},
	});
	useFileTabTitleButtons(svg ? REOPEN_AS_TEXT : NO_ITEMS);
	return (
		<runtime.ImagePreview
			document={document}
			name={name}
			onHandle={onHandle}
			onOpenAsText={onOpenAsText}
			platform={platform}
			viewStateKey={viewStateKey}
			viewStates={viewStates}
		/>
	);
}
