import {
	createTypedActionRuntime,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileBarMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import type { ResizablePanelHandle } from '@orchbee/ui/components';
import * as React from 'react';

import {
	DEFAULT_FILE_BAR_LAYOUT,
	FILE_BAR_WIDTH,
	hideFileBarToggle,
	keepFileBarToggle,
	loadFileBar,
	readFileBarLayout,
	shownFileBarToggles,
	writeFileBarLayout,
	type FileBarLayout,
	type FileBarLayoutStorage,
	type FileBarModule,
	type FileBarPosition,
	type FileBarRowMenuEntry,
	type FileBarViewId,
} from '../../file-bar';
import type { ExplorerAsk, ExplorerRequest } from '../../file-explorer';
import type {
	SearchViewFind,
	SearchViewFindRequest,
	TextSearchPlace,
	TextSearchSeed,
} from '../../file-search';
import type {
	FileRecordStorage,
	FileResource,
	FileSessionRegistry,
	FileWorkspaceSession,
} from '../../file-session';
import type { OpenEditorsRequest } from '../../open-editors';
import type { SourceControlGitSessions, SourceControlNotifications } from '../../source-control';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import { registerWorkbenchFileBarActions } from './registerWorkbenchFileBarActions';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import type { WorkbenchFileBarMachineDeletedState } from '../components/workbench-file-bar-machine-deleted/WorkbenchFileBarMachineDeleted';
import type { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import type { WorkbenchFocusRouting } from '../types/workbench-focus-routing';
import {
	buildFileBarAreaMenu,
	buildFileBarRowMenu,
	fileBarViewLabel,
	showFileBarViewActionId,
	type FileBarMenuSource,
} from './file-bar-row-menu';
import { TERMINAL_AREA_MINIMUM_WIDTH } from '../model/workbench-docked-layout';
import { isUnclaimedEscape } from '../utils/isUnclaimedEscape';
import { resolveWorkbenchFocusRegionFromTarget } from '../utils/workbench-focus-dom';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import {
	useWorkbenchFileBarMoveDrag,
	type WorkbenchFileBarMoveCatcher,
} from './useWorkbenchFileBarMoveDrag';
import {
	useWorkbenchFileBarSurface,
	type WorkbenchFileBarSurface,
} from './useWorkbenchFileBarSurface';
import { useWorkbenchFileBarVisibility } from './useWorkbenchFileBarVisibility';
import { FileBarWarmSessions } from './FileBarWarmSessions';

/** The File Bar's panel in the Workbench's resizable group. */
const FILE_BAR_PANEL_ID = 'file-bar';
/** What one ← or → on the focused divider moves it, as on the Sidebar's. */
const DIVIDER_KEY_STEP = 10;
/** The divider between the docked File Bar and the terminal area. */
const DIVIDER_WIDTH = 1;
/** The Workbench's terminal area, the room of the docked layout, which the File Bar over it never passes. */
const TERMINAL_AREA = '[data-slot="workbench-right-panel"]';

type FileBarLoad =
	| { readonly kind: 'failed' }
	| { readonly kind: 'idle' }
	| { readonly kind: 'ready'; readonly module: FileBarModule };

const IDLE_LOAD: FileBarLoad = { kind: 'idle' };
const NO_WORKSPACES: ReadonlySet<string> = new Set();
const NO_SETTINGS_CHANGES = (): (() => void) => () => undefined;

interface ResizableLayoutChangedMeta {
	readonly isUserInteraction: boolean;
}

interface ResizablePanelSize {
	readonly inPixels: number;
}

/**
 * Where the File Bar shows: docked on a side of the terminal area, over it, floating in a window over
 * the layout, or nowhere.
 */
type FileBarPlacement = FileBarPosition | 'floating' | 'hidden' | 'overlay';

function isDockedPlacement(placement: FileBarPlacement): boolean {
	return placement === 'left' || placement === 'right';
}

/** What the File Bar shows wherever it shows: its views, their toggles and the row's menu. */
interface WorkbenchFileBarContent {
	readonly activeView: FileBarViewId;
	/**
	 * Its Area menu as it opens, which a button ending the toggles row shows: Float or Put back in
	 * layout, the move to the other side and Hide; null in a floating window, whose own menu has it.
	 */
	readonly areaMenu: (() => readonly FileBarRowMenuEntry[]) | null;
	/** Attaches the File Bar's landmark, which tells whether focus is inside the File Bar. */
	readonly attachElement: (element: HTMLElement | null) => (() => void) | undefined;
	/** The loaded column, or null while its chunk loads or after it failed to. */
	readonly content: FileBarModule['FileBarColumn'] | null;
	/** The latest ask of the Explorer, such as Reveal in Explorer View; null before the first. */
	readonly explorerRequest: ExplorerRequest | null;
	/** What the column says instead of its views when they could not load. */
	readonly failure: string | null;
	readonly label: string;
	/**
	 * Present while the active Workspace's machine was deleted: the column says so in place of its
	 * views, which stay mounted, hidden, for the Workspace that shows next.
	 */
	readonly machineDeleted: WorkbenchFileBarMachineDeletedState | null;
	/** Selecting a view's toggle in the column. */
	readonly onSelectView: (view: FileBarViewId) => void;
	/** The latest ask for the Explorer's Open Editors; null before the first. */
	readonly openEditorsRequest: OpenEditorsRequest | null;
	/** The toggles row's menu as it opens, after a checkbox for each of the active view's sections. */
	readonly rowMenu: (sections: readonly FileBarRowMenuEntry[]) => readonly FileBarRowMenuEntry[];
	/** Shows the Search view searching the folders given as files to include: Find in Folder. */
	readonly findInFolders: (includes: string) => void;
	/** The latest ask for the Search view, such as Find in Files; null before the first. */
	readonly searchFind: SearchViewFindRequest | null;
	/** The active Workspace's file session the File Bar holds; null until the hold has started. */
	readonly session: FileWorkspaceSession | null;
	/** The view toggles the row shows, in its order. */
	readonly toggles: readonly FileBarViewId[];
	/** Each increase moves focus into the active view. */
	readonly viewFocusRequest: number;
}

/** The File Bar docked beside the terminal area, as the Workbench lays it out. */
interface WorkbenchFileBarColumn extends WorkbenchFileBarContent {
	readonly defaultSize: string;
	readonly id: string;
	readonly maxSize: string;
	/** Its least width, in pixels. */
	readonly minSize: number;
	/**
	 * The least width the Areas beside the File Bar keep, in pixels, which it gives way to: as the room
	 * narrows it narrows first, down to its own minimum, and no drag widens it past the room. Absent
	 * where it stands above or below them.
	 */
	readonly neighborMinSize: number | undefined;
	/** Double-clicking the divider returns the File Bar to its default width. */
	readonly onDividerDoubleClick: () => void;
	/** Modifier-free ← and → on the focused divider change the width in 10px steps. */
	readonly onDividerKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
	readonly onResize: (size: ResizablePanelSize) => void;
	/**
	 * A press on the toggles row, which a drag turns into moving the File Bar to the other side of the
	 * terminal area; null where the window has no settings to keep its side in.
	 */
	readonly onRowPointerDown: ((event: React.PointerEvent<HTMLElement>) => void) | null;
	readonly panelReference: React.RefObject<ResizablePanelHandle | null>;
}

/**
 * The File Bar opened over the terminal area from its side without room to dock, or filling the
 * window in the mobile layout.
 */
interface WorkbenchFileBarOverlay extends WorkbenchFileBarContent {
	/** Whether it fills the window, as the sidebar list does in the mobile layout. */
	readonly fill: boolean;
	/** How far the part of the Workbench root it may take stands from the root's end; see `inlineStart`. */
	readonly inlineEnd: number;
	/**
	 * How far the part of the Workbench root it may take stands from the root's start. That part runs
	 * from its own place in the layout towards the other side, as far as the terminal area reaches: it
	 * opens from the part's start on the left and from its end on the right.
	 */
	readonly inlineStart: number;
	/** Esc that nothing inside has taken closes it and gives the terminal the keys. */
	readonly onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
	/** A press outside it closes it and gives the terminal the keys. */
	readonly onScrimPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
	/**
	 * After a drag of it moved it: it closes and gives the terminal the keys, and shows where it went
	 * if it fits there.
	 */
	readonly placed: () => void;
	/** Its own width, which it keeps as far as the terminal area reaches. */
	readonly width: number;
}

/** The File Bar floating in a window over the layout. */
interface WorkbenchFileBarFloating extends WorkbenchFileBarContent {
	/** Shows its active view with the keys, as its window does when it restores from a card. */
	readonly focus: () => void;
	/** Its active view's name, which its window's picture in picture says. */
	readonly viewName: string;
}

/** Source Control's part of the window, from the File Bar's chunk. */
interface WorkbenchFileBarGitSession {
	readonly Blame: FileBarModule['Blame'];
	/** Source Control's changes in the held session, for the overlay; null while it holds none. */
	readonly changes: ReturnType<FileBarModule['overlayChanges']> | null;
	/** Git's decorations of the held session's files, for the overlay; null while it holds none. */
	readonly decorations: ReturnType<FileBarModule['overlayGitDecorations']> | null;
	readonly GitSession: FileBarModule['FileBarGitSession'];
	/** The session the File Bar holds; null while it holds none. */
	readonly session: FileWorkspaceSession | null;
}

/** The Search view's part of the window, from the File Bar's chunk. */
interface WorkbenchFileBarSearch {
	readonly createViews: FileBarModule['createSearchViews'];
	/** The session the File Bar holds; null while it holds none. */
	readonly session: FileWorkspaceSession | null;
}

/** The button that shows and hides the File Bar. */
interface WorkbenchFileBarToggle {
	readonly label: string;
	readonly onToggle: () => void;
	readonly shown: boolean;
}

export interface WorkbenchFileBarView {
	/** Takes the panel group the File Bar shares with its neighbor in the layout. */
	readonly areaReference: (element: HTMLDivElement | null) => void;
	/** Shows the Explorer, which the ask then reaches. */
	readonly askExplorer: (ask: ExplorerAsk) => void;
	/** Present while it shows docked. */
	readonly column: WorkbenchFileBarColumn | null;
	/**
	 * Called as a file opens: the File Bar open over the terminal area closes, and answers whether it
	 * held the keys, which the file's tab then takes.
	 */
	readonly fileOpened: () => boolean;
	/** Shows the Search view with a text's results, at a place in them or at the search box. */
	readonly findText: (pattern: string, at: TextSearchPlace | null) => void;
	/** Shows the File Bar wherever it fits, its active view taking the keys. */
	readonly focus: () => void;
	/** Present while it floats in a window over the layout and shows in this window. */
	readonly floating: WorkbenchFileBarFloating | null;
	/**
	 * Present from the load of the File Bar's chunk on, shown or hidden, so Git's questions for the
	 * Workspace whose session the File Bar holds reach the window, and what Source Control told about
	 * a Workspace is remembered for the run.
	 */
	readonly gitSession: WorkbenchFileBarGitSession | null;
	/** Present while a drag of the docked File Bar's toggles row runs. */
	readonly moveCatcher: WorkbenchFileBarMoveCatcher | null;
	/** Follows the panel group the File Bar shares with the terminal area. */
	readonly onLayoutChanged: (
		layout: Readonly<Record<string, number>>,
		meta: ResizableLayoutChangedMeta,
	) => void;
	/**
	 * Present while the File Bar shows over the terminal area without room to dock, or fills the
	 * window in the mobile layout.
	 */
	readonly overlay: WorkbenchFileBarOverlay | null;
	/** The side of the terminal area the File Bar takes, as the user's settings name it. */
	readonly position: FileBarPosition;
	/** Shows the Explorer with a file selected: Reveal in Explorer View. */
	readonly revealInExplorer: (resource: FileResource) => void;
	/**
	 * Present from the load of the File Bar's chunk on, shown or hidden, so the Search view keeps what
	 * it shows while the File Bar hides.
	 */
	readonly search: WorkbenchFileBarSearch | null;
	/** Shows Source Control with the keys, as a card's Show Changes does. */
	readonly showSourceControl: () => void;
	/** Holds the landmark of the `column` or the `overlay`, which each takes into its own place. */
	readonly surface: Pick<WorkbenchFileBarSurface, 'element' | 'standIn'>;
	readonly toggle: WorkbenchFileBarToggle;
}

/** The File Bar's place in the layout of the Workspace the window shows, as the window lays it out. */
export interface WorkbenchFileBarLayoutPlace {
	/**
	 * The least width the Areas beside it keep; docked, it gives way to that. Null where it stands above
	 * or below them, where it takes no width from them.
	 */
	readonly areasMinimumWidth: number | null;
	/** Whether an Area maximized over the layout covers its place too, so it steps aside meanwhile. */
	readonly covered: boolean;
	/** Whether it floats in a window over the layout, which needs no room to dock. */
	readonly floats: boolean;
	/**
	 * Moves it to the other side of the layout; absent where the layout gives it no side of its own,
	 * where the device's side setting places it and a move writes that setting.
	 */
	readonly moveTo: ((side: FileBarPosition) => Promise<ActionResult<void>>) | undefined;
	/**
	 * Floats it, or puts it back in the layout at the side it left, telling a refusal or failure
	 * itself; absent where the layout gives it no place of its own.
	 */
	readonly relocate:
		| ((destination: 'float' | 'layout', source: FileBarMenuSource) => void)
		| undefined;
	/** The side the layout gives it; null where the device's side setting places it. */
	readonly side: FileBarPosition | null;
	/**
	 * Restores the layout from the Area maximized over it, which covers its place; absent while none
	 * does.
	 */
	readonly uncover: (() => void) | undefined;
}

interface UseWorkbenchFileBarOptions {
	readonly actionRuntime: ActionRuntime;
	/** The Workbench's own scope, where the File Bar's Actions resolve. */
	readonly actionScope: ActionScope;
	/**
	 * Closes the Sidebar and the Tab list over the content, which give way as the File Bar opens over
	 * the terminal area.
	 */
	readonly closeSurfacesOverContent: () => void;
	/** Whether the file overlay shows files, whose editors follow Source Control as well. */
	readonly editorsShown: boolean;
	/** Gives keyboard focus back to the current terminal. */
	readonly focusTerminal: () => void;
	/**
	 * Moves the search editor that the shown overlay's active tab is to the match after or before the
	 * one selected, ahead of the Search view, and answers whether there is one.
	 */
	readonly goToSearchEditorMatch: (direction: 'next' | 'previous') => boolean;
	/** The sessions whose Git asks this window, which the overlay's Git commands keep while they run. */
	readonly gitSessions: SourceControlGitSessions;
	/** Its place in the layout of the Workspace the window shows. */
	readonly layoutPlace: WorkbenchFileBarLayoutPlace;
	/**
	 * Present while the active Workspace's machine was deleted, which holds no files to show: the
	 * File Bar holds no session of it and says so in place of its views.
	 */
	readonly machineDeleted: WorkbenchFileBarMachineDeletedState | null;
	/** The mobile layout, where the File Bar never docks and fills the window as it opens. */
	readonly mobile: boolean;
	/** The window's notification cards, where the overlay's Git commands tell a failure. */
	readonly notifications: SourceControlNotifications;
	/** The window's modal dialog, where the overlay's staging asks about merge conflicts. */
	readonly questions: Pick<WorkbenchQuestions, 'ask'>;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** Gives keyboard focus back to the open file overlay, or to the current terminal without one. */
	readonly returnFocus: () => void;
	/** The Workbench root, in which the File Bar opens over the terminal area. */
	readonly rootReference: React.RefObject<HTMLElement | null>;
	/**
	 * Whether the Search view of the session the File Bar holds has results, shown or hidden, or the
	 * shown overlay's active tab is a search editor.
	 */
	readonly searchHasResults: () => boolean;
	/** The Client's file sessions, which the Workbench shares; without them the File Bar opens none. */
	readonly sessions: FileSessionRegistry | null;
	/**
	 * What Find in Files fills the search box from as it runs outside the Search view: the selected
	 * text of the terminal with focus, or what the overlay's text editor gives; null for nothing.
	 */
	readonly searchSeed: () => TextSearchSeed | null;
	/** The shortcut the toggles row's menu shows for an Action, as VS Code's menus show keybindings. */
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	/** Adds the docked File Bar to the region cycle. */
	readonly supplyFocusRegion: WorkbenchFocusRouting['supplyRegion'];
	/** Where the File Bar keeps its layout on this device. */
	readonly storage: FileBarLayoutStorage | undefined;
	/**
	 * Whether the Sidebar or the Tab list lies over the content; the File Bar open over the terminal
	 * area gives way as one opens.
	 */
	readonly surfacesOverContent: boolean;
	/**
	 * The terminal of the active Workspace whose files the File Bar shows, by its Presentation: the one
	 * the window focuses; null for the Workspace's own.
	 */
	readonly terminal: string | null;
	/**
	 * Called as a File Bar control acts, a view toggle, the File Bar's button or an item of the toggles
	 * row's menu, to take away what covers the File Bar's views: the file overlay's full tier.
	 */
	readonly uncoverViews: () => void;
	/**
	 * The user's settings, which name the File Bar's side and take the moves; without them it stays
	 * after the terminal area and offers no move.
	 */
	readonly userSettings: UserSettingsControl | undefined;
	/** The active Workspace, whose files the File Bar shows; null outside a Workspace. */
	readonly workspaceId: string | null;
	/** The Workspaces the window lists, whose File Bar states go as they do. */
	readonly workspaceIds: ReadonlySet<string>;
	/**
	 * Where the File Bar keeps whether it shows in each Workspace on this device; undefined keeps it
	 * for the run alone.
	 */
	readonly workspaceStorage: FileRecordStorage | undefined;
}

function sameLayout(left: FileBarLayout, right: FileBarLayout): boolean {
	return (
		left.activeView === right.activeView &&
		left.hiddenToggles.length === right.hiddenToggles.length &&
		left.hiddenToggles.every((view) => right.hiddenToggles.includes(view)) &&
		left.visible === right.visible &&
		left.width === right.width
	);
}

/**
 * The File Bar's place in the Workbench: its column on the side of the terminal area the user's
 * settings name, its width, whether it shows, its active view and its button. Its width, view and
 * toggles are this device's, as last left; whether it shows is each Workspace's own, so showing or
 * hiding it, by its button, a shortcut or a menu, acts on the Workspace the window shows, and a
 * switch shows the next Workspace's in the same render. A Workspace with none of its own shows it as
 * it was last left, hidden at first. The first show, or the first file the overlay shows, loads its
 * views through the File Bar's lazy entry. It holds the active Workspace's file session once the
 * File Bar or the overlay has shown files of that Workspace in this run, hidden or not, so a session
 * starts only for a Workspace whose files were shown, and the overlay's editors and Source Control's
 * questions and notices follow it from then on. A Workspace whose machine was deleted has no files
 * to show: the File Bar holds no session of it and says so in place of its views.
 *
 * It docks while the terminal area keeps 481px beside it at its narrowest, however many Areas divide
 * that, narrowing first as the room does. With less room it steps aside, as the Sidebar does in a
 * narrow window: its button opens it at its width over the terminal area from its side, where it takes
 * the keys until Esc, a press outside or a file opening closes it. Only a docked choice persists, so
 * room regained docks it again as it was left. In the mobile layout it opens filling the window, as
 * the sidebar list does.
 */
export function useWorkbenchFileBar({
	actionRuntime,
	actionScope,
	closeSurfacesOverContent,
	editorsShown,
	focusTerminal,
	gitSessions,
	goToSearchEditorMatch,
	layoutPlace,
	machineDeleted,
	mobile,
	notifications,
	questions,
	reportActionOutcome,
	returnFocus,
	rootReference,
	searchHasResults,
	searchSeed,
	sessions,
	shortcutLabelForAction,
	storage,
	supplyFocusRegion,
	surfacesOverContent,
	terminal,
	uncoverViews,
	userSettings,
	workspaceId,
	workspaceIds,
	workspaceStorage,
}: UseWorkbenchFileBarOptions): WorkbenchFileBarView {
	const intl = useOrchbeeIntl();
	const minimumWidth = FILE_BAR_WIDTH.minimum;
	const clampWidth = (width: number): number =>
		Math.min(FILE_BAR_WIDTH.maximum, Math.max(minimumWidth, Math.round(width)));
	const [layout, setLayout] = React.useState<FileBarLayout>(() => {
		const stored = readFileBarLayout(storage);
		return { ...stored, width: clampWidth(stored.width) };
	});
	// The committed layout as handlers last left it, ahead of the render that shows it.
	const layoutReference = React.useRef(layout);
	// The width the panel reports while it resizes, committed when a resize completes.
	const liveWidth = React.useRef(layout.width);
	const lastWidthShare = React.useRef<number | undefined>(undefined);
	const panelReference = React.useRef<ResizablePanelHandle>(null);
	const areaReference = React.useRef<HTMLDivElement>(null);
	// The group shares the File Bar's place in the layout, which may move to another group.
	const [area, setArea] = React.useState<HTMLDivElement | null>(null);
	const attachArea = useMemoizedFn((element: HTMLDivElement | null) => {
		areaReference.current = element;
		setArea(element);
	});
	const { attachElement, element, elementReference, holdsKeys, standIn, takeKeysLeft } =
		useWorkbenchFileBarSurface();
	// Set as a file opens with the keys in the File Bar over the terminal area: the file's tab takes them.
	const keysWentToFile = React.useRef(false);
	const [viewFocusRequest, setViewFocusRequest] = React.useState(0);
	const [load, setLoad] = React.useState<FileBarLoad>(IDLE_LOAD);
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	const subscribeSettings = React.useMemo(
		() =>
			userSettings === undefined
				? NO_SETTINGS_CHANGES
				: (listener: () => void) => userSettings.subscribe(listener),
		[userSettings],
	);
	const readPosition = (): FileBarPosition =>
		userSettings === undefined
			? 'right'
			: readSetting(userSettings.getSnapshot().snapshot, 'appearance.file_bar.position');
	const settingPosition = React.useSyncExternalStore(subscribeSettings, readPosition, readPosition);
	// The layout's side wins where it gives one, as its moves do; else the device's setting does.
	const position = layoutPlace.side ?? settingPosition;
	const { areasMinimumWidth } = layoutPlace;
	// The File Bar moves once the settings file answers with its side, as every Client reads it there.
	const settingMove = React.useMemo(
		() =>
			userSettings === undefined
				? undefined
				: async (target: FileBarPosition): Promise<ActionResult<void>> => {
						const result = await userSettings.set('appearance.file_bar.position', target);
						switch (result.kind) {
							case 'current':
							case 'edited':
								return { kind: 'completed' };
							case 'outcome-unknown':
								return { failure: { code: 'outcome-unknown' }, kind: 'failed' };
							case 'refused':
								return { failure: { code: 'settings-refused' }, kind: 'failed' };
							case 'unavailable':
								return { failure: { code: 'settings-unavailable' }, kind: 'failed' };
						}
					},
		[userSettings],
	);
	const move = layoutPlace.moveTo ?? settingMove;
	const commit = useMemoizedFn((next: FileBarLayout) => {
		if (sameLayout(layoutReference.current, next)) return;
		layoutReference.current = next;
		setLayout(next);
		writeFileBarLayout(storage, next);
	});
	const { visibility: workspaceVisibility, workspaces: ownVisibility } =
		useWorkbenchFileBarVisibility({ storage: workspaceStorage, workspaceId, workspaceIds });
	// Whether it shows docked in the Workspace the window shows, from the same render as the Workspace.
	const visible =
		(workspaceId === null ? undefined : ownVisibility.get(workspaceId)) ?? layout.visible;
	// The same, as handlers last left it, ahead of the render that shows it.
	const visibleNow = (): boolean =>
		workspaceVisibility.visibleIn(workspaceId, layoutReference.current.visible);
	// Commits a layout that shows or hides the File Bar in the Workspace the window shows, which keeps
	// that as its own, with how it is last left now.
	const commitVisible = (shows: boolean, next: FileBarLayout = layoutReference.current): void => {
		const lastLeft = workspaceVisibility.set(workspaceId, shows, layoutReference.current.visible);
		commit({ ...next, visible: lastLeft });
	};
	const prepareShow = useMemoizedFn(() => {
		// A failed load tries again the next time the File Bar shows.
		setLoad((current) => (current.kind === 'failed' ? IDLE_LOAD : current));
		liveWidth.current = layoutReference.current.width;
	});
	// Whether the terminal area keeps its least width beside the File Bar at its narrowest; unmeasured,
	// it does. How many Areas divide that width has no say, so opening one never puts the File Bar aside.
	const [roomToDock, setRoomToDock] = React.useState(true);
	const [overlayOpen, setOverlayOpen] = React.useState(false);
	// The mobile layout never docks it, whatever room the layout has.
	// An Area maximized over the layout covers the File Bar's place too.
	const { covered, floats } = layoutPlace;
	const fits = roomToDock || areasMinimumWidth === null;
	const stepsAside = !floats && (mobile || covered || !fits);
	// Losing the room to dock puts the docked File Bar aside, and regained room docks it again as it
	// was left, as the Sidebar does across its docking width, while crossing the mobile width alone
	// keeps it open in the other form, as it keeps the Sidebar; a surface opening over the content in
	// its place closes it too. Open over the terminal area or the window as the room comes back, it stays
	// shown where it now fits, so the keys it held stay in it.
	const [stepsAsideSeen, setStepsAsideSeen] = React.useState(stepsAside);
	const [keptFromOverlay, setKeptFromOverlay] = React.useState(false);
	if (stepsAsideSeen !== stepsAside) {
		setStepsAsideSeen(stepsAside);
		setKeptFromOverlay(!stepsAside && overlayOpen);
		if (!stepsAside) setOverlayOpen(false);
	}
	const [surfacesSeen, setSurfacesSeen] = React.useState(surfacesOverContent);
	if (surfacesSeen !== surfacesOverContent) {
		setSurfacesSeen(surfacesOverContent);
		if (surfacesOverContent) setOverlayOpen(false);
	}
	// Floating, it shows and hides as it does docked, in a window that needs no room.
	const dockable = !stepsAside;
	const docked = !floats && dockable && (visible || keptFromOverlay);
	const floatingShown = floats && (visible || keptFromOverlay);
	const overlayShown = stepsAside && overlayOpen;
	const shown = docked || floatingShown || overlayShown;
	// The File Bar kept from over the terminal area shows from then on as any shown File Bar does.
	const keepShownFromOverlay = useMemoizedFn(() => {
		setKeptFromOverlay(false);
		if (visibleNow()) return;
		prepareShow();
		commitVisible(true);
	});
	React.useLayoutEffect(() => {
		if (keptFromOverlay) keepShownFromOverlay();
	}, [keepShownFromOverlay, keptFromOverlay]);
	// Over the terminal area the File Bar takes the keys as it opens, as the Sidebar over the content
	// does, and the Sidebar and the Tab list give way to it.
	const openOverlay = useMemoizedFn(() => {
		closeSurfacesOverContent();
		prepareShow();
		setOverlayOpen(true);
		setViewFocusRequest((request) => request + 1);
	});
	// The terminal it covers takes the keys, so the File Bar over the terminal area closes.
	const returnFromOverlay = useMemoizedFn(() => {
		focusTerminal();
		setOverlayOpen(false);
	});
	const onOverlayKeyDown = useMemoizedFn((event: React.KeyboardEvent<HTMLElement>) => {
		if (!isUnclaimedEscape(event)) return;
		event.preventDefault();
		returnFromOverlay();
	});
	// A drag of it that moved it leaves it where it went, shown there as far as the room allows.
	const placedFromOverlay = useMemoizedFn(() => {
		returnFromOverlay();
		if (visibleNow()) return;
		prepareShow();
		commitVisible(true);
	});
	const onOverlayScrimPointerDown = useMemoizedFn((event: React.PointerEvent<HTMLDivElement>) => {
		// The scrim is gone before the press's mousedown, which would land on the Workbench root and
		// blur the terminal again, so the press is cancelled, as on the Sidebar's scrim.
		event.preventDefault();
		returnFromOverlay();
	});
	const fileOpened = useMemoizedFn((): boolean => {
		if (!overlayShown) return false;
		const keys = holdsKeys();
		keysWentToFile.current = keys;
		setOverlayOpen(false);
		return keys;
	});
	const toggle = useMemoizedFn(() => {
		// Without room to dock, the button opens and closes the File Bar over the terminal area and
		// leaves the docked choice as it was.
		if (!dockable) {
			if (!overlayShown) {
				openOverlay();
				return;
			}
			if (holdsKeys()) focusTerminal();
			setOverlayOpen(false);
			return;
		}
		if (!visibleNow()) {
			prepareShow();
			commitVisible(true);
			return;
		}
		// Focus inside the File Bar would leave with it, so it returns first.
		if (holdsKeys()) returnFocus();
		commitVisible(false);
	});
	/** Shows a view, or the active one, and focuses it. */
	const focusView = (activeView: FileBarViewId = layoutReference.current.activeView): void => {
		const current = layoutReference.current;
		if (!dockable) {
			commit({ ...current, activeView });
			if (overlayShown) setViewFocusRequest((request) => request + 1);
			else openOverlay();
			return;
		}
		if (!visibleNow()) prepareShow();
		commitVisible(true, { ...current, activeView });
		setViewFocusRequest((request) => request + 1);
	};
	const focusFileBar = useMemoizedFn(() => focusView());
	const showSourceControl = useMemoizedFn(() => focusView('source-control'));
	// VS Code's Show Explorer, Show Search and Show Source Control: they show the view and focus it,
	// and from the focused view they return focus, as VS Code's return to the editor.
	const showView = useMemoizedFn((view: FileBarViewId) => {
		const focused = shown && layoutReference.current.activeView === view && holdsKeys();
		if (!focused) {
			focusView(view);
			return;
		}
		returnFocus();
		setOverlayOpen(false);
	});
	/** Shows a view as VS Code's commands open one for an ask it takes, without focusing it first. */
	const openView = (activeView: FileBarViewId): void => {
		const current = layoutReference.current;
		if (!dockable) {
			commit({ ...current, activeView });
			if (!overlayShown) {
				closeSurfacesOverContent();
				prepareShow();
				setOverlayOpen(true);
			}
			return;
		}
		if (!visibleNow()) prepareShow();
		commitVisible(true, { ...current, activeView });
	};
	const pendingExplorerAsk = React.useRef<ExplorerAsk | null>(null);
	const [explorerRequest, setExplorerRequest] = React.useState<ExplorerRequest | null>(null);
	// The Explorer takes the keys as it takes the ask.
	const askExplorer = useMemoizedFn((ask: ExplorerAsk) => {
		pendingExplorerAsk.current = ask;
		setExplorerRequest({
			pending: () => pendingExplorerAsk.current,
			take: () => {
				pendingExplorerAsk.current = null;
			},
		});
		openView('explorer');
	});
	const revealInExplorer = useMemoizedFn((resource: FileResource) =>
		askExplorer({ kind: 'reveal', resource }),
	);
	// The Open Editors show and take the keys as they take the ask.
	const pendingOpenEditors = React.useRef(false);
	const [openEditorsRequest, setOpenEditorsRequest] = React.useState<OpenEditorsRequest | null>(
		null,
	);
	const focusOpenEditors = useMemoizedFn(() => {
		pendingOpenEditors.current = true;
		setOpenEditorsRequest({
			pending: () => pendingOpenEditors.current,
			take: () => {
				pendingOpenEditors.current = false;
			},
		});
		openView('explorer');
	});
	// Find in Files, Find in Folder, Focus Search Result and Open in Search View leave the Search view
	// to place the keys as it takes the ask.
	const pendingFind = React.useRef<SearchViewFind | null>(null);
	const [searchFind, setSearchFind] = React.useState<SearchViewFindRequest | null>(null);
	const find = useMemoizedFn((ask: SearchViewFind) => {
		pendingFind.current = ask;
		setSearchFind({
			take: () => {
				const taken = pendingFind.current;
				pendingFind.current = null;
				return taken;
			},
		});
		openView('search');
	});
	// VS Code's seed comes from outside its Search view: from inside, the boxes stay as they are.
	const findOrReplaceInFiles = (replace: boolean): void => {
		const inSearch = shown && layoutReference.current.activeView === 'search' && holdsKeys();
		find({ kind: 'files', replace, seed: inSearch ? null : searchSeed() });
	};
	const findInFiles = useMemoizedFn(() => findOrReplaceInFiles(false));
	const replaceInFiles = useMemoizedFn(() => findOrReplaceInFiles(true));
	const findInFolders = useMemoizedFn((includes: string) => find({ includes, kind: 'folders' }));
	// A file that opens closes the File Bar over the terminal area, so there no match opens with it.
	const findText = useMemoizedFn((pattern: string, at: TextSearchPlace | null) =>
		find({ at, kind: 'text', open: dockable, pattern }),
	);
	const focusSearchResult = useMemoizedFn((direction: 'next' | 'previous') => {
		if (!goToSearchEditorMatch(direction)) find({ direction, kind: 'result' });
	});
	// Over the terminal area every tier of the file overlay lies over the File Bar's views, which
	// shrink it as they take the keys, so only a docked File Bar's controls take the full tier off.
	const uncover = (): void => {
		if (dockable) uncoverViews();
	};
	// The toggles row selects as VS Code's activity bar does at the top of its Side Bar: the active
	// view's toggle focuses the view, another one shows its view.
	const selectView = useMemoizedFn((view: FileBarViewId) => {
		uncover();
		if (view === layoutReference.current.activeView) {
			setViewFocusRequest((request) => request + 1);
			return;
		}
		reportActionOutcome('button', () =>
			typedRuntime.execute(showFileBarViewActionId(view), undefined, {
				scope: actionScope,
				source: 'button',
			}),
		);
	});
	// VS Code's activity bar menu pins and unpins a container: a toggle kept again opens its view with
	// the keys. Hiding the active view's toggle opens Explorer and leaves the keys where they are, or,
	// when Explorer's own toggle goes, opens the next view with the keys, as VS Code reopens its
	// default container without focus and any other with it.
	const setToggleShown = useMemoizedFn((view: FileBarViewId, kept: boolean) => {
		const current = layoutReference.current;
		if (!kept) {
			const next = hideFileBarToggle(current, view);
			commit(next);
			if (
				next.activeView !== current.activeView &&
				next.activeView !== DEFAULT_FILE_BAR_LAYOUT.activeView
			) {
				setViewFocusRequest((request) => request + 1);
			}
			return;
		}
		commit(keepFileBarToggle(current, view));
		setViewFocusRequest((request) => request + 1);
	});
	const { relocate } = layoutPlace;
	const areaMenuOptions = () => ({
		formatMessage: (descriptor: MessageDescriptor) => intl.formatMessage(descriptor),
		position,
		// Where the layout gives it a place of its own, it floats from there and goes back there.
		relocation:
			relocate === undefined
				? null
				: {
						floats,
						relocate: (source: FileBarMenuSource) => relocate(floats ? 'layout' : 'float', source),
					},
		report: reportActionOutcome,
		scope: actionScope,
		shortcutLabelForAction,
		typedRuntime,
	});
	const uncovering = (entries: readonly FileBarRowMenuEntry[]): readonly FileBarRowMenuEntry[] =>
		entries.map((entry) =>
			entry.kind === 'separator'
				? entry
				: {
						...entry,
						run: () => {
							uncover();
							entry.run();
						},
					},
		);
	const rowMenu = useMemoizedFn((sections: readonly FileBarRowMenuEntry[]) =>
		uncovering(
			buildFileBarRowMenu({
				...areaMenuOptions(),
				layout: layoutReference.current,
				sections,
				setToggleShown,
			}),
		),
	);
	const areaMenu = useMemoizedFn(() => uncovering(buildFileBarAreaMenu(areaMenuOptions(), 'menu')));
	const toggles = React.useMemo(() => shownFileBarToggles(layout), [layout]);
	// The button also uncovers a hidden File Bar's place, so the File Bar it shows is not beneath the
	// full tier.
	const invokeToggle = useMemoizedFn(() => {
		uncover();
		reportActionOutcome('button', () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.toggleFileBar, undefined, {
				scope: actionScope,
				source: 'button',
			}),
		);
	});
	// The widest the docked File Bar can be beside the least width of the Areas there; unmeasured, no
	// limit.
	const roomWidth = (): number => {
		const width = areaReference.current?.getBoundingClientRect().width ?? 0;
		return width === 0
			? Number.POSITIVE_INFINITY
			: Math.floor(width - DIVIDER_WIDTH - (areasMinimumWidth ?? 0));
	};
	const setWidth = useMemoizedFn((width: number) => {
		const panel = panelReference.current;
		if (panel === null) return;
		// The width kept is the width shown, which leaves the Areas beside it their least width.
		const next = Math.max(minimumWidth, Math.min(clampWidth(width), roomWidth()));
		// Kept first, as the layout change the resize makes returns the File Bar to the width kept.
		commit({ ...layoutReference.current, width: next });
		panel.resize(next);
		liveWidth.current = next;
	});
	const onDividerKeyDown = useMemoizedFn((event: React.KeyboardEvent<HTMLDivElement>) => {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		// The panel group has already moved the divider for these keys; the File Bar takes its own
		// steps, and Home and End keep the group's widest and narrowest File Bar as they commit it.
		// Moving the divider away from the File Bar widens it, on either side.
		const outward = position === 'right' ? -1 : 1;
		switch (event.key) {
			case 'ArrowLeft':
				event.preventDefault();
				setWidth(liveWidth.current - outward * DIVIDER_KEY_STEP);
				return;
			case 'ArrowRight':
				event.preventDefault();
				setWidth(liveWidth.current + outward * DIVIDER_KEY_STEP);
				return;
			case 'End':
				setWidth(position === 'right' ? minimumWidth : FILE_BAR_WIDTH.maximum);
				return;
			case 'Home':
				setWidth(position === 'right' ? FILE_BAR_WIDTH.maximum : minimumWidth);
				return;
		}
	});
	const onDividerDoubleClick = useMemoizedFn(() => setWidth(FILE_BAR_WIDTH.default));
	const onResize = useMemoizedFn((size: ResizablePanelSize) => {
		liveWidth.current = size.inPixels;
	});
	// The docked File Bar goes back toward its own width, as far as the terminal area's minimum lets
	// it; a panel group not laid out yet has no width to share.
	const fitColumn = useMemoizedFn(() => {
		if ((areaReference.current?.getBoundingClientRect().width ?? 0) === 0) return;
		panelReference.current?.resize(layoutReference.current.width);
	});
	const onLayoutChanged = useMemoizedFn(
		(panels: Readonly<Record<string, number>>, meta: ResizableLayoutChangedMeta) => {
			const widthShare = panels[FILE_BAR_PANEL_ID];
			const widthShareChanged = widthShare !== lastWidthShare.current;
			lastWidthShare.current = widthShare;
			const panel = panelReference.current;
			if (widthShare === undefined || panel === null) return;
			// A drag of the File Bar's divider commits once, on release, at the width it has by then: the
			// panel reports its size a frame later, which is too late for the drag's last move.
			if (meta.isUserInteraction) {
				if (widthShareChanged) {
					commit({ ...layoutReference.current, width: clampWidth(panel.getSize().inPixels) });
				}
				return;
			}
			// As the File Bar shows or moves, the panel group restores the layout it last saw for that
			// set of panels, in shares of a width that may have changed since.
			fitColumn();
		},
	);
	React.useEffect(() => {
		const registration = registerWorkbenchFileBarActions({
			findInFiles,
			focusFileBar,
			focusOpenEditors,
			focusSearchResult,
			isVisible: shown,
			move,
			position,
			replaceInFiles,
			scope: actionScope,
			searchHasResults,
			showView,
			toggle,
			typedRuntime,
		});
		return () => registration.dispose();
	}, [
		actionScope,
		findInFiles,
		focusFileBar,
		focusOpenEditors,
		focusSearchResult,
		move,
		position,
		replaceInFiles,
		searchHasResults,
		shown,
		showView,
		toggle,
		typedRuntime,
	]);
	// The terminal area's width alone decides whether it docks.
	React.useLayoutEffect(() => {
		const terminalArea = rootReference.current?.querySelector<HTMLElement>(TERMINAL_AREA) ?? null;
		if (terminalArea === null) return undefined;
		const measure = (): void => {
			const { width } = terminalArea.getBoundingClientRect();
			setRoomToDock(
				width === 0 || width - DIVIDER_WIDTH - TERMINAL_AREA_MINIMUM_WIDTH >= minimumWidth,
			);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(terminalArea);
		return () => observer.disconnect();
	}, [minimumWidth, rootReference]);
	// As the room narrows, the least width of the Areas beside it takes from the docked File Bar, whose
	// pixel width the panel group then keeps as the room widens again or that minimum falls, so the File
	// Bar widens back itself, a frame later, once the group has followed the room, which no group reports
	// while a divider drags.
	React.useLayoutEffect(() => {
		if (area === null) return undefined;
		let frame = 0;
		const fit = (): void => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(fitColumn);
		};
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(area);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [area, areasMinimumWidth, fitColumn]);
	// Over the terminal area the File Bar opens at its own place in the layout, the part of the layout
	// that holds it beside its neighbor: on the left from that part's start, towards the root's end,
	// and on the right from its end, back towards the terminal area's start. A measure that finds the
	// same span renders nothing. Above or below the Areas it shares no group with them, and opens at
	// the terminal area's own edge.
	const [overlaySpan, setOverlaySpan] = React.useState({ end: 0, start: 0 });
	React.useLayoutEffect(() => {
		const root = rootReference.current;
		const terminalArea = root?.querySelector<HTMLElement>(TERMINAL_AREA) ?? null;
		if (!overlayShown || mobile || root === null || terminalArea === null) return undefined;
		const beside = area ?? terminalArea;
		const measure = (): void => {
			const rootBox = root.getBoundingClientRect();
			const place = beside.getBoundingClientRect();
			const left = position === 'left';
			const start = Math.round(
				(left ? place.left : terminalArea.getBoundingClientRect().left) - rootBox.left,
			);
			const end = left ? 0 : Math.round(rootBox.right - place.right);
			setOverlaySpan((last) => (last.start === start && last.end === end ? last : { end, start }));
		};
		measure();
		// It may open while a resize is being delivered. The browser cannot deliver an observation that
		// starts then above the elements it delivers to, as the root is, and reports an error instead.
		const observer = new ResizeObserver(measure);
		const frame = requestAnimationFrame(() => {
			for (const observed of new Set([beside, root, terminalArea])) observer.observe(observed);
		});
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [area, mobile, overlayShown, position, rootReference]);
	// Filling the window, it covers the terminal, which never takes the keys beneath it, so the
	// terminal taking them closes it, as it closes the lists that fill the window.
	React.useEffect(() => {
		const root = rootReference.current;
		if (!overlayShown || !mobile || root === null) return undefined;
		const onFocusIn = (event: FocusEvent): void => {
			if (resolveWorkbenchFocusRegionFromTarget(event.target) === 'terminal') setOverlayOpen(false);
		};
		root.addEventListener('focusin', onFocusIn);
		return () => root.removeEventListener('focusin', onFocusIn);
	}, [mobile, overlayShown, rootReference]);
	// The File Bar mounts afresh in a floating window and back from one, so leaving a place drops its
	// focus request, which would otherwise take focus there; only a request made as it shows from
	// hiding survives. Docked as only its room goes, it opens over the layout at once, its views still
	// mounted, and stays there if it has the keys.
	let placement: FileBarPlacement = 'hidden';
	if (docked) placement = position;
	else if (floatingShown) placement = 'floating';
	else if (overlayShown) placement = 'overlay';
	const [placementForFocus, setPlacementForFocus] = React.useState(placement);
	if (placementForFocus !== placement) {
		const roomWent =
			isDockedPlacement(placementForFocus) && visible && !floats && !mobile && !covered && !fits;
		if (placement === 'hidden' && roomWent) setOverlayOpen(true);
		if (placementForFocus !== 'hidden') setViewFocusRequest(0);
		setPlacementForFocus(placement);
	}
	// The keys the File Bar held come along where its views do, and go to the active view of the one
	// that mounts afresh. While it shows nowhere they go to what shows in front, unless a file's tab or
	// a surface over the content took them.
	const placed = React.useRef(placement);
	React.useLayoutEffect(() => {
		if (placed.current === placement) return;
		const wasDocked = isDockedPlacement(placed.current);
		placed.current = placement;
		const keysLeft = takeKeysLeft() && !keysWentToFile.current;
		keysWentToFile.current = false;
		if (wasDocked && placement === 'overlay' && !holdsKeys()) setOverlayOpen(false);
		if (!keysLeft) return;
		if (placement !== 'hidden') setViewFocusRequest((request) => request + 1);
		else if (!surfacesOverContent) returnFocus();
	}, [holdsKeys, placement, returnFocus, surfacesOverContent, takeKeysLeft]);
	// The shown File Bar takes its place in the region cycle, where its active view takes the keys.
	// A docked one behind a maximized Area keeps its place there, which restores the layout first.
	const behindMaximized = !floats && !mobile && visible && layoutPlace.uncover !== undefined;
	const keysAfterUncover = React.useRef(false);
	const restoreLayoutForKeys = useMemoizedFn(() => {
		keysAfterUncover.current = true;
		layoutPlace.uncover?.();
	});
	React.useEffect(() => {
		if (!shown && !behindMaximized) return undefined;
		return supplyFocusRegion('file-bar', () => {
			if (shown) setViewFocusRequest((request) => request + 1);
			else restoreLayoutForKeys();
		});
	}, [behindMaximized, restoreLayoutForKeys, shown, supplyFocusRegion]);
	React.useEffect(() => {
		if (!keysAfterUncover.current || covered) return;
		keysAfterUncover.current = false;
		focusView();
	});
	// The Workspaces whose files the File Bar or the overlay has shown in this run, whose sessions it
	// keeps for the editors and Source Control's questions and notices.
	const [shownWorkspaces, setShownWorkspaces] = React.useState<ReadonlySet<string>>(NO_WORKSPACES);
	const filesShown = shown || editorsShown;
	if (filesShown && workspaceId !== null && !shownWorkspaces.has(workspaceId)) {
		setShownWorkspaces(new Set([...shownWorkspaces, workspaceId]));
	}
	const holding =
		workspaceId !== null &&
		machineDeleted === null &&
		(filesShown || shownWorkspaces.has(workspaceId));
	const [session, setSession] = React.useState<FileWorkspaceSession | null>(null);
	// The sessions of the terminals the File Bar showed last in the active Workspace stay open, so
	// switching back to one shows its tree at once.
	const [warm] = React.useState(() => new FileBarWarmSessions());
	React.useEffect(() => {
		if (sessions === null || !holding || workspaceId === null) return undefined;
		setSession(warm.take(sessions, workspaceId, terminal));
		return () => setSession(null);
	}, [holding, sessions, terminal, warm, workspaceId]);
	React.useEffect(() => {
		if (sessions === null || !holding) return undefined;
		return () => warm.clear();
	}, [holding, sessions, warm, workspaceId]);
	React.useEffect(() => {
		if (!filesShown || load.kind !== 'idle') return undefined;
		let current = true;
		void loadFileBar().then(
			(module) => {
				if (current) setLoad({ kind: 'ready', module });
			},
			() => {
				if (current) setLoad({ kind: 'failed' });
			},
		);
		return () => {
			current = false;
		};
	}, [filesShown, load.kind]);
	// Dropping the toggles row on the other side of the terminal area moves the File Bar there.
	const moveByDrag = useMemoizedFn((target: FileBarPosition) => {
		reportActionOutcome('pointer', () =>
			typedRuntime.execute(
				target === 'left'
					? WORKBENCH_ACTION_IDS.moveFileBarLeft
					: WORKBENCH_ACTION_IDS.moveFileBarRight,
				undefined,
				{ scope: actionScope, source: 'pointer' },
			),
		);
	});
	const moveDrag = useWorkbenchFileBarMoveDrag({
		areaReference,
		elementReference,
		label: intl.formatMessage(fileBarMessages.label),
		move: moveByDrag,
		position,
		rootReference,
	});
	const toggleView = {
		label: intl.formatMessage(shown ? fileBarMessages.hideFileBar : fileBarMessages.showFileBar),
		onToggle: invokeToggle,
		shown,
	};
	const loaded = load.kind === 'ready' ? load.module : null;
	const changes = React.useMemo(
		() =>
			loaded === null || session === null
				? null
				: loaded.overlayChanges(session, intl, { gitSessions, notifications, questions }),
		[gitSessions, intl, loaded, notifications, questions, session],
	);
	const decorations = React.useMemo(
		() =>
			loaded === null || session === null ? null : loaded.overlayGitDecorations(session, intl),
		[intl, loaded, session],
	);
	const gitSession =
		loaded === null
			? null
			: {
					Blame: loaded.Blame,
					GitSession: loaded.FileBarGitSession,
					changes,
					decorations,
					session,
				};
	const base = {
		areaReference: attachArea,
		askExplorer,
		fileOpened,
		findText,
		focus: focusFileBar,
		gitSession,
		moveCatcher: moveDrag.catcher,
		onLayoutChanged,
		position,
		revealInExplorer,
		search: loaded === null ? null : { createViews: loaded.createSearchViews, session },
		showSourceControl,
		surface: { element, standIn },
		toggle: toggleView,
	};
	const content = (): WorkbenchFileBarContent => ({
		activeView: layout.activeView,
		areaMenu: floats ? null : areaMenu,
		attachElement,
		content: load.kind === 'ready' ? load.module.FileBarColumn : null,
		explorerRequest,
		failure: load.kind === 'failed' ? intl.formatMessage(fileBarMessages.loadFailed) : null,
		findInFolders,
		label: intl.formatMessage(fileBarMessages.label),
		machineDeleted,
		onSelectView: selectView,
		openEditorsRequest,
		rowMenu,
		searchFind,
		session,
		toggles,
		viewFocusRequest,
	});
	if (floatingShown) {
		return {
			...base,
			column: null,
			floating: {
				...content(),
				focus: focusFileBar,
				viewName: intl.formatMessage(fileBarViewLabel(layout.activeView)),
			},
			overlay: null,
		};
	}
	if (docked) {
		return {
			...base,
			column: {
				...content(),
				defaultSize: `${layout.width}px`,
				id: FILE_BAR_PANEL_ID,
				maxSize: `${FILE_BAR_WIDTH.maximum}px`,
				minSize: minimumWidth,
				neighborMinSize: areasMinimumWidth ?? undefined,
				onDividerDoubleClick,
				onDividerKeyDown,
				onResize,
				onRowPointerDown: move === undefined ? null : moveDrag.onRowPointerDown,
				panelReference,
			},
			floating: null,
			overlay: null,
		};
	}
	if (!overlayShown) return { ...base, column: null, floating: null, overlay: null };
	const overlayContent = {
		...content(),
		onKeyDown: onOverlayKeyDown,
		onScrimPointerDown: onOverlayScrimPointerDown,
		placed: placedFromOverlay,
		width: layout.width,
	};
	if (mobile) {
		return {
			...base,
			column: null,
			floating: null,
			overlay: { ...overlayContent, fill: true, inlineEnd: 0, inlineStart: 0 },
		};
	}
	return {
		...base,
		column: null,
		floating: null,
		overlay: {
			...overlayContent,
			fill: false,
			inlineEnd: overlaySpan.end,
			inlineStart: overlaySpan.start,
		},
	};
}
