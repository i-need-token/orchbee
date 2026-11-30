import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, type ReactNode } from 'react';

import { fileTabPath, splitFileTabPath, type FileOverlayState } from '../../../../../model';
import type { FileSaveQuestionProps } from '../../../../file-overlay-contract';
import { FileSaveQuestion } from '../../../file-save-question/FileSaveQuestion';
import {
	useFileOverlayHostDispatch,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostReadState,
	useFileOverlayHostReturnFocus,
	useFileOverlayHostStore,
} from '../../contexts/file-overlay-host-store';

type PendingClose = NonNullable<FileOverlayState['tabs']['pendingClose']>;

/** The question one waiting close asks: about its unsaved tabs, each by its file's name. */
interface FileOverlaySaveQuestion {
	readonly files: FileSaveQuestionProps['files'];
	readonly pendingClose: PendingClose;
}

function askedAbout(state: FileOverlayState, pendingClose: PendingClose): FileOverlaySaveQuestion {
	const files = state.tabs.tabs
		.filter((tab) => tab.unsaved && pendingClose.ids.includes(tab.id))
		.map((tab) => ({ id: tab.id, name: splitFileTabPath(fileTabPath(tab.input)).name }));
	return { files, pendingClose };
}

/**
 * VS Code's save question for a close that takes tabs with unsaved edits; Esc cancels, keeping every
 * tab. As the question closes, the active tab takes the keys while the overlay still shows; once the
 * overlay has closed they go back where they came from.
 */
export function FileOverlayCloseDialog(): ReactNode {
	const dispatch = useFileOverlayHostDispatch();
	const focusRequest = useFileOverlayHostFocusRequest();
	const readState = useFileOverlayHostReadState();
	const returnFocus = useFileOverlayHostReturnFocus();
	const pendingClose = useFileOverlayHostStore((state) => state.tabs.pendingClose);
	const deciding = pendingClose?.phase === 'deciding';
	// The question keeps its words while it fades out after the person answered it.
	const [question, setQuestion] = useState<FileOverlaySaveQuestion | null>(null);
	if (deciding && pendingClose !== question?.pendingClose) {
		setQuestion(askedAbout(readState(), pendingClose));
	}
	const giveFocus = useMemoizedFn((): false => {
		if (readState().mode.kind === 'closed') returnFocus();
		else focusRequest.ask();
		return false;
	});
	return (
		<FileSaveQuestion
			files={question?.files ?? []}
			finalFocus={giveFocus}
			onDecide={(decision) => dispatch({ decision, type: 'close-decided' })}
			open={deciding}
		/>
	);
}
