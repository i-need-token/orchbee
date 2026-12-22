import type {
	Dispatch,
	MouseEvent as ReactMouseEvent,
	PointerEvent as ReactPointerEvent,
	RefObject,
	SetStateAction,
} from 'react';
import type { HoverCardThumbnailSnapshot } from '../components/tab-strip-view/components/hover-card/model/TabHoverCardThumbnailRuntime';
import type {
	TabHoverCardSnapshot,
	HoverCardUpdateType,
} from '../components/tab-strip-view/components/hover-card/model/tab-hover-card-controller';
import type { TabData, TabGroupData, TabModel, TabModelSnapshot } from '../model/tab-model';
import type { TabBoundsResult } from '../layout/calculateTabBounds';
import type { TabCloseSource } from '../layout/tab-closing-mode';
import type { Rect } from '../utils/rectRight';
import type { TabStripOrientation } from './tab-strip-types';
import type { TabGroupEditorBubbleTracker } from '../model/TabGroupEditorBubbleTracker';
import type { TabCollectionAnimationRuntime } from '../utils/TabCollectionAnimationRuntime';
import type { TabStripInsertionGap, TabStripOptions } from './tab-strip-options';
import type { DragState, HoverState, MenuState, VisualItem } from '../utils/tab-strip-internals';
import type { TabStripActions } from './tab-strip-actions';
import type { TabStripRovingItem } from '../accessibility/tab-strip-roving-focus';

