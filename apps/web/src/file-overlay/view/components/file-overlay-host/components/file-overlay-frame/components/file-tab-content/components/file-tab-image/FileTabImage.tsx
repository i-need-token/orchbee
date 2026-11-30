import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, type ComponentProps, type ReactNode } from 'react';

import type { ImagePreviewHandle, loadCodeEditor } from '../../../../../../../../../../code-editor';
import {
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostPlatform,
} from '../../../../../../contexts/file-overlay-host-store';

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

/**
 * The active tab's image preview, which takes the keys an ask gave its tab once the image shows, or
 * the message that says why it does not.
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
	const platform = useFileOverlayHostPlatform();
	// The preview moves from image to image, and a handle is its tab's alone.
	const [held, setHeld] = useState<{
		readonly handle: ImagePreviewHandle;
		readonly tabId: string;
	} | null>(null);
	const onHandle = useMemoizedFn((handle: ImagePreviewHandle | null) => {
		setHeld(handle === null ? null : { handle, tabId });
	});
	const takeKeys = useMemoizedFn(() => held?.handle.focus());
	useFileOverlayHostOfferContentFocus(tabId, held?.tabId === tabId ? takeKeys : null);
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
