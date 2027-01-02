import type {
	ActionAvailability,
	ActionExecution,
	ActionExecutionContext,
	ActionInvocationSource,
	ActionResult,
	ActionRuntime,
	ActionScope,
} from '@orchbee/actions';
import type { ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { TabSelectionInput } from '../actions/tab-strip-action-contracts';
import type { TabHoverCardController } from '../components/tab-strip-view/components/hover-card/model/tab-hover-card-controller';
import type { HoverCardThumbnailSource } from '../components/tab-strip-view/components/hover-card/model/TabHoverCardThumbnailObserver';
import type { TabData, TabGroupColor, TabModel } from '../model/tab-model';
import type { TabCloseSource } from '../layout/tab-closing-mode';
import type { TabStripOrientation } from './tab-strip-types';

export interface TabStripNewTabRequest {
	readonly groupId: string | null;
	readonly index?: number | undefined;
	readonly source: ActionInvocationSource;
}

export type TabStripTabCreationIntent =
	| {
			readonly groupId: string | null;
			readonly index?: number | undefined;
			readonly kind: 'new-tab';
	  }
	| { readonly kind: 'new-group' }
	| { readonly kind: 'duplicate'; readonly tabIds: readonly string[] };

interface TabStripCloseRequest {
	readonly closeSource: TabCloseSource;
	/** Tell the strip when the accepted close takes its Tab out of view. */
	readonly markLeft?: (() => void) | undefined;
	readonly tabIds: readonly string[];
}

export type TabStripCloseCallback = (
	context: ActionExecutionContext,
	request: TabStripCloseRequest,
) => ActionResult<void> | Promise<ActionResult<void>>;

export type TabStripSelectCallback = (
	context: ActionExecutionContext,
	input: TabSelectionInput,
) => ActionResult<void> | Promise<ActionResult<void>>;

/** How Tabs are arranged, in the words an authority that decides them for every Client can apply. */
export type TabStripArrangementChange =
	| { readonly direction: -1 | 1; readonly groupId: string; readonly kind: 'group-moved' }
	| { readonly groupId: string; readonly kind: 'group-ungrouped' }
	| {
			readonly color?: TabGroupColor | undefined;
			readonly groupId: string;
			readonly kind: 'group-updated';
			readonly title?: string | undefined;
	  }
	| {
			/** Moving onto a collapsed group goes past it, because none of its members are showing. */
			readonly adjacentGroupCollapsed: boolean;
			readonly direction: 'first' | 'last' | 'next' | 'previous';
			readonly kind: 'tab-moved';
			readonly tabId: string;
	  }
	| {
			/** A group that was dragged whole keeps its identity, so null never dissolves it. */
			readonly groupId: string | null;
			/** A boundary in `sourceOrder`, so it says nothing about any later order. */
			readonly insertIndex: number;
			readonly kind: 'tabs-dragged';
			readonly sourceOrder: readonly string[];
			readonly tabIds: readonly string[];
	  }
	| {
			readonly groupId: string | null;
			readonly kind: 'tabs-group-set';
			readonly tabIds: readonly string[];
	  }
	| {
			readonly color: TabGroupColor;
			readonly kind: 'tabs-grouped';
			readonly tabIds: readonly string[];
			/** Blank leaves the group unnamed. */
			readonly title: string;
	  }
	| {
			readonly kind: 'tabs-pinned-set';
			readonly pinned: boolean;
			readonly tabIds: readonly string[];
	  };

export type TabStripChange =
	| TabStripArrangementChange
	| { readonly kind: 'tab-created-in-new-group' }
	| { readonly kind: 'tabs-duplicated'; readonly tabIds: readonly string[] };

export type TabStripChangeCallback = (
	context: ActionExecutionContext,
	change: TabStripChange,
) => ActionResult<void> | Promise<ActionResult<void>>;

/** One way the New Tab button's menu offers to start a Tab, such as a saved launch profile. */
export interface TabStripNewTabChoice {
	readonly icon: ProductIconName;
	/** A mark drawn in the icon's place, such as an Agent's product mark, in the icon's box. */
	readonly leadingMark?: ReactNode;
	readonly id: string;
	readonly label: string;
	/** Trailing words, such as the mark on the choice the button's own click already makes. */
	readonly note?: string | undefined;
	/** What else a search finds it by, such as the command an Agent is started with. */
	readonly otherNames?: readonly string[] | undefined;
	readonly select: () => void;
}

/** A section's less used choices, in a submenu that one row at the section's end opens. */
interface TabStripNewTabMore {
	readonly choices: readonly TabStripNewTabChoice[];
	readonly icon: ProductIconName;
	readonly label: string;
	/** The words of the search field above the choices, for more of them than a list shows at once. */
	readonly search?: { readonly emptyLabel: string; readonly label: string } | undefined;
}

/** One group of the New Tab button's menu, drawn after a separator when another group precedes it. */
export interface TabStripNewTabSection {
	readonly choices: readonly TabStripNewTabChoice[];
	readonly id: string;
	/** The group's accessible name, where its rows' marks already say what they are. */
	readonly label?: string | undefined;
	readonly more?: TabStripNewTabMore | undefined;
	/**
	 * Called as the menu opens, with or without choices here, and by a right-click on the New Tab button
	 * that opens none for want of a second choice, so that a host whose choices come from a lookup can
	 * look again. A host that draws the menu itself calls it.
	 */
	readonly onMenuOpen?: (() => void) | undefined;
}

/**
 * A started drag that left the strip by more than the detach distance, which the strip offers its host
 * as Chromium's TabDragController detaches a drag from its strip.
 */
export interface TabStripDragDetach {
	/** The group whose header the drag holds, which carries all its Tabs; null for a drag of Tabs. */
	readonly groupId: string | null;
	/** The pointer's move that left the strip, whose button is still down. */
	readonly pointer: PointerEvent;
	/**
	 * Puts the Tabs back in the strip at `index`, a boundary in its order as it stands, as a drag that
	 * never left would: a group whole, a Tab in its own group where it lands beside the rest of it and
	 * else in none, telling `onTabsChange` the same change.
	 */
	readonly returnTo: (index: number) => void;
	/** The Tabs the drag carries, in the strip's order. */
	readonly tabIds: readonly string[];
}

/**
 * New group… and a group's Rename ask the composing application for a name, prefilled with `title`.
 * `commit` runs the Tab Strip Action with the name as typed, blank included; a cancelled request
 * never calls it.
 */
export interface TabStripGroupNameRequest {
	readonly commit: (title: string) => void;
	readonly kind: 'create' | 'rename';
	/** The group being renamed, or the Tabs a new group would hold, so a request whose target leaves can end. */
	readonly target:
		| { readonly groupId: string; readonly kind: 'group' }
		| { readonly kind: 'tabs'; readonly tabIds: readonly string[] };
	readonly title: string;
}

export type TabStatusAdornmentKind =
	| 'active'
	| 'attention'
	| 'success'
	| 'error'
	| 'degraded'
	| 'idle';

export interface TabStatusAdornment {
	/** Host-owned semantic symbol; when present it occupies the leading identity slot. */
	readonly glyph?: string | undefined;
	/**
	 * Host-owned status mark drawn in the leading identity slot in place of `glyph`. A mark is a
	 * complete drawing: the strip adds no kind color or animation to it and draws no status dot beside
	 * it, so its own tone stands. A text symbol belongs in `glyph`, which the strip colors by `kind`.
	 * When both are set, `mark` wins.
	 */
	readonly mark?: ReactNode | undefined;
	readonly accessibleLabel: string;
	readonly icon: ReactNode;
	readonly kind: TabStatusAdornmentKind;
}

/**
 * A host's mark one space after a Tab's title, such as the machine the Tab runs on. It gives way
 * before the title, which then shortens with an ellipsis instead of fading out.
 */
export interface TabTitleMark {
	/** The mark as drawn; as a flex item it gives way first. */
	readonly content: ReactNode;
	/** The mark in words, for the Tab's tooltip and accessible name. */
	readonly label: string;
}

/** Room a horizontal row opens for a Tab from elsewhere. */
export interface TabStripInsertionGap {
	/**
	 * The Tabs the row held as the room was asked for. Another one that comes to stand there takes the
	 * room over; absent, the room stays until it is withdrawn.
	 */
	readonly among?: ReadonlySet<string> | undefined;
	/** The Tab that would stand there, which the room shows; absent, the room is empty. */
	readonly ghost?: { readonly icon: ReactNode; readonly title: string } | undefined;
	/**
	 * The Tab it stands before, by its place in the model's order, never inside a group; the end past
	 * the last one.
	 */
	readonly index: number;
	/** Whether it is as wide as a pinned Tab, which shows its icon alone. */
	readonly pinned: boolean;
}

export interface TabStripOptions {
	actionRuntime?: ActionRuntime | undefined;
	/** Monotonic host request to focus the current roving Tab Strip entry. */
	focusRequest?: number | undefined;
	/** Host-owned stable identity icon keyed by Tab identity. */
	identityIcons?: ReadonlyMap<string, ReactNode> | undefined;
	parentActionScope?: ActionScope | undefined;
	model: TabModel;
	/** Host-owned semantic status keyed by Tab identity. */
	statusAdornments?: ReadonlyMap<string, Readonly<TabStatusAdornment>> | undefined;
	/** Host-owned marks after Tab titles, keyed by Tab identity. */
	titleMarks?: ReadonlyMap<string, TabTitleMark> | undefined;
	/**
	 * Host-owned: the Tabs whose content holds unsaved changes, as the host decides. Each draws a dot
	 * where its close button stands, which gives way to the close glyph under the pointer, as VS
	 * Code's editor tabs do, and keeps that button wherever it has room for one, as if hovered.
	 */
	unsavedTabIds?: ReadonlySet<string> | undefined;
	/**
	 * Host-owned: the Tabs whose content the next one the host opens for a look replaces, as VS Code's
	 * preview editors. Each draws its title in italics, and a double-click on it asks to keep it.
	 */
	previewTabIds?: ReadonlySet<string> | undefined;
	/** A double-click on one of `previewTabIds`, which the host then keeps. */
	onKeepPreviewTab?: ((tabId: string) => void) | undefined;
	/** Set by the host's layout; the strip offers no way to change it. */
	orientation?: TabStripOrientation;
	/**
	 * Whether the keys act on this row, where the host shows several: its active Tab then has the
	 * selection's color along its top.
	 */
	marked?: boolean;
	/** Draws a vertical strip at its collapsed width; the strip offers no control for it. */
	verticalCollapsed?: boolean;
	hoverCardController?: TabHoverCardController;
	getHoverCardThumbnailSource?: (tab: Readonly<TabData>) => HoverCardThumbnailSource<string> | null;
	showHoverCardPreviews?: boolean;
	showHoverCardMemoryUsage?: boolean;
	/** Mirrors the feature-gated tab-group hover card; false uses native title tooltips. */
	showGroupHoverCards?: boolean;
	/**
	 * Shows a Tab's hover card; false names a Tab whose title is cut short or hidden in the shared
	 * Tooltip instead.
	 */
	showTabHoverCards?: boolean;
	showNewTabButton?: boolean;
	/**
	 * Whether a horizontal strip has its New Tab menu's own button after +, while that menu has choices;
	 * absent, it does. Without it, a secondary click on + still opens the menu.
	 */
	showNewTabMenuButton?: boolean | undefined;
	horizontalFrameCondensed?: boolean;
	/**
	 * Mirrors ui::TouchUiController's touch-optimized tab metrics. A vertical strip's rows, group
	 * headers, and pinned tiles then take a 44 px target with a 2 px gap between rows.
	 */
	touchUi?: boolean;
	/**
	 * A vertical strip that fills its host's inline size, as a full-window Tab list does, instead of
	 * taking its own expanded or collapsed width. The host keeps it expanded.
	 */
	verticalFill?: boolean;
	/** Mirrors current Chrome tab decluttering; pass false for legacy channels. */
	tabStripDeclutter?: boolean;
	/** Host bridge for Chromium's immersive-reveal drag lock lifecycle. */
	onDraggingChange?: ((dragging: boolean) => void) | undefined;
	/**
	 * Offers the host a started drag once it leaves the strip by more than Chromium's 15 px detach
	 * magnetism across the strip, or at all along it. A host that answers true carries the drag on
	 * from there: the strip puts its Tabs back where the drag found them and ends its own drag, whose
	 * release then selects nothing. A host that answers false leaves the drag to the strip, which asks
	 * again on the next move outside it. Absent, a drag stays in the strip.
	 */
	onDragDetach?: ((detach: TabStripDragDetach) => boolean) | undefined;
	/** Host bridge for BrowserCommandController::TabKeyboardFocusChangedTo. */
	onTabKeyboardFocusChanged?: (tabId: string | null) => void;
	ariaLabel?: string;
	onNewTab?: ((request: TabStripNewTabRequest) => ActionExecution) | undefined;
	/**
	 * What a plain primary double click on the strip's own blank space starts, where the host's row
	 * starts something other than the Tab of its New Tab button; absent, it starts that Tab.
	 */
	onBlankDoubleClick?: (() => void) | undefined;
	getTabCreationAvailability?:
		| ((intent: TabStripTabCreationIntent) => ActionAvailability)
		| undefined;
	onCloseTabs?: TabStripCloseCallback | undefined;
	onSelectTab?: TabStripSelectCallback | undefined;
	/**
	 * Present when another authority decides this collection. The strip then says what the person
	 * asked for instead of changing its model, and shows the answer as a new `model`. A dragged
	 * arrangement stays on screen until the result settles, and returns unless it completed.
	 */
	onTabsChange?: TabStripChangeCallback | undefined;
	onSetTabTitle?: ((tabId: string) => void) | undefined;
	/**
	 * Whether a Tab's menu offers to rename it while `onSetTabTitle` is present; absent, every Tab's
	 * does.
	 */
	offersTabTitle?: ((tabId: string) => boolean) | undefined;
	/**
	 * The host's own rows for the Tab a Tab menu opened on, which the menu shows after its group rows
	 * and before its close rows; a choice among them closes the menu as any row does.
	 */
	tabMenuItems?: ((tabId: string) => ReactNode) | undefined;
	/**
	 * The host's own rows for the group a group menu opened on, which the menu shows first; a choice
	 * among them closes the menu as any row does.
	 */
	groupMenuItems?: ((groupId: string) => ReactNode) | undefined;
	/** Absent, New group… and a group's Rename are not offered. */
	onNameGroup?: ((request: TabStripGroupNameRequest) => void) | undefined;
	/**
	 * Whether a Tab's menu offers to put its Tabs in a group, another one or a new one; absent, it
	 * does. Without it, the groups the model holds still show, and their Tabs still leave them.
	 */
	offerGroups?: boolean | undefined;
	/**
	 * The Tabs that stand in no group, such as those the authority of the groups does not hold: a drag
	 * that takes one along passes a group whole instead of joining it.
	 */
	ungroupedTabIds?: ReadonlySet<string> | undefined;
	/**
	 * The Tabs a drag that left a horizontal row takes along, which the row shows faded where they
	 * stand, since a release moves them rather than copies them.
	 */
	carriedTabIds?: ReadonlySet<string> | undefined;
	/**
	 * Where a horizontal row opens room, as wide as a new Tab, for a Tab that a drag from elsewhere
	 * would put there. The Tabs move aside as they move for a Tab that opens, and back as it closes.
	 * Absent or null, the row opens none.
	 */
	insertionGap?: TabStripInsertionGap | null | undefined;
	onNewTabButtonPressed?: () => void;
	/**
	 * The New Tab button's menu, section by section. The button's own click already starts a Tab, so
	 * the menu opens only when its sections hold two choices or more together. A section without
	 * choices is not drawn. The menu keeps the choices it opened with until it closes.
	 */
	newTabSections?: readonly TabStripNewTabSection[] | undefined;
}