export interface TabStripViewModel {
	readonly actions: TabStripActions;
	readonly identityIcons: NonNullable<TabStripOptions['identityIcons']>;
	readonly model: TabModel;
	readonly statusAdornments: NonNullable<TabStripOptions['statusAdornments']>;
	readonly titleMarks: NonNullable<TabStripOptions['titleMarks']>;
	readonly unsavedTabIds: NonNullable<TabStripOptions['unsavedTabIds']>;
	readonly previewTabIds: NonNullable<TabStripOptions['previewTabIds']>;
	readonly onKeepPreviewTab: TabStripOptions['onKeepPreviewTab'];
	readonly orientation: TabStripOrientation;
	readonly activeTabStandsOut: boolean;
	readonly marked: boolean;
	/** What a horizontal strip as wide as its content needs at full widths; null for any other. */
	readonly naturalInlineSize: number | null;
	readonly verticalCollapsed: boolean;
	readonly showHoverCardPreviews: boolean;
	readonly showHoverCardMemoryUsage: boolean;
	readonly showGroupHoverCards: boolean;
	readonly showTabHoverCards: boolean;
	readonly showNewTabButton: boolean;
	readonly horizontalFrameCondensed: boolean;
	readonly touchUi: boolean;
	readonly verticalFill: boolean;
	readonly tabStripDeclutter: boolean;
	readonly onTabKeyboardFocusChanged: TabStripOptions['onTabKeyboardFocusChanged'];
	readonly onRovingFocusChanged: (key: TabStripRovingItem['key'] | null) => void;
	readonly onRovingFocusExited: () => void;
	readonly rovingFocusKey: TabStripRovingItem['key'] | null;
	readonly onSetTabTitle: TabStripOptions['onSetTabTitle'];
	readonly offersTabTitle: TabStripOptions['offersTabTitle'];
	readonly tabMenuItems: TabStripOptions['tabMenuItems'];
	readonly groupMenuItems: TabStripOptions['groupMenuItems'];
	readonly onNameGroup: TabStripOptions['onNameGroup'];
	readonly offerGroups: boolean;
	readonly newTabSections: TabStripOptions['newTabSections'];
	/** Whether the New Tab menu holds choices beyond what + starts. */
	readonly newTabMenuAvailable: boolean;
	/** Whether a horizontal strip has the button that opens that menu. */
	readonly newTabMenuButtonShown: boolean;
	readonly ariaLabel: string;
	readonly snapshot: TabModelSnapshot;
	readonly verticalTabCountTransitionSuppressed: boolean;
	readonly horizontal: boolean;
	readonly stripRef: RefObject<HTMLDivElement | null>;
	readonly horizontalTrackRef: RefObject<HTMLDivElement | null>;
	/** How far a horizontal row that overflows is scrolled past its start. */
	readonly horizontalScrollOffset: number;
	/** The width that shows a horizontal row's items while they overflow it, or null while they fit. */
	readonly horizontalClipWidth: number | null;
	/** The Tabs a drag that left the row takes along. */
	readonly carriedTabIds: ReadonlySet<string>;
	/** Where a horizontal row has room open for a Tab from elsewhere; null without any. */
	readonly insertionBounds: Rect | null;
	/** What that room is for. */
	readonly insertionGap: TabStripInsertionGap | null;
	/** Whether a horizontal row moves to its scroll offset at the pace its items move. */
	readonly horizontalGlides: boolean;
	/** Whether a horizontal row's items go on past the end of what it shows. */
	readonly horizontalGoesOnAfter: boolean;
	/** Whether a horizontal row's items go on before the start of what it shows. */
	readonly horizontalGoesOnBefore: boolean;
	/** Scrolls a horizontal row until the Tab or group header the keyboard reached shows. */
	readonly revealRovingItem: (key: TabStripRovingItem['key']) => void;
	readonly size: Readonly<{ width: number; height: number }>;
	readonly items: VisualItem[];
	readonly horizontalAnimationRuntimeRef: RefObject<TabCollectionAnimationRuntime | null>;
	readonly menu: MenuState | null;
	readonly setMenu: Dispatch<SetStateAction<MenuState | null>>;
	readonly hover: HoverState | null;
	readonly drag: DragState | null;
	readonly tabClosingMode: {
		width: number;
		source: Exclude<TabCloseSource, 'non-ui'>;
	} | null;
	readonly announcement: { text: string; sequence: number };
	readonly groupEditorTracker: TabGroupEditorBubbleTracker;
	readonly openGroupEditor: (id: string, x: number, y: number) => void;
	readonly hoverCardSnapshot: TabHoverCardSnapshot;
	readonly thumbnailSnapshot: HoverCardThumbnailSnapshot<string>;
	readonly requestCloseTabs: (tabIds: readonly string[], source?: TabCloseSource) => void;
	readonly expandedHeaderDragGroupId: string | null;
	readonly horizontalLayout: TabBoundsResult | null;
	readonly clearHover: (updateType?: HoverCardUpdateType) => void;
	readonly updateHoverForElement: (
		element: HTMLElement,
		id: string,
		updateType: HoverCardUpdateType,
		kind?: HoverState['kind'],
	) => void;
	readonly onTabMouseEnter: (event: ReactMouseEvent<HTMLDivElement>, tabId: string) => void;
	readonly onGroupMouseEnter: (event: ReactMouseEvent<HTMLDivElement>, groupId: string) => void;
	readonly onTabPointerDown: (
		event: ReactPointerEvent<HTMLDivElement>,
		tab: Readonly<TabData>,
	) => void;
	readonly onGroupPointerDown: (
		event: ReactPointerEvent<HTMLDivElement>,
		group: Readonly<TabGroupData>,
	) => void;
	readonly repositionDragAfterScroll: () => void;
	readonly toggleGroupFromHeader: (
		groupId: string,
		source?: 'mouse' | 'touch' | 'keyboard',
	) => void;
	readonly onGroupKeyDown: (event: React.KeyboardEvent<HTMLDivElement>, groupId: string) => void;
	readonly onTabKeyDown: (event: React.KeyboardEvent, tabId: string) => void;
	readonly onTabKeyUp: (event: React.KeyboardEvent, tabId: string) => void;
	readonly addTab: () => void;
	readonly finishHorizontalDragSettle: () => void;
	readonly paintedHorizontalBounds: (index: number) => Rect | undefined;
	readonly settleTargetLeft: number | null;
}
