export { TabStrip } from './TabStrip';
export {
	TAB_STRIP_ACTION_IDS,
	type TabCloseInput,
	type TabSelectionInput,
} from './actions/tab-strip-action-contracts';
export type {
	TabStripArrangementChange,
	TabStripChangeCallback,
	TabStripCloseCallback,
	TabStripDragDetach,
	TabStripGroupNameRequest,
	TabStripMessages,
	TabStripNewTabRequest,
	TabStripTabCreationIntent,
	TabStripSelectCallback,
	TabStripNewTabChoice,
	TabStripNewTabSection,
	TabStatusAdornment,
	TabStatusAdornmentKind,
	TabTitleMark,
} from './TabStrip';
export { TabStripOrientation } from './types/tab-strip-types';
export { TabModel, type TabData } from './model/tab-model';
// A host that answers the strip's choices and moves itself makes them in its model as the strip does.
export { applyTabMove } from './model/applyTabMove';
export { applyTabSelection } from './model/applyTabSelection';
// A host whose row holds the Tabs of two authorities tells each its own part of a drag.
export { describeTabDragRelease } from './model/describeTabDragRelease';
export { getTabCloseTargets } from './model/tab-close-targets';
// A host that puts more into the strip's row leaves the strip the room these say.
export { HORIZONTAL_STRIP_SPACE } from './utils/horizontal-strip-space';
// A host that draws one Tab outside the strip draws its icon and title as the strip does.
export { TabIcon } from './components/tab-strip-view/components/tab-button/components/tab-icon/TabIcon';
export { getVisibleTabTitle } from './components/tab-strip-view/components/tab-button/utils/getVisibleTabTitle';
// A host that offers the New Tab menu outside the strip draws it as the strip does, and one that
// draws its rows itself lists and keeps them by the same rules.
export { TabStripNewTabMenu } from './components/tab-strip-view/components/tab-strip-context-menu/components/tab-strip-new-tab-menu/TabStripNewTabMenu';
export { findNewTabChoices, withLaterNewTabChoices } from './utils/new-tab-choices';
