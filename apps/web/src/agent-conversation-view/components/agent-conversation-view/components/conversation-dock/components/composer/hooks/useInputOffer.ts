import { useEffect, useState, type RefObject } from 'react';

import {
	registerSystemFileDropTarget,
	SYSTEM_FILE_DRAG,
} from '../../../../../../../../pointer-drag';
import type {
	AgentConversationViewPorts,
	ConversationInputBox,
} from '../../../../../../../agent-conversation-view-ports';

interface InputOfferOptions extends Omit<ConversationInputBox, 'showDrop'> {
	/** Adds files dropped from outside, which the browser takes back once the drop's event ends. */
	readonly addDropped: (files: readonly File[]) => void;
	/** Where files from outside drop into the box. */
	readonly area: RefObject<HTMLElement | null>;
	readonly offerInput: AgentConversationViewPorts['offerInput'];
	readonly takesText: boolean;
}

/**
 * Opens the input box, while it takes text, to what the person brings from elsewhere: files from
 * outside, dropped anywhere on the view, and what the application around the view adds to the next
 * message. Answers whether what is dragged over the view would go into the box, which shows it.
 */
export function useInputOffer({
	addDropped,
	addFiles,
	addText,
	area,
	offerInput,
	takesText,
}: InputOfferOptions): boolean {
	const [dragging, setDragging] = useState(false);
	useEffect(() => {
		if (!takesText || offerInput === undefined) return undefined;
		const withdraw = offerInput({ addFiles, addText, showDrop: setDragging });
		return () => {
			withdraw();
			setDragging(false);
		};
	}, [addFiles, addText, offerInput, takesText]);
	useEffect(() => {
		const element = area.current;
		if (!takesText || element === null) return undefined;
		const unregister = registerSystemFileDropTarget(element, {
			drop: (drag) => {
				setDragging(false);
				const files = SYSTEM_FILE_DRAG.read(drag)?.transfer?.files;
				if (files !== undefined && files.length > 0) addDropped([...files]);
			},
			leave: () => setDragging(false),
			over: () => {
				setDragging(true);
				return true;
			},
		});
		return () => {
			unregister();
			setDragging(false);
		};
	}, [addDropped, area, takesText]);
	return dragging;
}
