import type { ActionScope } from '@orchbee/actions';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import {
	createContext,
	createElement,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useState,
	useSyncExternalStore,
	type ReactNode,
} from 'react';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useStore } from 'zustand';

import type {
	CodeEditorSearchSeed,
	CodeEditorTextHandle,
	ImagePreviewHandle,
} from '../../../../../code-editor';
import type { FileChangeSide } from '../../../../file-tab-inputs';
import {
	isFileTabInRow,
	type FileOverlayDiffView,
	type FileOverlayEvent,
	type FileOverlayState,
	type FileTab,
} from '../../../../model';
import type { FileOverlayStore, FileTabContents, FileTabShown } from '../../../../workspace-stores';
import type {
	FileOverlayBlamedEditor,
	FileOverlayBreadcrumbs,
	FileOverlayChanges,
	FileOverlayCommands,
	FileOverlayEditorHost,
	FileOverlayGitDecorations,
	FileOverlayListFolderImages,
	FileOverlayRenderBlame,
	FileOverlayRenderGitGraph,
	FileOverlayReplacePreviews,
	FileOverlayShortcutLabels,
} from '../../../file-overlay-contract';
import type {
	FileOverlayBreadcrumbsRequest,
	FileOverlayFocusRequest,
} from '../hooks/useFileOverlayFocusRequest';
import { FileTabPageStands } from '../model/FileTabPageStands';

interface FileOverlayHostValue {
	readonly breadcrumbs: FileOverlayBreadcrumbs;
	readonly breadcrumbsRequest: FileOverlayBreadcrumbsRequest;
	readonly changeDiffView: (change: Partial<FileOverlayDiffView>) => void;
	readonly changes: FileOverlayChanges | null;
	readonly commands: FileOverlayCommands;
	readonly contents: FileTabContents | null;
	readonly contentFocus: FileTabContentFocus;
	readonly diffView: FileOverlayDiffView;
	readonly dispatch: (event: FileOverlayEvent) => void;
	readonly editor: FileOverlayEditorHost;
	readonly focusRequest: FileOverlayFocusRequest;
	readonly focusTerminal: () => void;
	readonly gitDecorations: FileOverlayGitDecorations | null;
	readonly image: FileOverlayImageSlot;
	readonly listFolderImages: FileOverlayListFolderImages;
	readonly pageStands: FileTabPageStands;
	readonly platform: KeyboardShortcutPlatform;
	readonly renderBlame: FileOverlayRenderBlame | null;
	readonly renderGitGraph: FileOverlayRenderGitGraph | null;
	readonly replacePreviews: FileOverlayReplacePreviews | null;
	readonly returnFocus: () => void;
	readonly shortcutLabels: FileOverlayShortcutLabels;
	readonly store: FileOverlayStore;
	readonly textEditor: FileOverlayTextEditorSlot;
	readonly workspaceId: string;
}

/** What Find in Files seeds its search from: a text editor, or one of several. */
type FileOverlaySeedEditor = Pick<CodeEditorTextHandle, 'searchSeed'>;

/** What a view publishes of its text editor. */
interface PublishedTextEditor {
	/** The editor the info row shows, a diff's right side, in a multi-diff the active file's. */
	readonly main: CodeEditorTextHandle | null;
	/** The version of a file that editor shows; null for a text that is none. */
	readonly side: FileChangeSide | null;
	/** The whole editor, which Find in Files seeds its search from. */
	readonly whole: FileOverlaySeedEditor | null;
}

const NO_TEXT_EDITOR: PublishedTextEditor = { main: null, side: null, whole: null };

