import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, type RefObject } from 'react';

import { copyImage, copySelection } from '../../../markdown-clipboard';

interface MarkdownPreviewMenuTarget {
	/** The image under the pointer, or null. */
	readonly image: HTMLImageElement | null;
	/** Whether the preview has selected text to copy. */
	readonly selected: boolean;
}

interface MarkdownPreviewMenu {
	readonly copy: () => void;
	readonly copyImage: () => void;
	readonly onOpenChange: (open: boolean, details: { readonly event: Event }) => void;
	readonly open: boolean;
	/** Opens the image file under the pointer; null where there is none. */
	readonly openImage: (() => void) | null;
	/** Whether the menu opened on an image. */
	readonly overImage: boolean;
	/** Whether there is selected text to copy. */
	readonly selected: boolean;
}

/** The preview's menu, whose items are for what the pointer and the selection were on as it opened. */
export function useMarkdownPreviewMenu(
	scroller: RefObject<HTMLElement | null>,
	openImageFile: (path: string) => void,
): MarkdownPreviewMenu {
	const [open, setOpen] = useState(false);
	const [target, setTarget] = useState<MarkdownPreviewMenuTarget>({ image: null, selected: false });
	const onOpenChange = useMemoizedFn((next: boolean, details: { readonly event: Event }) => {
		setOpen(next);
		if (!next) return;
		const { target: under } = details.event;
		const selection = getSelection();
		setTarget({
			image: under instanceof HTMLImageElement ? under : null,
			selected:
				selection !== null &&
				!selection.isCollapsed &&
				scroller.current?.contains(selection.anchorNode) === true,
		});
	});
	const { image, selected } = target;
	const path = image?.dataset['imagePath'];
	return {
		copy: copySelection,
		copyImage: () => {
			if (image !== null) copyImage(image);
		},
		onOpenChange,
		open,
		openImage: path === undefined ? null : () => openImageFile(path),
		overImage: image !== null,
		selected,
	};
}
