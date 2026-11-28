import {
	createContext,
	createElement,
	useContext,
	useLayoutEffect,
	useState,
	type ReactNode,
} from 'react';
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';

import type { FileOverlayTitleButton } from '../../../../../file-overlay-contract';

interface FileOverlayFrameState {
	/**
	 * The title buttons the active tab's content adds for its kind of tab, in its order, as VS Code's
	 * editors add theirs to the editor title, such as a multi-diff's Collapse All Diffs. They load
	 * with the content, so the Workbench's title menu does not carry them.
	 */
	readonly contentButtons: readonly FileOverlayTitleButton[];
}

const NO_BUTTONS: readonly FileOverlayTitleButton[] = [];

const FileOverlayFrameStoreContext = createContext<StoreApi<FileOverlayFrameState> | null>(null);

/** Gives the frame's tab row and content one store for what the content adds to the row. */
export function FileOverlayFrameStoreProvider({
	children,
}: {
	readonly children: ReactNode;
}): ReactNode {
	const [store] = useState(() =>
		createStore<FileOverlayFrameState>(() => ({ contentButtons: NO_BUTTONS })),
	);
	return createElement(FileOverlayFrameStoreContext.Provider, { value: store }, children);
}

function useFileOverlayFrameStoreApi(): StoreApi<FileOverlayFrameState> {
	const store = useContext(FileOverlayFrameStoreContext);
	if (store === null) throw new Error('The file overlay frame is read outside its store provider.');
	return store;
}

/** Selects what a component renders from the frame's state. */
export function useFileOverlayFrameStore<Selected>(
	selector: (state: FileOverlayFrameState) => Selected,
): Selected {
	return useStore(useFileOverlayFrameStoreApi(), selector);
}

/** Shows `buttons` at the tab row's end while the calling content is mounted. */
export function useFileOverlayFrameContentButtons(
	buttons: readonly FileOverlayTitleButton[],
): void {
	const store = useFileOverlayFrameStoreApi();
	useLayoutEffect(() => {
		store.setState({ contentButtons: buttons });
		return () => store.setState({ contentButtons: NO_BUTTONS });
	}, [buttons, store]);
}