/** A tab's text editor, which its view publishes: the active tab's, or a Panel's view's own. */
export interface FileOverlayTextEditorSlot {
	/** The editor the info row shows as blame reads it; null where it shows no version of a file. */
	readonly blamed: () => FileOverlayBlamedEditor | null;
	/** The editor the info row shows. */
	readonly get: () => CodeEditorTextHandle | null;
	/**
	 * The same seed while the whole editor has the keys, or had them before Action search or a menu
	 * took them; null otherwise.
	 */
	readonly heldSearchSeed: () => CodeEditorSearchSeed | null;
	/** Publishes the editors until the returned call, which takes back none published since. */
	readonly publish: (editor: PublishedTextEditor) => () => void;
	/**
	 * Publishes whether the whole editor holds the keys, until the returned call, which takes back
	 * none published since.
	 */
	readonly publishKeys: (holdsKeys: () => boolean) => () => void;
	/** What Find in Files seeds its search from in the whole editor, a diff's side with the keys. */
	readonly searchSeed: () => CodeEditorSearchSeed | null;
	readonly subscribe: (listener: () => void) => () => void;
}

export function createFileOverlayTextEditorSlot(): FileOverlayTextEditorSlot {
	let blamed: FileOverlayBlamedEditor | null = null;
	let published = NO_TEXT_EDITOR;
	let holdsKeys: (() => boolean) | null = null;
	const listeners = new Set<() => void>();
	const set = (editor: PublishedTextEditor): void => {
		const before = published;
		const { main, side } = editor;
		published = editor;
		if (main === before.main && side === before.side) return;
		blamed = main === null || side === null ? null : { handle: main, side };
		for (const listener of listeners) listener();
	};
	return {
		blamed: () => blamed,
		get: () => published.main,
		heldSearchSeed: () => (holdsKeys?.() === true ? (published.whole?.searchSeed() ?? null) : null),
		publish: (editor) => {
			set(editor);
			return () => {
				if (published === editor) set(NO_TEXT_EDITOR);
			};
		},
		publishKeys: (keys) => {
			holdsKeys = keys;
			return () => {
				if (holdsKeys === keys) holdsKeys = null;
			};
		},
		searchSeed: () => published.whole?.searchSeed() ?? null,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}

/** A tab's image preview, which its view publishes: the active tab's, or a Panel's view's own. */
interface FileOverlayImageSlot {
	readonly get: () => ImagePreviewHandle | null;
	/** Publishes the preview until the returned call, which takes back none published since. */
	readonly publish: (handle: ImagePreviewHandle) => () => void;
	readonly subscribe: (listener: () => void) => () => void;
}

function createFileOverlayImageSlot(): FileOverlayImageSlot {
	let published: ImagePreviewHandle | null = null;
	const listeners = new Set<() => void>();
	const set = (handle: ImagePreviewHandle | null): void => {
		published = handle;
		for (const listener of listeners) listener();
	};
	return {
		get: () => published,
		publish: (handle) => {
			set(handle);
			return () => {
				if (published === handle) set(null);
			};
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}

/** How long the keys wait for a tab that does not show yet, at the most. */
const HOLDER_WAIT_MILLISECONDS = 5000;

/**
 * How an ask for the keys reaches the active tab's content, as VS Code focuses the editor it opens:
 * the tab holds the keys until its content can take them, and keeps them if the person moved them
 * on meanwhile or the ask no longer stands. Keys that a pointer's press asked for show no focus
 * ring, which the page would draw where the person typed before the press, and those a key asked for
 * show one. Each content that shows, the frame's and every Panel's, offers for its own tab.
 */
interface FileTabContentFocus {
	/**
	 * Gives `holder`, the tab `tabId` names, the keys, which its content then takes while `stands`,
	 * the condition of the ask that handed them, still holds. A holder that cannot take them yet, as
	 * in a layout that shows once its terminals are drawn, gets them as soon as it can, unless
	 * something else takes them first. Meanwhile they wait around it, so that neither what had them
	 * before nor Search, as it closes, acts as if the person had gone back there.
	 */
	readonly hand: (tabId: string, holder: HTMLElement, stands?: () => boolean) => void;
	/** Whether `holder` is taking the focus from an ask right now, not from the person. */
	readonly isHanding: (holder: HTMLElement | null) => boolean;
	/** The content shown for `tabId` takes the keys by `take`, until the returned call withdraws it. */
	readonly offer: (tabId: string, take: (options: FocusOptions) => void) => () => void;
	/** Tells by the presses in `target` how the person asks for the keys, until the returned call. */
	readonly watch: (target: EventTarget) => () => void;
}

/** The keys on their way to the content of the tab `tabId`, which `holder` has until then. */
interface FileTabHandedKeys {
	readonly holder: HTMLElement;
	readonly options: FocusOptions;
	readonly stands: (() => boolean) | undefined;
	readonly tabId: string;
}

/** Gives the keys to the nearest element around `holder` that can take them, if there is one. */
function focusAround(holder: HTMLElement): void {
	for (let around = holder.parentElement; around !== null; around = around.parentElement) {
		around.focus({ preventScroll: true });
		if (holder.ownerDocument.activeElement === around) return;
	}
}

function createFileTabContentFocus(): FileTabContentFocus {
	/** Whether the person's last press was a key's rather than a pointer's; null before either. */
	let keyed: boolean | null = null;
	let handed: FileTabHandedKeys | null = null;
	let handing: HTMLElement | null = null;
	/** The frame that tries again to give a holder the keys; null while none waits for them. */
	let waiting: number | null = null;
	const offered = new Map<string, { readonly take: (options: FocusOptions) => void }>();
	const settle = (): void => {
		const offer = handed === null ? undefined : offered.get(handed.tabId);
		if (handed === null || offer === undefined) return;
		const { holder, options, stands } = handed;
		handed = null;
		if (holder.ownerDocument.activeElement === holder && stands?.() !== false) offer.take(options);
	};
	const stopWaiting = (): void => {
		if (waiting !== null) cancelAnimationFrame(waiting);
		waiting = null;
	};
	/** Gives the holder the keys; whether it took them, as one out of sight or inert does not. */
	const give = (keys: FileTabHandedKeys): boolean => {
		const { holder, options } = keys;
		handing = holder;
		holder.focus({ ...options, preventScroll: true });
		handing = null;
		if (holder.ownerDocument.activeElement !== holder) return false;
		handed = keys;
		settle();
		return true;
	};
	const onKey = (): void => {
		keyed = true;
	};
	const onPointer = (): void => {
		keyed = false;
	};
	return {
		hand: (tabId, holder, stands) => {
			const options: FocusOptions = keyed === null ? {} : { focusVisible: keyed };
			const keys: FileTabHandedKeys = { holder, options, stands, tabId };
			stopWaiting();
			handed = null;
			if (give(keys)) return;
			focusAround(holder);
			const { ownerDocument } = holder;
			const place = ownerDocument.activeElement;
			const end = performance.now() + HOLDER_WAIT_MILLISECONDS;
			const tryAgain = (): void => {
				waiting = null;
				const ended = performance.now() > end || !holder.isConnected || stands?.() === false;
				if (ended || ownerDocument.activeElement !== place || give(keys)) return;
				waiting = requestAnimationFrame(tryAgain);
			};
			waiting = requestAnimationFrame(tryAgain);
		},
		isHanding: (holder) => holder !== null && holder === handing,
		offer: (tabId, take) => {
			const offer = { take };
			offered.set(tabId, offer);
			settle();
			return () => {
				if (offered.get(tabId) === offer) offered.delete(tabId);
			};
		},
		watch: (target) => {
			target.addEventListener('keydown', onKey, true);
			target.addEventListener('pointerdown', onPointer, true);
			return () => {
				target.removeEventListener('keydown', onKey, true);
				target.removeEventListener('pointerdown', onPointer, true);
				stopWaiting();
			};
		},
	};
}

const FileOverlayHostContext = createContext<FileOverlayHostValue | null>(null);

interface FileOverlayHostViewPart {
	readonly active: boolean;
	/** Whether the content below is the overlay's own row's rather than a Panel's view. */
	readonly row: boolean;
}

/**
 * Whether the content below acts for the active tab: the overlay's own does, and of the views that
 * Panels show, the one of the active tab. Only that one takes the keys the Workbench asks for and
 * publishes its editor, which the overlay's commands then act on; an ask for the overlay's own row
 * goes to the row's content whichever acts.
 */
const FileOverlayHostViewContext = createContext<FileOverlayHostViewPart>({
	active: true,
	row: true,
});

/**
 * A view of the tabs: one that a Panel shows, acting for the active tab while it shows that one, or
 * for `row` the overlay's own row's, acting while no Panel's tab is the active one.
 */
export function FileOverlayHostView({
	active,
	children,
	row = false,
}: {
	readonly active: boolean;
	readonly children: ReactNode;
	readonly row?: boolean;
}): ReactNode {
	const value = useMemo(() => ({ active, row }), [active, row]);
	return createElement(FileOverlayHostViewContext.Provider, { value }, children);
}

/**
 * Below it, a content registers and runs its Actions in `scope`, as a Panel's view keeps its own apart
 * from every other view's and from those of the overlay's frame, which the Workbench's scope holds.
 */
export function FileOverlayHostActionScope({
	children,
	scope,
}: {
	readonly children: ReactNode;
	readonly scope: ActionScope;
}): ReactNode {
	const parent = useFileOverlayHostValue();
	const value = useMemo(
		() => ({ ...parent, editor: { ...parent.editor, actionScope: scope } }),
		[parent, scope],
	);
	return createElement(FileOverlayHostContext.Provider, { value }, children);
}

/** What a Panel's view shows of its own tab, whether or not that tab acts. */
interface FileOverlayHostViewTabValue {
	readonly image: FileOverlayImageSlot;
	readonly tabId: string;
	readonly textEditor: FileOverlayTextEditorSlot;
}

const FileOverlayHostViewTabContext = createContext<FileOverlayHostViewTabValue | null>(null);

/**
 * Below it, the content of the tab `tabId` that a Panel's view shows publishes its editor and image
 * preview to that view as well, whether or not it acts for the active tab, and the info row below
 * shows them with that tab's file, as the overlay's frame shows the active tab's.
 */
export function FileOverlayHostViewTab({
	children,
	tabId,
}: {
	readonly children: ReactNode;
	readonly tabId: string;
}): ReactNode {
	const [image] = useState(createFileOverlayImageSlot);
	const [textEditor] = useState(createFileOverlayTextEditorSlot);
	const value = useMemo(() => ({ image, tabId, textEditor }), [image, tabId, textEditor]);
	return createElement(FileOverlayHostViewTabContext.Provider, { value }, children);
}

/** Within the overlay's own row, the Workspace's whole overlay, whose active tab is the one that acts. */
const FileOverlayHostWholeContext = createContext<FileOverlayStore | null>(null);

/**
 * The overlay's own row where Panels show the Workspace's files: the components below read `store`,
 * the views this window alone holds, while the Workspace's whole overlay decides which tab acts.
 */
export function FileOverlayHostRow({
	children,
	store,
}: {
	readonly children: ReactNode;
	readonly store: FileOverlayStore;
}): ReactNode {
	const parent = useFileOverlayHostValue();
	const value = useMemo(() => ({ ...parent, store }), [parent, store]);
	return createElement(
		FileOverlayHostContext.Provider,
		{ value },
		createElement(FileOverlayHostWholeContext.Provider, { value: parent.store }, children),
	);
}

/**
 * Whether the overlay's own row acts for the Workspace's overlay `store`: unless the active tab is one
 * a Panel shows or a docked row holds, whose view then takes the asks for the keys while the row and
 * its layer leave them.
 */
export function useFileOverlayRowActs(store: FileOverlayStore): boolean {
	return useStore(store.state, ({ tabs }) => {
		const active = tabs.tabs.find((tab) => tab.id === tabs.activeId);
		return active === undefined || isFileTabInRow(active);
	});
}

/** The tab the overlay's own row shows while it shows; null while it is closed or empty. */
export function useFileOverlayRowShownTab(row: FileOverlayStore): string | null {
	return useStore(row.state, (state) =>
		state.mode.kind === 'closed' ? null : state.tabs.activeId,
	);
}

/** What the overlay's own row shows, and whether it acts; null outside such a row. */
interface FileOverlayHostRowView {
	/** Whether the row's tab is the one that acts, rather than one a Panel shows. */
	readonly acting: boolean;
	/** The row's tab in front; null without one. */
	readonly tabId: string | null;
}

const subscribeToNothing = (): (() => void) => () => undefined;

/** The tab the overlay's own row shows, and whether it acts; null outside such a row. */
export function useFileOverlayHostRowView(): FileOverlayHostRowView | null {
	const whole = useContext(FileOverlayHostWholeContext);
	const tabId = useFileOverlayHostStore((state) => state.tabs.activeId);
	const readActing = useMemoizedFn(() => whole?.state.getState().tabs.activeId ?? null);
	const acting = useSyncExternalStore(whole?.state.subscribe ?? subscribeToNothing, readActing);
	return useMemo(
		() => (whole === null ? null : { acting: acting === tabId, tabId }),
		[acting, tabId, whole],
	);
}

/**
 * Lets the tab the overlay's own row shows act, as the keys come to the row; nothing outside such a
 * row. It takes the tab that shows as it is called: a tab that opens is given the keys before the row
 * has rendered with it, and the one the row rendered last would come back to the front.
 */
export function useFileOverlayHostRowTakesAction(): () => void {
	const whole = useContext(FileOverlayHostWholeContext);
	const { dispatch, store } = useFileOverlayHostValue();
	return useMemoizedFn(() => {
		const { activeId } = store.state.getState().tabs;
		if (whole === null || activeId === null) return;
		if (whole.state.getState().tabs.activeId === activeId) return;
		dispatch({ id: activeId, type: 'tab-activated' });
	});
}

/** An ask nobody makes, for a view that does not act for the active tab. */
const NO_FOCUS_REQUEST: FileOverlayFocusRequest = {
	ask: () => undefined,
	askRow: () => undefined,
	count: 0,
	row: false,
	stands: () => false,
	take: () => false,
};

interface FileOverlayHostStoreProviderProps extends Omit<
	FileOverlayHostValue,
	'contentFocus' | 'image' | 'pageStands'
> {
	readonly children: ReactNode;
}

/**
 * Gives the overlay's components the shown Workspace's overlay, the one way to change it, the
 * Actions its controls run, and what they need of the Workbench around them.
 */
export function FileOverlayHostStoreProvider({
	breadcrumbs,
	breadcrumbsRequest,
	changeDiffView,
	changes,
	children,
	commands,
	contents,
	diffView,
	dispatch,
	editor,
	focusRequest,
	focusTerminal,
	gitDecorations,
	listFolderImages,
	platform,
	renderBlame,
	renderGitGraph,
	replacePreviews,
	returnFocus,
	shortcutLabels,
	store,
	textEditor,
	workspaceId,
}: FileOverlayHostStoreProviderProps): ReactNode {
	const [contentFocus] = useState(createFileTabContentFocus);
	const [image] = useState(createFileOverlayImageSlot);
	const [pageStands] = useState(() => new FileTabPageStands());
	useEffect(() => contentFocus.watch(document), [contentFocus]);
	const value = useMemo(
		() => ({
			breadcrumbs,
			breadcrumbsRequest,
			changeDiffView,
			changes,
			commands,
			contentFocus,
			contents,
			diffView,
			dispatch,
			editor,
			focusRequest,
			focusTerminal,
			gitDecorations,
			image,
			listFolderImages,
			pageStands,
			platform,
			renderBlame,
			renderGitGraph,
			replacePreviews,
			returnFocus,
			shortcutLabels,
			store,
			textEditor,
			workspaceId,
		}),
		[
			breadcrumbs,
			breadcrumbsRequest,
			changeDiffView,
			changes,
			commands,
			contentFocus,
			contents,
			diffView,
			dispatch,
			editor,
			focusRequest,
			focusTerminal,
			gitDecorations,
			image,
			listFolderImages,
			pageStands,
			platform,
			renderBlame,
			renderGitGraph,
			replacePreviews,
			returnFocus,
			shortcutLabels,
			store,
			textEditor,
			workspaceId,
		],
	);
	return createElement(FileOverlayHostContext.Provider, { value }, children);
}

function useFileOverlayHostValue(): FileOverlayHostValue {
	const value = useContext(FileOverlayHostContext);
	if (value === null) throw new Error('The file overlay is read outside its store provider.');
	return value;
}

/** Selects what a component renders from the shown overlay's state. */
export function useFileOverlayHostStore<Selected>(
	selector: (state: FileOverlayState) => Selected,
): Selected {
	return useStore(useFileOverlayHostValue().store.state, selector);
}

/**
 * Whether picture-in-picture shows the content below, small and out of reach: the overlay's own
 * while it is shrunk, a Panel's view never, whatever the overlay does.
 */
export function useFileOverlayHostContentInPip(): boolean {
	const inPanel = useContext(FileOverlayHostViewTabContext) !== null;
	const pip = useFileOverlayHostStore((state) => state.mode.kind === 'pip');
	return pip && !inPanel;
}

const FileOverlayHostContentAloneContext = createContext(false);

/** Tells the content below whether picture-in-picture lays it out anew at its own size. */
export function FileOverlayHostContentAlone({
	alone,
	children,
}: {
	readonly alone: boolean;
	readonly children: ReactNode;
}): ReactNode {
	return createElement(FileOverlayHostContentAloneContext.Provider, { value: alone }, children);
}

/**
 * Whether picture-in-picture lays the content below out anew at its own size, where it shows alone,
 * without what frames it or stands beside it: the frame of an overlay without Areas while it is
 * shrunk. A floating window shows a picture of its content instead, which keeps its size and all of
 * its parts, so that nothing lays out as the window shrinks or grows.
 */
export function useFileOverlayHostContentAlone(): boolean {
	return useContext(FileOverlayHostContentAloneContext);
}

/**
 * Reads the shown overlay's state as it is now, for a handler that runs after the render that set it
 * up, as when the overlay goes away around it.
 */
export function useFileOverlayHostReadState(): () => FileOverlayState {
	return useFileOverlayHostValue().store.state.getState;
}

/** Applies an event to the shown overlay and runs the effects it returns. */
export function useFileOverlayHostDispatch(): (event: FileOverlayEvent) => void {
	return useFileOverlayHostValue().dispatch;
}

/** What breadcrumbs need of the Workbench, and whether they show. */
export function useFileOverlayHostBreadcrumbs(): FileOverlayBreadcrumbs {
	return useFileOverlayHostValue().breadcrumbs;
}

/** Reads the images beside the one the active tab shows. */
export function useFileOverlayHostListFolderImages(): FileOverlayListFolderImages {
	return useFileOverlayHostValue().listFolderImages;
}

/** Where the pages of HTML files, PDF files and videos stand as their tabs show. */
export function useFileOverlayHostPageStands(): FileTabPageStands {
	return useFileOverlayHostValue().pageStands;
}

/** The Workbench's asks to give the active tab's breadcrumbs the keys. */
export function useFileOverlayHostBreadcrumbsRequest(): FileOverlayBreadcrumbsRequest {
	return useFileOverlayHostValue().breadcrumbsRequest;
}

/** The content behind the shown Workspace's tabs; null where no file session serves it. */
export function useFileOverlayHostContents(): FileTabContents | null {
	return useFileOverlayHostValue().contents;
}

/** Source Control's changes in the shown Workspace; null until the File Bar's chunk serves them. */
export function useFileOverlayHostChanges(): FileOverlayChanges | null {
	return useFileOverlayHostValue().changes;
}

/** Git's decorations of files; null until the File Bar's chunk serves them. */
export function useFileOverlayHostGitDecorations(): FileOverlayGitDecorations | null {
	return useFileOverlayHostValue().gitDecorations;
}

/** How diffs show. */
export function useFileOverlayHostDiffView(): FileOverlayDiffView {
	return useFileOverlayHostValue().diffView;
}

/** Changes how diffs show, for every one of them, and keeps it. */
export function useFileOverlayHostChangeDiffView(): (change: Partial<FileOverlayDiffView>) => void {
	return useFileOverlayHostValue().changeDiffView;
}

/** The Search view's replacements, which a replace preview shows; null without the File Bar's. */
export function useFileOverlayHostReplacePreviews(): FileOverlayReplacePreviews | null {
	return useFileOverlayHostValue().replacePreviews;
}

/** Git's blame, which the info row starts with; null until the File Bar serves a session. */
export function useFileOverlayHostRenderBlame(): FileOverlayHostValue['renderBlame'] {
	return useFileOverlayHostValue().renderBlame;
}

/** The graphs of repositories that tabs show; null until the File Bar serves a session. */
export function useFileOverlayHostRenderGitGraph(): FileOverlayHostValue['renderGitGraph'] {
	return useFileOverlayHostValue().renderGitGraph;
}

/** The shown Workspace, which the overlay's open Action names. */
export function useFileOverlayHostWorkspaceId(): string {
	return useFileOverlayHostValue().workspaceId;
}

/** What the text editor needs of the Workbench around the overlay. */
export function useFileOverlayHostEditor(): FileOverlayEditorHost {
	return useFileOverlayHostValue().editor;
}

/** The Actions the overlay's controls run, each as a press of that control. */
export function useFileOverlayHostCommands(): FileOverlayCommands {
	return useFileOverlayHostValue().commands;
}

/** The Workbench's asks to give the active tab the keys, or the overlay's own row those for it. */
export function useFileOverlayHostFocusRequest(): FileOverlayFocusRequest {
	const { focusRequest } = useFileOverlayHostValue();
	const view = useContext(FileOverlayHostViewContext);
	return (focusRequest.row ? view.row : view.active) ? focusRequest : NO_FOCUS_REQUEST;
}

/**
 * Asks for the overlay's own row from inside it, whichever tab is active, as restoring
 * picture-in-picture gives the row's tab the keys where a Panel's tab was the active one.
 */
export function useFileOverlayHostAskRow(): () => void {
	return useFileOverlayHostValue().focusRequest.askRow;
}

/** Hands the keys an ask gave the active tab on to its content once that can take them. */
export function useFileOverlayHostHandContentFocus(): FileTabContentFocus['hand'] {
	return useFileOverlayHostValue().contentFocus.hand;
}

/** Tells the focus an ask gives a tab, on its way to the tab's content, from the person's own. */
export function useFileOverlayHostIsHandingContentFocus(): FileTabContentFocus['isHanding'] {
	return useFileOverlayHostValue().contentFocus.isHanding;
}

/**
 * Lets the content shown for `tabId` take the keys an ask handed it, by `take`, which focuses with
 * the options it is given; null while it cannot, as while its file loads.
 */
export function useFileOverlayHostOfferContentFocus(
	tabId: string,
	take: ((options: FocusOptions) => void) | null,
): void {
	const { contentFocus } = useFileOverlayHostValue();
	useLayoutEffect(
		() => (take === null ? undefined : contentFocus.offer(tabId, take)),
		[contentFocus, tabId, take],
	);
}

/** Gives the keys to the current terminal. */
export function useFileOverlayHostFocusTerminal(): () => void {
	return useFileOverlayHostValue().focusTerminal;
}

/** The platform whose pointer and key conventions the overlay follows. */
export function useFileOverlayHostPlatform(): KeyboardShortcutPlatform {
	return useFileOverlayHostValue().platform;
}

/**
 * Gives the keys back as the overlay closes with them: to the control that last brought it up while
 * that control shows, else to the current terminal.
 */
export function useFileOverlayHostReturnFocus(): () => void {
	return useFileOverlayHostValue().returnFocus;
}

/** The keys bound to the overlay's Actions, for the controls' tooltips. */
export function useFileOverlayHostShortcutLabels(): FileOverlayShortcutLabels {
	return useFileOverlayHostValue().shortcutLabels;
}

/**
 * Publishes the active tab's text editor, until it goes away: the one the info row shows, a diff's
 * right side, in a multi-diff the active file's, with the version of a file it shows, and the whole
 * editor, which Find in Files seeds its search from. A Panel's view gets its own as well, whether
 * or not it acts.
 */
export function useFileOverlayHostPublishTextEditor({
	main,
	side,
	whole,
}: PublishedTextEditor): void {
	const { textEditor } = useFileOverlayHostValue();
	const { active } = useContext(FileOverlayHostViewContext);
	const own = useContext(FileOverlayHostViewTabContext)?.textEditor ?? null;
	useEffect(
		() => (active ? textEditor.publish({ main, side, whole }) : undefined),
		[active, main, side, textEditor, whole],
	);
	useEffect(
		() => (own === null ? undefined : own.publish({ main, side, whole })),
		[main, own, side, whole],
	);
}

/**
 * Publishes whether the active tab's whole editor holds the keys, as its surface follows them, until
 * the surface goes away.
 */
export function useFileOverlayHostPublishEditorKeys(holdsKeys: () => boolean): void {
	const { textEditor } = useFileOverlayHostValue();
	const { active } = useContext(FileOverlayHostViewContext);
	useEffect(
		() => (active ? textEditor.publishKeys(holdsKeys) : undefined),
		[active, holdsKeys, textEditor],
	);
}

/**
 * Publishes the active tab's image preview, until it goes away; null while it shows none. A Panel's
 * view gets its own as well, whether or not it acts.
 */
export function useFileOverlayHostPublishImage(handle: ImagePreviewHandle | null): void {
	const { image } = useFileOverlayHostValue();
	const { active } = useContext(FileOverlayHostViewContext);
	const own = useContext(FileOverlayHostViewTabContext)?.image ?? null;
	useEffect(
		() => (handle === null || !active ? undefined : image.publish(handle)),
		[active, handle, image],
	);
	useEffect(
		() => (handle === null || own === null ? undefined : own.publish(handle)),
		[handle, own],
	);
}

/** The image preview of a Panel's view's own tab within it, else the active tab's; null if none. */
export function useFileOverlayHostImage(): ImagePreviewHandle | null {
	const host = useFileOverlayHostValue();
	const image = useContext(FileOverlayHostViewTabContext)?.image ?? host.image;
	return useSyncExternalStore(image.subscribe, image.get, image.get);
}

/**
 * The text editor of a Panel's view's own tab within it, else the active tab's; null while it shows
 * none, as an image or a placeholder shows instead, or before the editor exists.
 */
export function useFileOverlayHostTextEditor(): CodeEditorTextHandle | null {
	const host = useFileOverlayHostValue();
	const textEditor = useContext(FileOverlayHostViewTabContext)?.textEditor ?? host.textEditor;
	return useSyncExternalStore(textEditor.subscribe, textEditor.get, textEditor.get);
}

/** That text editor as blame reads it; null where it shows no version of a file. */
export function useFileOverlayHostBlamedEditor(): FileOverlayBlamedEditor | null {
	const host = useFileOverlayHostValue();
	const textEditor = useContext(FileOverlayHostViewTabContext)?.textEditor ?? host.textEditor;
	return useSyncExternalStore(textEditor.subscribe, textEditor.blamed, textEditor.blamed);
}

/** The tab whose content shows: a Panel's view's own within that view, else the active one. */
export function useFileOverlayHostShownTab(): FileTab | null {
	const own = useContext(FileOverlayHostViewTabContext)?.tabId;
	return useFileOverlayHostStore(
		({ tabs: { activeId, tabs } }) => tabs.find(({ id }) => id === (own ?? activeId)) ?? null,
	);
}

const NO_CONTENTS = (): (() => void) => () => undefined;

/**
 * What a Panel's view's own tab holds of a file it can write within that view, else the active
 * tab's; null while it holds none.
 */
export function useFileOverlayHostShownFile(): FileTabShown | null {
	const { contents } = useFileOverlayHostValue();
	const tabId = useContext(FileOverlayHostViewTabContext)?.tabId ?? null;
	// Read as the caller renders, so of the tab it renders with.
	const shown = (): FileTabShown | null => {
		if (contents === null) return null;
		return tabId === null ? contents.getShown() : contents.getViewShown(tabId);
	};
	return useSyncExternalStore(contents?.subscribe ?? NO_CONTENTS, shown, shown);
}
