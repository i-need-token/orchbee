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

import type { FileView } from '../../../../../../file-previews';
import type {
	FileOverlayTitleButton,
	FileOverlayTitleMenuEntry,
} from '../../../../../file-overlay-contract';

interface FileOverlayFrameButtons {
	readonly buttons: readonly FileOverlayTitleButton[];
	/** VS Code's order in the editor title's `navigation` group. */
	readonly order: number;
}

interface FileOverlayFrameMenu {
	/** VS Code's name for the group, such as `1_diff`, whose order the groups stand in. */
	readonly group: string;
	/** Reads the group's items as More Actions opens. */
	readonly items: () => readonly FileOverlayTitleMenuEntry[];
}

/** The preview and the code of the active tab's file, one of which shows. */
interface FileOverlayFrameViews {
	readonly shown: FileView;
	/** Shows the other one. */
	readonly toggle: () => void;
}

interface FileOverlayFrameState {
	/**
	 * The title buttons the active tab's content adds for its kind of tab, as VS Code's editors add
	 * theirs to the editor title, such as a multi-diff's Collapse All Diffs, in VS Code's order. They
	 * load with the content, so the Workbench's title menu does not carry them.
	 */
	readonly contentButtons: readonly FileOverlayFrameButtons[];
	/** The groups the content adds to More Actions, in VS Code's order. */
	readonly contentMenus: readonly FileOverlayFrameMenu[];
	/** Null while the active tab's content shows one way. */
	readonly contentViews: FileOverlayFrameViews | null;
}

const FileOverlayFrameStoreContext = createContext<StoreApi<FileOverlayFrameState> | null>(null);

/** Gives the frame's tab row and content one store for what the content adds to the row. */
export function FileOverlayFrameStoreProvider({
	children,
}: {
	readonly children: ReactNode;
}): ReactNode {
	const [store] = useState(() =>
		createStore<FileOverlayFrameState>(() => ({
			contentButtons: [],
			contentMenus: [],
			contentViews: null,
		})),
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

/** Shows `buttons` at the tab row's end, by `order`, while the calling content is mounted. */
export function useFileOverlayFrameContentButtons(
	buttons: readonly FileOverlayTitleButton[],
	order: number,
): void {
	const store = useFileOverlayFrameStoreApi();
	useLayoutEffect(() => {
		const added: FileOverlayFrameButtons = { buttons, order };
		store.setState(({ contentButtons }) => ({
			contentButtons: [...contentButtons, added].sort((one, other) => one.order - other.order),
		}));
		return () =>
			store.setState(({ contentButtons }) => ({
				contentButtons: contentButtons.filter((each) => each !== added),
			}));
	}, [buttons, order, store]);
}

/** Shows `items` as VS Code's `group`, first in More Actions while the calling content is mounted. */
export function useFileOverlayFrameContentMenu(
	items: () => readonly FileOverlayTitleMenuEntry[],
	group: string,
): void {
	const store = useFileOverlayFrameStoreApi();
	useLayoutEffect(() => {
		const added: FileOverlayFrameMenu = { group, items };
		store.setState(({ contentMenus }) => ({
			contentMenus: [...contentMenus, added].sort((one, other) =>
				one.group < other.group ? -1 : Number(one.group > other.group),
			),
		}));
		return () =>
			store.setState(({ contentMenus }) => ({
				contentMenus: contentMenus.filter((each) => each !== added),
			}));
	}, [group, items, store]);
}

/**
 * Says at the tab row's end which of its two views the calling content is, with the way to the other,
 * while it is mounted; null for content that shows one way.
 */
export function useFileOverlayFrameContentViews(shown: FileView | null, toggle: () => void): void {
	const store = useFileOverlayFrameStoreApi();
	useLayoutEffect(() => {
		if (shown === null) return undefined;
		const views: FileOverlayFrameViews = { shown, toggle };
		store.setState({ contentViews: views });
		return () =>
			store.setState(({ contentViews }) =>
				contentViews === views ? { contentViews: null } : { contentViews },
			);
	}, [shown, store, toggle]);
}
