import {
	codeEditorMessages,
	fileBarMessages,
	fileExplorerMessages,
	fileOverlayMessages,
	fileSearchMessages,
	keyboardShortcutMessages,
	markdownPreviewMessages,
	sourceControlMessages,
} from '@orchbee/i18n';
import type { KeyboardShortcutChord } from '@orchbee/keyboard-shortcuts';

import { CODE_EDITOR_ACTION_IDS, codeEditorCommandActionId } from '../../code-editor';
import { FILE_EXPLORER_ACTION_IDS } from '../../file-explorer-actions';
import {
	FILE_OVERLAY_ACTION_IDS,
	FILE_OVERLAY_BREADCRUMBS_ACTION_IDS,
	FILE_OVERLAY_DIFF_ACTION_IDS,
	FILE_OVERLAY_GIT_ACTION_IDS,
	FILE_OVERLAY_IMAGE_ACTION_IDS,
	FILE_OVERLAY_MARKDOWN_ACTION_IDS,
	FILE_OVERLAY_QUICK_DIFF_ACTION_IDS,
} from '../../file-overlay';
import {
	FILE_SEARCH_ACTION_IDS,
	SEARCH_EDITOR_ACTION_IDS,
	SEARCH_EDITOR_OPEN_ACTION_IDS,
} from '../../file-search-actions';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchTabPositionInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import {
	chord,
	type WorkbenchScopedShortcutBinding,
	type WorkbenchScopedShortcutDefinition,
	type WorkbenchScopedShortcutName,
} from '../utils/workbench-shortcuts';

/**
 * The File Bar family's shortcuts. They exist only where the File Bar is offered, in its host's
 * chunk; the modules that own their Actions declare them here, and the host hands them to Settings
 * and conflict checks, which list every binding.
 */
const WORKBENCH_SCOPED_SHORTCUTS = {
	// VS Code's Toggle Secondary Side Bar keys, outside the File Bar.
	fileBarToggle: {
		actionId: WORKBENCH_ACTION_IDS.toggleFileBar,
		defaults: {
			apple: [chord('KeyB', ['alt', 'mod'])],
			standard: [chord('KeyB', ['alt', 'mod'])],
		},
		name: { message: fileBarMessages.toggle },
		scope: 'shell',
		shortcutId: 'workbench.file-bar.toggle',
	},
	// VS Code's Toggle Side Bar keys, inside the File Bar or the file overlay.
	fileBarToggleInFileBar: {
		actionId: WORKBENCH_ACTION_IDS.toggleFileBar,
		defaults: {
			apple: [chord('KeyB', ['mod'])],
			standard: [chord('KeyB', ['mod'])],
		},
		name: { message: fileBarMessages.toggle },
		scope: 'file-bar',
		shortcutId: 'workbench.file-bar.toggle.in-file-bar',
	},
	// VS Code's keys for its Side Bar and the views in it, which elsewhere split the Panel, start an
	// Agent or reset the terminal's font size.
	fileBarFocus: {
		actionId: WORKBENCH_ACTION_IDS.focusFileBar,
		defaults: {
			apple: [chord('Digit0', ['mod'])],
			standard: [chord('Digit0', ['mod'])],
		},
		name: { message: fileBarMessages.focus },
		scope: 'file-bar',
		shortcutId: WORKBENCH_ACTION_IDS.focusFileBar,
	},
	fileBarShowExplorer: {
		actionId: WORKBENCH_ACTION_IDS.showExplorer,
		defaults: {
			apple: [chord('KeyE', ['mod', 'shift'])],
			standard: [chord('KeyE', ['mod', 'shift'])],
		},
		name: { message: fileBarMessages.showExplorer },
		scope: 'file-bar',
		shortcutId: WORKBENCH_ACTION_IDS.showExplorer,
	},
	fileBarFocusOpenEditors: {
		actionId: WORKBENCH_ACTION_IDS.focusOpenEditors,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyE', [])],
			standard: [chord('KeyK', ['mod']), chord('KeyE', [])],
		},
		name: { message: fileBarMessages.focusOpenEditors },
		scope: 'file-bar',
		shortcutId: WORKBENCH_ACTION_IDS.focusOpenEditors,
	},
	// VS Code's list.showHover, for the list of the File Bar or the overlay that has the keys; an
	// editor's Show or Focus Hover has the same keys in its text.
	fileBarShowListHover: {
		actionId: WORKBENCH_ACTION_IDS.showListHover,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyI', ['mod'])],
			standard: [chord('KeyK', ['mod']), chord('KeyI', ['mod'])],
		},
		name: { message: fileBarMessages.showListHover },
		scope: 'file-bar',
		shortcutId: WORKBENCH_ACTION_IDS.showListHover,
	},
	fileBarShowSourceControl: {
		actionId: WORKBENCH_ACTION_IDS.showSourceControl,
		defaults: {
			apple: [chord('KeyG', ['control', 'shift'])],
			standard: [chord('KeyG', ['mod', 'shift'])],
		},
		name: { message: fileBarMessages.showSourceControl },
		scope: 'file-bar',
		shortcutId: WORKBENCH_ACTION_IDS.showSourceControl,
	},
	// VS Code's Show All Commands key, which opens Action search on Actions in place of Monaco's
	// command palette.
	actionsSearchInFileBar: {
		actionId: WORKBENCH_ACTION_IDS.openSearch,
		defaults: {
			apple: [chord('F1', [])],
			standard: [chord('F1', [])],
		},
		input: { filter: 'actions' },
		name: { message: keyboardShortcutMessages.actionsSearch },
		scope: 'file-bar',
		shortcutId: 'workbench.search.actions.open.in-file-bar',
	},
	// VS Code zooms the window with these keys; inside the File Bar or the file overlay they change the
	// editors' font size, as Increase and Decrease Editor Font Size do, and the terminals keep theirs.
	codeEditorFontZoomIn: {
		actionId: CODE_EDITOR_ACTION_IDS.fontZoomIn,
		defaults: {
			apple: [chord('Equal', ['mod'])],
			standard: [chord('Equal', ['mod'])],
		},
		name: { message: codeEditorMessages.fontZoomIn },
		scope: 'file-bar',
		shortcutId: 'code-editor.font-zoom-in',
	},
	codeEditorFontZoomOut: {
		actionId: CODE_EDITOR_ACTION_IDS.fontZoomOut,
		defaults: {
			apple: [chord('Minus', ['mod'])],
			standard: [chord('Minus', ['mod'])],
		},
		name: { message: codeEditorMessages.fontZoomOut },
		scope: 'file-bar',
		shortcutId: 'code-editor.font-zoom-out',
	},
	// Over an image the same keys zoom it.
	imageZoomIn: {
		actionId: FILE_OVERLAY_IMAGE_ACTION_IDS.zoomIn,
		defaults: {
			apple: [chord('Equal', ['mod'])],
			standard: [chord('Equal', ['mod'])],
		},
		name: { message: codeEditorMessages.imageZoomInShortcut },
		scope: 'file-overlay',
		shortcutId: FILE_OVERLAY_IMAGE_ACTION_IDS.zoomIn,
	},
	imageZoomOut: {
		actionId: FILE_OVERLAY_IMAGE_ACTION_IDS.zoomOut,
		defaults: {
			apple: [chord('Minus', ['mod'])],
			standard: [chord('Minus', ['mod'])],
		},
		name: { message: codeEditorMessages.imageZoomOutShortcut },
		scope: 'file-overlay',
		shortcutId: FILE_OVERLAY_IMAGE_ACTION_IDS.zoomOut,
	},
	// VS Code's Find and Replace keys, which open the active editor's find from outside it; in an editor
	// they are Monaco's own.
	codeEditorFind: {
		actionId: CODE_EDITOR_ACTION_IDS.find,
		defaults: {
			apple: [chord('KeyF', ['mod'])],
			standard: [chord('KeyF', ['mod'])],
		},
		name: { message: codeEditorMessages.find },
		scope: 'file-bar',
		shortcutId: CODE_EDITOR_ACTION_IDS.find,
	},
	codeEditorReplace: {
		actionId: CODE_EDITOR_ACTION_IDS.replace,
		defaults: {
			apple: [chord('KeyF', ['alt', 'mod'])],
			standard: [chord('KeyH', ['mod'])],
		},
		name: { message: codeEditorMessages.replace },
		scope: 'file-bar',
		shortcutId: CODE_EDITOR_ACTION_IDS.replace,
	},
	// VS Code's Undo and Redo keys, which act on the active editor from outside it, unless a text field
	// has the keys, or the Explorer has file operations to undo or redo; in an editor they are Monaco's
	// own.
	codeEditorUndo: {
		actionId: CODE_EDITOR_ACTION_IDS.undo,
		defaults: {
			apple: [chord('KeyZ', ['mod'])],
			standard: [chord('KeyZ', ['mod'])],
		},
		name: { message: codeEditorMessages.undo },
		scope: 'file-bar',
		shortcutId: CODE_EDITOR_ACTION_IDS.undo,
	},
	codeEditorRedo: {
		actionId: CODE_EDITOR_ACTION_IDS.redo,
		defaults: {
			apple: [chord('KeyZ', ['mod', 'shift'])],
			standard: [chord('KeyY', ['mod'])],
		},
		name: { message: codeEditorMessages.redo },
		scope: 'file-bar',
		shortcutId: CODE_EDITOR_ACTION_IDS.redo,
	},
	// Redo's second key in VS Code off a Mac.
	codeEditorRedoShiftKey: {
		actionId: CODE_EDITOR_ACTION_IDS.redo,
		defaults: { standard: [chord('KeyZ', ['mod', 'shift'])] },
		name: { message: codeEditorMessages.redo },
		scope: 'file-bar',
		shortcutId: 'code-editor.redo.shift-key',
	},
	codeEditorToggleWordWrap: {
		actionId: CODE_EDITOR_ACTION_IDS.toggleWordWrap,
		defaults: {
			apple: [chord('KeyZ', ['alt'])],
			standard: [chord('KeyZ', ['alt'])],
		},
		name: { message: codeEditorMessages.toggleWordWrap },
		scope: 'file-bar',
		shortcutId: CODE_EDITOR_ACTION_IDS.toggleWordWrap,
	},
	// VS Code's Go to Line/Column keys, which hold the Control key on a Mac as well, and its Change
	// Language Mode keys, inside the File Bar or the file overlay as the editor keys that follow.
	codeEditorGoToLine: {
		actionId: FILE_OVERLAY_ACTION_IDS.goToLine,
		defaults: {
			apple: [chord('KeyG', ['control'])],
			standard: [chord('KeyG', ['mod'])],
		},
		name: { message: fileOverlayMessages.goToLine },
		scope: 'file-bar',
		shortcutId: FILE_OVERLAY_ACTION_IDS.goToLine,
	},
	codeEditorChangeLanguageMode: {
		actionId: FILE_OVERLAY_ACTION_IDS.changeLanguageMode,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyM', [])],
			standard: [chord('KeyK', ['mod']), chord('KeyM', [])],
		},
		name: { message: fileOverlayMessages.changeLanguageMode },
		scope: 'file-bar',
		shortcutId: FILE_OVERLAY_ACTION_IDS.changeLanguageMode,
	},
	// VS Code's editor keys follow, inside the File Bar or the file overlay, as VS Code's work with
	// focus in its side bar. Toggle Maximize Editor Group:
	fileOverlayToggleFull: {
		actionId: WORKBENCH_ACTION_IDS.toggleFileOverlayFull,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyM', ['mod'])],
			standard: [chord('KeyK', ['mod']), chord('KeyM', ['mod'])],
		},
		name: { message: fileOverlayMessages.toggleFull },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tier.toggle-full',
	},
	// Close All Editor Groups, which closes VS Code's one editor group with every tab in it.
	fileOverlayClose: {
		actionId: WORKBENCH_ACTION_IDS.closeFileOverlay,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyW', ['mod', 'shift'])],
			standard: [chord('KeyK', ['mod']), chord('KeyW', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.closeOverlay },
		scope: 'file-bar',
		shortcutId: 'file-overlay.overlay.close',
	},
	// VS Code's Save keys, which save the file even without unsaved edits.
	fileTabSave: {
		actionId: WORKBENCH_ACTION_IDS.saveFileOverlayTab,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyS', ['mod'])],
			standard: [chord('KeyS', ['mod'])],
		},
		name: { message: fileOverlayMessages.save },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.save',
	},
	// VS Code's New Untitled Text File keys, which only the File Bar and the overlay take, so that a
	// terminal keeps them.
	fileTabNewUntitled: {
		actionId: WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab,
		defaults: {
			apple: [chord('KeyN', ['mod'])],
			standard: [chord('KeyN', ['mod'])],
		},
		name: { message: fileOverlayMessages.newUntitledFile },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.new-untitled',
	},
	// VS Code's Save As keys.
	fileTabSaveAs: {
		actionId: WORKBENCH_ACTION_IDS.saveFileOverlayTabAs,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyS', ['mod', 'shift'])],
			standard: [chord('KeyS', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.saveAs },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.save-as',
	},
	// VS Code's Save All keys: its Windows keys on the standard platform, which Linux shares.
	fileTabSaveAll: {
		actionId: WORKBENCH_ACTION_IDS.saveAllFileOverlayTabs,
		defaults: {
			apple: [chord('KeyS', ['alt', 'mod'])],
			standard: [chord('KeyK', ['mod']), chord('KeyS', [])],
		},
		name: { message: fileOverlayMessages.saveAll },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.save-all',
	},
	// VS Code's Save without Formatting keys: its Windows keys on the standard platform, as Save All's.
	fileTabSaveWithoutFormatting: {
		actionId: WORKBENCH_ACTION_IDS.saveFileOverlayTabWithoutFormatting,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyS', [])],
			standard: [chord('KeyK', ['mod']), chord('KeyS', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.saveWithoutFormatting },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.save-without-formatting',
	},
	// VS Code's Compare Active File with Saved keys.
	fileTabCompareWithSaved: {
		actionId: WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSaved,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyD', [])],
			standard: [chord('KeyK', ['mod']), chord('KeyD', [])],
		},
		name: { message: fileOverlayMessages.compareWithSaved },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.compare-with-saved',
	},
	// VS Code's Reveal in File Explorer keys while no editor has the keys, as the Explorer has them, and
	// the keys of Reveal Active File in File Explorer.
	fileTabRevealInOSOutsideEditors: {
		actionId: WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyR', ['alt', 'mod'])],
			standard: [chord('KeyR', ['alt', 'shift'])],
		},
		name: { message: fileExplorerMessages.openContainingFolder },
		outsideEditors: true,
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.reveal-in-os.outside-editors',
	},
	fileTabRevealInOS: {
		actionId: WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyR', [])],
			standard: [chord('KeyK', ['mod']), chord('KeyR', [])],
		},
		name: { message: fileExplorerMessages.openContainingFolder },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.reveal-in-os',
	},
	// VS Code's Copy Path and Copy Relative Path keys while an editor has the keys, on the standard
	// platform its Windows ones; the Explorer's and the Search view's rows have their own. Then the
	// keys of Copy Path of Active File.
	fileTabCopyPath: {
		actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabPath,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyC', ['alt', 'mod'])],
			standard: [chord('KeyC', ['alt', 'shift'])],
		},
		name: { message: fileOverlayMessages.copyActivePath },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.copy-path',
	},
	fileTabCopyRelativePath: {
		actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyC', ['alt', 'mod', 'shift'])],
			standard: [chord('KeyK', ['mod']), chord('KeyC', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.copyActiveRelativePath },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.copy-relative-path',
	},
	fileTabCopyActivePath: {
		actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabPath,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyP', [])],
			standard: [chord('KeyK', ['mod']), chord('KeyP', [])],
		},
		name: { message: fileOverlayMessages.copyActivePath },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.copy-path.p-key',
	},
	// VS Code's Go Back and Go Forward keys: its Windows keys on the standard platform.
	fileHistoryBack: {
		actionId: WORKBENCH_ACTION_IDS.goBackInFileOverlay,
		defaults: {
			apple: [chord('Minus', ['control'])],
			standard: [chord('ArrowLeft', ['alt'])],
		},
		name: { message: fileOverlayMessages.goBack },
		scope: 'file-bar',
		shortcutId: 'file-overlay.history.back',
	},
	fileHistoryForward: {
		actionId: WORKBENCH_ACTION_IDS.goForwardInFileOverlay,
		defaults: {
			apple: [chord('Minus', ['control', 'shift'])],
			standard: [chord('ArrowRight', ['alt'])],
		},
		name: { message: fileOverlayMessages.goForward },
		scope: 'file-bar',
		shortcutId: 'file-overlay.history.forward',
	},
	// VS Code's Go to Last Edit Location keys.
	fileHistoryLastEdit: {
		actionId: WORKBENCH_ACTION_IDS.goToLastEditInFileOverlay,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyQ', ['mod'])],
			standard: [chord('KeyK', ['mod']), chord('KeyQ', ['mod'])],
		},
		name: { message: fileOverlayMessages.goToLastEdit },
		scope: 'file-bar',
		shortcutId: 'file-overlay.history.last-edit',
	},
	fileTabClose: {
		actionId: WORKBENCH_ACTION_IDS.closeFileOverlayTab,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyW', ['mod'])],
			standard: [chord('KeyW', ['mod'])],
		},
		name: { message: fileOverlayMessages.closeEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.close',
	},
	// Close Editor's Windows key in VS Code.
	fileTabCloseFunctionKey: {
		actionId: WORKBENCH_ACTION_IDS.closeFileOverlayTab,
		actsOnListedTabs: true,
		defaults: { standard: [chord('F4', ['mod'])] },
		name: { message: fileOverlayMessages.closeEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.close.function-key',
	},
	// VS Code binds Close Other Editors on a Mac only.
	fileTabCloseOthers: {
		actionId: WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs,
		actsOnListedTabs: true,
		defaults: { apple: [chord('KeyT', ['alt', 'mod'])] },
		name: { message: fileOverlayMessages.closeOtherEditors },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.close-others',
	},
	fileTabCloseSaved: {
		actionId: WORKBENCH_ACTION_IDS.closeSavedFileOverlayTabs,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyU', [])],
			standard: [chord('KeyK', ['mod']), chord('KeyU', [])],
		},
		name: { message: fileOverlayMessages.closeSavedEditors },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.close-saved',
	},
	fileTabCloseAll: {
		actionId: WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyW', [])],
			standard: [chord('KeyK', ['mod']), chord('KeyW', [])],
		},
		name: { message: fileOverlayMessages.closeAllEditors },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.close-all',
	},
	// VS Code's Close All Editors keys; with one editor group it closes what Close All does.
	fileTabCloseAllHeldModifier: {
		actionId: WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyW', ['mod'])],
			standard: [chord('KeyK', ['mod']), chord('KeyW', ['mod'])],
		},
		name: { message: fileOverlayMessages.closeAllEditors },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.close-all.held-modifier',
	},
	fileTabReopen: {
		actionId: WORKBENCH_ACTION_IDS.reopenFileOverlayTab,
		defaults: {
			apple: [chord('KeyT', ['mod', 'shift'])],
			standard: [chord('KeyT', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.reopenClosedEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.reopen',
	},
	fileTabSelectNext: {
		actionId: WORKBENCH_ACTION_IDS.selectNextFileOverlayTab,
		defaults: {
			apple: [chord('ArrowRight', ['alt', 'mod'])],
			standard: [chord('PageDown', ['mod'])],
		},
		name: { message: fileOverlayMessages.nextEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.select-next',
	},
	fileTabSelectNextBracket: {
		actionId: WORKBENCH_ACTION_IDS.selectNextFileOverlayTab,
		defaults: { apple: [chord('BracketRight', ['mod', 'shift'])] },
		name: { message: fileOverlayMessages.nextEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.select-next.bracket',
	},
	// VS Code's keys of Open Next Editor in Group, which one group of editors does the same as.
	fileTabSelectNextInGroup: {
		actionId: WORKBENCH_ACTION_IDS.selectNextFileOverlayTab,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('ArrowRight', ['alt', 'mod'])],
			standard: [chord('KeyK', ['mod']), chord('PageDown', ['mod'])],
		},
		name: { message: fileOverlayMessages.nextEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.select-next.in-group',
	},
	fileTabSelectPrevious: {
		actionId: WORKBENCH_ACTION_IDS.selectPreviousFileOverlayTab,
		defaults: {
			apple: [chord('ArrowLeft', ['alt', 'mod'])],
			standard: [chord('PageUp', ['mod'])],
		},
		name: { message: fileOverlayMessages.previousEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.select-previous',
	},
	fileTabSelectPreviousBracket: {
		actionId: WORKBENCH_ACTION_IDS.selectPreviousFileOverlayTab,
		defaults: { apple: [chord('BracketLeft', ['mod', 'shift'])] },
		name: { message: fileOverlayMessages.previousEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.select-previous.bracket',
	},
	// VS Code's keys of Open Previous Editor in Group.
	fileTabSelectPreviousInGroup: {
		actionId: WORKBENCH_ACTION_IDS.selectPreviousFileOverlayTab,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('ArrowLeft', ['alt', 'mod'])],
			standard: [chord('KeyK', ['mod']), chord('PageUp', ['mod'])],
		},
		name: { message: fileOverlayMessages.previousEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.select-previous.in-group',
	},
	fileTabSelect1: fileTabPositionShortcut(1),
	fileTabSelect2: fileTabPositionShortcut(2),
	fileTabSelect3: fileTabPositionShortcut(3),
	fileTabSelect4: fileTabPositionShortcut(4),
	fileTabSelect5: fileTabPositionShortcut(5),
	fileTabSelect6: fileTabPositionShortcut(6),
	fileTabSelect7: fileTabPositionShortcut(7),
	fileTabSelect8: fileTabPositionShortcut(8),
	fileTabSelect9: fileTabPositionShortcut(9),
	fileTabSelectLast: {
		actionId: WORKBENCH_ACTION_IDS.selectLastFileOverlayTab,
		defaults: {
			apple: [chord('Digit0', ['control'])],
			standard: [chord('Digit0', ['alt'])],
		},
		name: { message: fileOverlayMessages.lastEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.select-last',
	},
	fileTabSelectLastDigitNine: {
		actionId: WORKBENCH_ACTION_IDS.selectLastFileOverlayTab,
		defaults: {
			apple: [chord('Digit9', ['mod'])],
			standard: [chord('Digit9', ['mod'])],
		},
		name: { message: fileOverlayMessages.lastEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.select-last.digit-nine',
	},
	fileTabKeep: {
		actionId: WORKBENCH_ACTION_IDS.keepFileOverlayTab,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('Enter', [])],
			standard: [chord('KeyK', ['mod']), chord('Enter', [])],
		},
		name: { message: fileOverlayMessages.keepEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.keep',
	},
	fileTabPin: {
		actionId: WORKBENCH_ACTION_IDS.pinFileOverlayTab,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('Enter', ['shift'])],
			standard: [chord('KeyK', ['mod']), chord('Enter', ['shift'])],
		},
		exclusiveWith: 'file-overlay.tab.unpin',
		name: { message: fileOverlayMessages.pinEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.pin',
	},
	fileTabUnpin: {
		actionId: WORKBENCH_ACTION_IDS.unpinFileOverlayTab,
		actsOnListedTabs: true,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('Enter', ['shift'])],
			standard: [chord('KeyK', ['mod']), chord('Enter', ['shift'])],
		},
		exclusiveWith: 'file-overlay.tab.pin',
		name: { message: fileOverlayMessages.unpinEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.unpin',
	},
	// Move Editor Left and Right; VS Code gives Move Editor to Start and to End no keys.
	fileTabMoveLeft: {
		actionId: WORKBENCH_ACTION_IDS.moveFileOverlayTabLeft,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('ArrowLeft', ['mod', 'shift'])],
			standard: [chord('PageUp', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.moveEditorLeft },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.move-left',
	},
	fileTabMoveRight: {
		actionId: WORKBENCH_ACTION_IDS.moveFileOverlayTabRight,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('ArrowRight', ['mod', 'shift'])],
			standard: [chord('PageDown', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.moveEditorRight },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.move-right',
	},
	// VS Code's quick switch holds the Control key on a Mac as well: Quick Open Previous Recently
	// Used Editor in Group, and Least Recently Used.
	// VS Code's Show All Editors By Appearance keys; its Mac key, with Tab, is none a binding can hold.
	fileTabShowAll: {
		actionId: WORKBENCH_ACTION_IDS.showAllFileOverlayTabs,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyP', ['mod'])],
			standard: [chord('KeyK', ['mod']), chord('KeyP', ['mod'])],
		},
		name: { message: fileOverlayMessages.showAllEditorsByAppearance },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.show-all',
	},
	fileTabQuickOpenPrevious: {
		actionId: WORKBENCH_ACTION_IDS.quickOpenPreviousFileOverlayTab,
		defaults: {
			apple: [chord('Tab', ['control'])],
			standard: [chord('Tab', ['mod'])],
		},
		name: { message: fileOverlayMessages.quickOpenPreviousRecentlyUsedEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.quick-open-previous',
	},
	fileTabQuickOpenLeastRecent: {
		actionId: WORKBENCH_ACTION_IDS.quickOpenLeastRecentFileOverlayTab,
		defaults: {
			apple: [chord('Tab', ['control', 'shift'])],
			standard: [chord('Tab', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.quickOpenLeastRecentlyUsedEditor },
		scope: 'file-bar',
		shortcutId: 'file-overlay.tab.quick-open-least-recent',
	},
	// While the tab picker shows, VS Code's keys that move through it: Quick Open Navigate Next and
	// Previous in Editor Picker.
	fileTabPickerNavigateNext: {
		actionId: WORKBENCH_ACTION_IDS.navigateNextInFileTabPicker,
		defaults: {
			apple: [chord('Tab', ['control'])],
			standard: [chord('Tab', ['mod'])],
		},
		name: { message: fileOverlayMessages.navigateNextInQuickOpen },
		scope: 'quick-input',
		shortcutId: 'file-overlay.tab-picker.navigate-next',
	},
	fileTabPickerNavigatePrevious: {
		actionId: WORKBENCH_ACTION_IDS.navigatePreviousInFileTabPicker,
		defaults: {
			apple: [chord('Tab', ['control', 'shift'])],
			standard: [chord('Tab', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.navigatePreviousInQuickOpen },
		scope: 'quick-input',
		shortcutId: 'file-overlay.tab-picker.navigate-previous',
	},
	// VS Code's Find in Files keys. A Mac's reach a terminal too, as Command keys never go to its
	// program there, and search for its selected text; elsewhere a terminal and its find bar keep
	// Control+Shift+F for Find in terminal.
	findInFiles: {
		actionId: WORKBENCH_ACTION_IDS.findInFiles,
		defaults: { apple: [chord('KeyF', ['mod', 'shift'])] },
		name: { message: fileSearchMessages.findInFiles },
		scope: 'shell',
		shortcutId: 'file-search.find-in-files',
	},
	findInFilesOutsideTerminals: {
		actionId: WORKBENCH_ACTION_IDS.findInFiles,
		defaults: { standard: [chord('KeyF', ['mod', 'shift'])] },
		name: { message: fileSearchMessages.findInFiles },
		scope: 'shell',
		shortcutId: 'file-search.find-in-files.outside-terminals',
		yieldsToTerminal: true,
	},
	// VS Code's Replace in Files keys, which reach a terminal as Find in Files' do.
	replaceInFiles: {
		actionId: WORKBENCH_ACTION_IDS.replaceInFiles,
		defaults: { apple: [chord('KeyH', ['mod', 'shift'])] },
		name: { message: fileSearchMessages.replaceInFiles },
		scope: 'shell',
		shortcutId: 'file-search.replace-in-files',
	},
	replaceInFilesOutsideTerminals: {
		actionId: WORKBENCH_ACTION_IDS.replaceInFiles,
		defaults: { standard: [chord('KeyH', ['mod', 'shift'])] },
		name: { message: fileSearchMessages.replaceInFiles },
		scope: 'shell',
		shortcutId: 'file-search.replace-in-files.outside-terminals',
		yieldsToTerminal: true,
	},
	// VS Code's Focus Next and Previous Search Result keys while its Search view has results, inside the
	// File Bar and the file overlay; a terminal's program takes them, as it takes every function key.
	searchFocusNextResult: {
		actionId: WORKBENCH_ACTION_IDS.focusNextSearchResult,
		defaults: { apple: [chord('F4', [])], standard: [chord('F4', [])] },
		name: { message: fileSearchMessages.focusNextResult },
		scope: 'file-bar',
		shortcutId: WORKBENCH_ACTION_IDS.focusNextSearchResult,
	},
	searchFocusPreviousResult: {
		actionId: WORKBENCH_ACTION_IDS.focusPreviousSearchResult,
		defaults: { apple: [chord('F4', ['shift'])], standard: [chord('F4', ['shift'])] },
		name: { message: fileSearchMessages.focusPreviousResult },
		scope: 'file-bar',
		shortcutId: WORKBENCH_ACTION_IDS.focusPreviousSearchResult,
	},
	// VS Code's Replace All while its Search view has focus with the replace box open, ahead of the
	// window's New Terminal in Current Directory there.
	searchReplaceAll: {
		actionId: FILE_SEARCH_ACTION_IDS.replaceAll,
		defaults: {
			apple: [chord('Enter', ['alt', 'mod'])],
			standard: [chord('Enter', ['alt', 'mod'])],
		},
		name: { message: fileSearchMessages.viewReplaceAll },
		scope: 'file-bar',
		shortcutId: FILE_SEARCH_ACTION_IDS.replaceAll,
	},
	// The results' replace keys while a row has focus: Replace for a match, Replace All for a file or
	// a folder, the latter also with VS Code's second key, ahead of the window's Maximize Panel. The
	// focused row offers one of the three, so each names the next as never offered with it.
	searchReplace: {
		actionId: FILE_SEARCH_ACTION_IDS.replace,
		defaults: {
			apple: [chord('Digit1', ['mod', 'shift'])],
			standard: [chord('Digit1', ['mod', 'shift'])],
		},
		exclusiveWith: FILE_SEARCH_ACTION_IDS.replaceAllInFile,
		name: { message: fileSearchMessages.viewReplace },
		scope: 'widget:search',
		shortcutId: FILE_SEARCH_ACTION_IDS.replace,
	},
	searchReplaceAllInFile: {
		actionId: FILE_SEARCH_ACTION_IDS.replaceAllInFile,
		defaults: {
			apple: [chord('Digit1', ['mod', 'shift'])],
			standard: [chord('Digit1', ['mod', 'shift'])],
		},
		exclusiveWith: FILE_SEARCH_ACTION_IDS.replaceAllInFolder,
		name: { message: fileSearchMessages.viewReplaceAll },
		scope: 'widget:search',
		shortcutId: FILE_SEARCH_ACTION_IDS.replaceAllInFile,
	},
	searchReplaceAllInFileEnterKey: {
		actionId: FILE_SEARCH_ACTION_IDS.replaceAllInFile,
		defaults: {
			apple: [chord('Enter', ['mod', 'shift'])],
			standard: [chord('Enter', ['mod', 'shift'])],
		},
		exclusiveWith: 'file-search.folder.replace-all.enter-key',
		name: { message: fileSearchMessages.viewReplaceAll },
		scope: 'widget:search',
		shortcutId: 'file-search.file.replace-all.enter-key',
	},
	searchReplaceAllInFolder: {
		actionId: FILE_SEARCH_ACTION_IDS.replaceAllInFolder,
		defaults: {
			apple: [chord('Digit1', ['mod', 'shift'])],
			standard: [chord('Digit1', ['mod', 'shift'])],
		},
		exclusiveWith: FILE_SEARCH_ACTION_IDS.replace,
		name: { message: fileSearchMessages.viewReplaceAll },
		scope: 'widget:search',
		shortcutId: FILE_SEARCH_ACTION_IDS.replaceAllInFolder,
	},
	searchReplaceAllInFolderEnterKey: {
		actionId: FILE_SEARCH_ACTION_IDS.replaceAllInFolder,
		defaults: {
			apple: [chord('Enter', ['mod', 'shift'])],
			standard: [chord('Enter', ['mod', 'shift'])],
		},
		name: { message: fileSearchMessages.viewReplaceAll },
		scope: 'widget:search',
		shortcutId: 'file-search.folder.replace-all.enter-key',
	},
	// VS Code's keys for a row of the results: Copy Path's Windows key on the standard platform, as in
	// the Explorer, and Add Cursors at Search Results with the key Monaco gives Select All Occurrences.
	searchCopyPath: {
		actionId: FILE_SEARCH_ACTION_IDS.copyPath,
		defaults: {
			apple: [chord('KeyC', ['alt', 'mod'])],
			standard: [chord('KeyC', ['alt', 'shift'])],
		},
		name: { message: fileSearchMessages.copyPath },
		scope: 'widget:search',
		shortcutId: FILE_SEARCH_ACTION_IDS.copyPath,
	},
	searchCopy: {
		actionId: FILE_SEARCH_ACTION_IDS.copy,
		defaults: {
			apple: [chord('KeyC', ['mod'])],
			standard: [chord('KeyC', ['mod'])],
		},
		name: { message: fileSearchMessages.copy },
		scope: 'widget:search',
		shortcutId: FILE_SEARCH_ACTION_IDS.copy,
	},
	searchDismiss: {
		actionId: FILE_SEARCH_ACTION_IDS.dismiss,
		defaults: {
			apple: [chord('Backspace', ['mod'])],
			standard: [chord('Delete', [])],
		},
		name: { message: fileSearchMessages.dismiss },
		scope: 'widget:search',
		shortcutId: FILE_SEARCH_ACTION_IDS.dismiss,
	},
	searchRestrictToFolder: {
		actionId: FILE_SEARCH_ACTION_IDS.restrictToFolder,
		defaults: {
			apple: [chord('KeyF', ['alt', 'shift'])],
			standard: [chord('KeyF', ['alt', 'shift'])],
		},
		name: { message: fileSearchMessages.restrictToFolder },
		scope: 'widget:search',
		shortcutId: FILE_SEARCH_ACTION_IDS.restrictToFolder,
	},
	searchAddCursors: {
		actionId: FILE_SEARCH_ACTION_IDS.addCursors,
		defaults: {
			apple: [chord('KeyL', ['mod', 'shift'])],
			standard: [chord('KeyL', ['mod', 'shift'])],
		},
		name: { message: fileSearchMessages.addCursors },
		scope: 'widget:search',
		shortcutId: FILE_SEARCH_ACTION_IDS.addCursors,
	},
	// VS Code's key for the results while its Search view has focus: Open Results in Editor.
	searchOpenResults: {
		actionId: SEARCH_EDITOR_OPEN_ACTION_IDS.openResults,
		defaults: {
			apple: [chord('Enter', ['mod'])],
			standard: [chord('Enter', ['alt'])],
		},
		name: { message: fileSearchMessages.editorOpenResults },
		scope: 'file-bar',
		shortcutId: SEARCH_EDITOR_OPEN_ACTION_IDS.openResults,
	},
	// VS Code's keys in a search editor, in its boxes and its results.
	searchEditorSearchAgain: {
		actionId: SEARCH_EDITOR_ACTION_IDS.searchAgain,
		defaults: {
			apple: [chord('KeyR', ['mod', 'shift'])],
			standard: [chord('KeyR', ['mod', 'shift'])],
		},
		name: { message: fileSearchMessages.editorSearchAgain },
		scope: 'file-overlay',
		shortcutId: SEARCH_EDITOR_ACTION_IDS.searchAgain,
	},
	searchEditorDeleteFileResults: {
		actionId: SEARCH_EDITOR_ACTION_IDS.deleteFileResults,
		defaults: {
			apple: [chord('Backspace', ['mod', 'shift'])],
			standard: [chord('Backspace', ['mod', 'shift'])],
		},
		name: { message: fileSearchMessages.editorDeleteFileResults },
		scope: 'file-overlay',
		shortcutId: SEARCH_EDITOR_ACTION_IDS.deleteFileResults,
	},
	searchEditorSelectAllMatches: {
		actionId: SEARCH_EDITOR_ACTION_IDS.selectAllMatches,
		defaults: {
			apple: [chord('KeyL', ['mod', 'shift'])],
			standard: [chord('KeyL', ['mod', 'shift'])],
		},
		name: { message: fileSearchMessages.editorSelectAllMatches },
		scope: 'file-overlay',
		shortcutId: SEARCH_EDITOR_ACTION_IDS.selectAllMatches,
	},
	searchEditorToggleContextLines: {
		actionId: SEARCH_EDITOR_ACTION_IDS.toggleContextLines,
		defaults: {
			apple: [chord('KeyL', ['alt', 'mod'])],
			standard: [chord('KeyL', ['alt'])],
		},
		name: { message: fileSearchMessages.editorToggleContextLines },
		scope: 'file-overlay',
		shortcutId: SEARCH_EDITOR_ACTION_IDS.toggleContextLines,
	},
	searchEditorIncreaseContextLines: {
		actionId: SEARCH_EDITOR_ACTION_IDS.increaseContextLines,
		defaults: {
			apple: [chord('Equal', ['alt'])],
			standard: [chord('Equal', ['alt'])],
		},
		name: { message: fileSearchMessages.editorIncreaseContextLines },
		scope: 'file-overlay',
		shortcutId: SEARCH_EDITOR_ACTION_IDS.increaseContextLines,
	},
	searchEditorDecreaseContextLines: {
		actionId: SEARCH_EDITOR_ACTION_IDS.decreaseContextLines,
		defaults: {
			apple: [chord('Minus', ['alt'])],
			standard: [chord('Minus', ['alt'])],
		},
		name: { message: fileSearchMessages.editorDecreaseContextLines },
		scope: 'file-overlay',
		shortcutId: SEARCH_EDITOR_ACTION_IDS.decreaseContextLines,
	},
	// The text editor's Undo while a replace made from the Search view is the newest change of its
	// file: VS Code's undo service then asks before it takes the replace back across files. Otherwise
	// the key goes on to Monaco's own Undo.
	codeEditorUndoSearchReplace: {
		actionId: WORKBENCH_ACTION_IDS.undoSearchReplace,
		defaults: {
			apple: [chord('KeyZ', ['mod'])],
			standard: [chord('KeyZ', ['mod'])],
		},
		editorTextFocus: true,
		name: { message: fileSearchMessages.undoShortcut },
		scope: 'code-editor',
		shortcutId: WORKBENCH_ACTION_IDS.undoSearchReplace,
	},
	// VS Code's Format Document keys: its Windows keys on the standard platform, where Linux takes
	// Ctrl+Shift+I, which the editor binds there too.
	codeEditorFormatDocument: {
		actionId: CODE_EDITOR_ACTION_IDS.formatDocument,
		defaults: {
			apple: [chord('KeyF', ['alt', 'shift'])],
			standard: [chord('KeyF', ['alt', 'shift'])],
		},
		editorTextFocus: true,
		name: { message: codeEditorMessages.formatDocument },
		scope: 'code-editor',
		shortcutId: CODE_EDITOR_ACTION_IDS.formatDocument,
	},
	// VS Code's Git keys for the changes the selections touch, in a diff's right side and, for a
	// file's text, in its own editor.
	codeEditorStageSelectedRanges: {
		actionId: FILE_OVERLAY_GIT_ACTION_IDS.stageRanges,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyS', ['alt', 'mod'])],
			standard: [chord('KeyK', ['mod']), chord('KeyS', ['alt', 'mod'])],
		},
		editorTextFocus: true,
		name: { message: sourceControlMessages.stageSelectedRanges },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_GIT_ACTION_IDS.stageRanges,
	},
	codeEditorUnstageSelectedRanges: {
		actionId: FILE_OVERLAY_GIT_ACTION_IDS.unstageRanges,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyN', ['mod'])],
			standard: [chord('KeyK', ['mod']), chord('KeyN', ['mod'])],
		},
		editorTextFocus: true,
		name: { message: sourceControlMessages.unstageSelectedRanges },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_GIT_ACTION_IDS.unstageRanges,
	},
	codeEditorRevertSelectedRanges: {
		actionId: FILE_OVERLAY_GIT_ACTION_IDS.revertRanges,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyR', ['mod'])],
			standard: [chord('KeyK', ['mod']), chord('KeyR', ['mod'])],
		},
		editorTextFocus: true,
		name: { message: sourceControlMessages.revertSelectedRanges },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_GIT_ACTION_IDS.revertRanges,
	},
	// VS Code's Quick Diff keys in a file's editor, which move among the file's changes.
	codeEditorShowNextChange: {
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.showNext,
		defaults: {
			apple: [chord('F3', ['alt'])],
			standard: [chord('F3', ['alt'])],
		},
		editorTextFocus: true,
		name: { message: sourceControlMessages.showNextChange },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.showNext,
	},
	codeEditorShowPreviousChange: {
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.showPrevious,
		defaults: {
			apple: [chord('F3', ['alt', 'shift'])],
			standard: [chord('F3', ['alt', 'shift'])],
		},
		editorTextFocus: true,
		name: { message: sourceControlMessages.showPreviousChange },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.showPrevious,
	},
	codeEditorGoToNextChange: {
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.goToNext,
		defaults: {
			apple: [chord('F5', ['alt'])],
			standard: [chord('F5', ['alt'])],
		},
		editorTextFocus: true,
		name: { message: sourceControlMessages.goToNextChange },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.goToNext,
	},
	codeEditorGoToPreviousChange: {
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.goToPrevious,
		defaults: {
			apple: [chord('F5', ['alt', 'shift'])],
			standard: [chord('F5', ['alt', 'shift'])],
		},
		editorTextFocus: true,
		name: { message: sourceControlMessages.goToPreviousChange },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.goToPrevious,
	},
	// The same keys move among a diff's changes, from the File Bar too, as VS Code's do while its active
	// editor is a diff; an editor of a file's own text, whose changes are Quick Diff's, has none of these.
	fileOverlayGoToNextChange: {
		actionId: FILE_OVERLAY_DIFF_ACTION_IDS.goToNextChange,
		defaults: {
			apple: [chord('F5', ['alt'])],
			standard: [chord('F5', ['alt'])],
		},
		name: { message: sourceControlMessages.goToNextChange },
		scope: 'file-bar',
		shortcutId: FILE_OVERLAY_DIFF_ACTION_IDS.goToNextChange,
	},
	fileOverlayGoToPreviousChange: {
		actionId: FILE_OVERLAY_DIFF_ACTION_IDS.goToPreviousChange,
		defaults: {
			apple: [chord('F5', ['alt', 'shift'])],
			standard: [chord('F5', ['alt', 'shift'])],
		},
		name: { message: sourceControlMessages.goToPreviousChange },
		scope: 'file-bar',
		shortcutId: FILE_OVERLAY_DIFF_ACTION_IDS.goToPreviousChange,
	},
	codeEditorOpenDiffSide: {
		actionId: FILE_OVERLAY_DIFF_ACTION_IDS.openSide,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyO', ['shift'])],
			standard: [chord('KeyK', ['mod']), chord('KeyO', ['shift'])],
		},
		name: { message: fileOverlayMessages.openActiveDiffSide },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_DIFF_ACTION_IDS.openSide,
	},
	codeEditorToggleQuickDiffFocus: {
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.toggleFocus,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('F2', [])],
			standard: [chord('KeyK', ['mod']), chord('F2', [])],
		},
		name: { message: sourceControlMessages.toggleQuickDiffFocus },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.toggleFocus,
	},
	// VS Code's keys of breadcrumbs while the overlay has the keys, which its text editor's In-place
	// Replace also has: breadcrumbs take them where a file's path shows, or would.
	codeEditorFocusAndSelectBreadcrumbs: {
		actionId: FILE_OVERLAY_BREADCRUMBS_ACTION_IDS.focusAndSelect,
		defaults: {
			apple: [chord('Period', ['mod', 'shift'])],
			standard: [chord('Period', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.focusAndSelectBreadcrumbs },
		scope: 'code-editor',
		shortcutId: 'file-overlay.breadcrumbs.focus-and-select.in-editor',
	},
	fileOverlayFocusAndSelectBreadcrumbs: {
		actionId: FILE_OVERLAY_BREADCRUMBS_ACTION_IDS.focusAndSelect,
		defaults: {
			apple: [chord('Period', ['mod', 'shift'])],
			standard: [chord('Period', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.focusAndSelectBreadcrumbs },
		scope: 'file-overlay',
		shortcutId: FILE_OVERLAY_BREADCRUMBS_ACTION_IDS.focusAndSelect,
	},
	fileOverlayFocusBreadcrumbs: {
		actionId: FILE_OVERLAY_BREADCRUMBS_ACTION_IDS.focus,
		defaults: {
			apple: [chord('Semicolon', ['mod', 'shift'])],
			standard: [chord('Semicolon', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.focusBreadcrumbs },
		scope: 'file-overlay',
		shortcutId: FILE_OVERLAY_BREADCRUMBS_ACTION_IDS.focus,
	},
	// VS Code's Markdown keys: Open Preview to the Side in an editor of Markdown, and Toggle Preview in
	// one or in the preview that took its place, which a text field of the File Bar's views keeps for
	// pasting without formatting.
	codeEditorOpenMarkdownPreviewToSide: {
		actionId: FILE_OVERLAY_MARKDOWN_ACTION_IDS.openPreviewToSide,
		defaults: {
			apple: [chord('KeyK', ['mod']), chord('KeyV', [])],
			standard: [chord('KeyK', ['mod']), chord('KeyV', [])],
		},
		name: { message: markdownPreviewMessages.openPreviewToSide },
		scope: 'code-editor',
		shortcutId: FILE_OVERLAY_MARKDOWN_ACTION_IDS.openPreviewToSide,
	},
	fileOverlayToggleMarkdownPreview: {
		actionId: FILE_OVERLAY_MARKDOWN_ACTION_IDS.togglePreview,
		defaults: {
			apple: [chord('KeyV', ['mod', 'shift'])],
			standard: [chord('KeyV', ['mod', 'shift'])],
		},
		name: { message: markdownPreviewMessages.togglePreview },
		scope: 'file-overlay',
		shortcutId: FILE_OVERLAY_MARKDOWN_ACTION_IDS.togglePreview,
	},
	// VS Code's Go to File keys: at window scope on a Mac; elsewhere inside the File Bar and the file
	// overlay alone, as a terminal leaves Control with P and E to its shell, and Action search lists
	// Go to File for the terminal.
	quickOpen: {
		actionId: WORKBENCH_ACTION_IDS.goToFile,
		defaults: { apple: [chord('KeyP', ['mod'])] },
		name: { message: fileSearchMessages.goToFile },
		scope: 'shell',
		shortcutId: 'file-search.quick-open.show',
	},
	quickOpenInFileBar: {
		actionId: WORKBENCH_ACTION_IDS.goToFile,
		defaults: { standard: [chord('KeyP', ['mod'])] },
		name: { message: fileSearchMessages.goToFile },
		scope: 'file-bar',
		shortcutId: 'file-search.quick-open.show.in-file-bar',
	},
	// Go to File's second key in VS Code off a Mac.
	quickOpenInFileBarEKey: {
		actionId: WORKBENCH_ACTION_IDS.goToFile,
		defaults: { standard: [chord('KeyE', ['mod'])] },
		name: { message: fileSearchMessages.goToFile },
		scope: 'file-bar',
		shortcutId: 'file-search.quick-open.show.in-file-bar.e-key',
	},
	// While Quick Open shows, the same keys move through it, and with Shift back: VS Code's Quick
	// Open Navigate Next and Previous in File Picker.
	quickOpenNavigateNext: {
		actionId: WORKBENCH_ACTION_IDS.navigateNextInQuickOpen,
		defaults: {
			apple: [chord('KeyP', ['mod'])],
			standard: [chord('KeyP', ['mod'])],
		},
		name: { message: fileOverlayMessages.navigateNextInQuickOpen },
		scope: 'quick-input',
		shortcutId: 'file-search.quick-open.navigate-next',
	},
	quickOpenNavigateNextEKey: {
		actionId: WORKBENCH_ACTION_IDS.navigateNextInQuickOpen,
		defaults: { standard: [chord('KeyE', ['mod'])] },
		name: { message: fileOverlayMessages.navigateNextInQuickOpen },
		scope: 'quick-input',
		shortcutId: 'file-search.quick-open.navigate-next.e-key',
	},
	quickOpenNavigatePrevious: {
		actionId: WORKBENCH_ACTION_IDS.navigatePreviousInQuickOpen,
		defaults: {
			apple: [chord('KeyP', ['mod', 'shift'])],
			standard: [chord('KeyP', ['mod', 'shift'])],
		},
		name: { message: fileOverlayMessages.navigatePreviousInQuickOpen },
		scope: 'quick-input',
		shortcutId: 'file-search.quick-open.navigate-previous',
	},
	quickOpenNavigatePreviousEKey: {
		actionId: WORKBENCH_ACTION_IDS.navigatePreviousInQuickOpen,
		defaults: { standard: [chord('KeyE', ['mod', 'shift'])] },
		name: { message: fileOverlayMessages.navigatePreviousInQuickOpen },
		scope: 'quick-input',
		shortcutId: 'file-search.quick-open.navigate-previous.e-key',
	},
	// The Explorer's keys while its tree has focus. VS Code's Linux keys differ from its Windows
	// ones for Copy Path and Copy Relative Path; the standard platform takes the Windows ones.
	explorerOpenToSide: {
		actionId: FILE_EXPLORER_ACTION_IDS.openToSide,
		defaults: {
			apple: [chord('Enter', ['control'])],
			standard: [chord('Enter', ['mod'])],
		},
		name: { message: fileExplorerMessages.openToSide },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.openToSide,
	},
	explorerFindInFolder: {
		actionId: FILE_EXPLORER_ACTION_IDS.findInFolder,
		defaults: {
			apple: [chord('KeyF', ['alt', 'shift'])],
			standard: [chord('KeyF', ['alt', 'shift'])],
		},
		name: { message: fileExplorerMessages.findInFolder },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.findInFolder,
	},
	explorerCopyPath: {
		actionId: FILE_EXPLORER_ACTION_IDS.copyPath,
		defaults: {
			apple: [chord('KeyC', ['alt', 'mod'])],
			standard: [chord('KeyC', ['alt', 'shift'])],
		},
		name: { message: fileExplorerMessages.copyPath },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.copyPath,
	},
	explorerCopyRelativePath: {
		actionId: FILE_EXPLORER_ACTION_IDS.copyRelativePath,
		defaults: {
			apple: [chord('KeyC', ['alt', 'mod', 'shift'])],
			standard: [chord('KeyK', ['mod']), chord('KeyC', ['mod', 'shift'])],
		},
		name: { message: fileExplorerMessages.copyRelativePath },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.copyRelativePath,
	},
	// VS Code's Reveal in File Explorer keys: its Windows keys on the standard platform, as Copy
	// Path's, where Linux takes Ctrl+Alt+R.
	explorerRevealInOS: {
		actionId: FILE_EXPLORER_ACTION_IDS.revealInOS,
		defaults: {
			apple: [chord('KeyR', ['alt', 'mod'])],
			standard: [chord('KeyR', ['alt', 'shift'])],
		},
		name: { message: fileExplorerMessages.openContainingFolder },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.revealInOS,
	},
	// VS Code's file operation keys in its Explorer. Enter renames on a Mac, and opens there with
	// Cmd+Down; without an item to rename it goes on to the tree.
	explorerRename: {
		actionId: FILE_EXPLORER_ACTION_IDS.rename,
		defaults: {
			apple: [chord('Enter', [])],
			standard: [chord('F2', [])],
		},
		name: { message: fileExplorerMessages.rename },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.rename,
	},
	explorerTrash: {
		actionId: FILE_EXPLORER_ACTION_IDS.trash,
		defaults: {
			apple: [chord('Backspace', ['mod'])],
			standard: [chord('Delete', [])],
		},
		name: { message: fileExplorerMessages.delete },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.trash,
	},
	// Delete's second key on a Mac in VS Code.
	explorerTrashDeleteKey: {
		actionId: FILE_EXPLORER_ACTION_IDS.trash,
		defaults: { apple: [chord('Delete', [])] },
		name: { message: fileExplorerMessages.delete },
		scope: 'widget:explorer',
		shortcutId: 'file-explorer.items.trash.delete-key',
	},
	explorerDeletePermanently: {
		actionId: FILE_EXPLORER_ACTION_IDS.deletePermanently,
		defaults: {
			apple: [chord('Backspace', ['alt', 'mod'])],
			standard: [chord('Delete', ['shift'])],
		},
		name: { message: fileExplorerMessages.deletePermanently },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.deletePermanently,
	},
	explorerCut: {
		actionId: FILE_EXPLORER_ACTION_IDS.cut,
		defaults: {
			apple: [chord('KeyX', ['mod'])],
			standard: [chord('KeyX', ['mod'])],
		},
		name: { message: fileExplorerMessages.cut },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.cut,
	},
	explorerCopy: {
		actionId: FILE_EXPLORER_ACTION_IDS.copy,
		defaults: {
			apple: [chord('KeyC', ['mod'])],
			standard: [chord('KeyC', ['mod'])],
		},
		name: { message: fileExplorerMessages.copy },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.copy,
	},
	explorerPaste: {
		actionId: FILE_EXPLORER_ACTION_IDS.paste,
		browserPastes: true,
		defaults: {
			apple: [chord('KeyV', ['mod'])],
			standard: [chord('KeyV', ['mod'])],
		},
		name: { message: fileExplorerMessages.paste },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.paste,
	},
	// VS Code's Undo and Redo keys, which undo and redo the Explorer's file operations while it has
	// the keys.
	explorerUndo: {
		actionId: FILE_EXPLORER_ACTION_IDS.undo,
		defaults: {
			apple: [chord('KeyZ', ['mod'])],
			standard: [chord('KeyZ', ['mod'])],
		},
		name: { message: fileExplorerMessages.undo },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.undo,
	},
	explorerRedo: {
		actionId: FILE_EXPLORER_ACTION_IDS.redo,
		defaults: {
			apple: [chord('KeyZ', ['mod', 'shift'])],
			standard: [chord('KeyY', ['mod'])],
		},
		name: { message: fileExplorerMessages.redo },
		scope: 'widget:explorer',
		shortcutId: FILE_EXPLORER_ACTION_IDS.redo,
	},
	// Redo's second key in VS Code off a Mac.
	explorerRedoShiftKey: {
		actionId: FILE_EXPLORER_ACTION_IDS.redo,
		defaults: { standard: [chord('KeyZ', ['mod', 'shift'])] },
		name: { message: fileExplorerMessages.redo },
		scope: 'widget:explorer',
		shortcutId: 'file-explorer.operation.redo.shift-key',
	},
	// The text editor's own `Mod+K` keys, which Monaco binds by default and the Workbench owns, since
	// `Mod+K` never reaches Monaco: each runs Monaco's command of the same identity in the editor with
	// the keys, under the condition VS Code binds it with at the pinned commit. VS Code's two that need
	// a definition provider or a peek view are left out.
	codeEditorAddLineComment: codeEditorSequence(
		'code-editor.add-line-comment',
		'editor.action.addCommentLine',
		chord('KeyC', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.addLineComment },
	),
	codeEditorRemoveLineComment: codeEditorSequence(
		'code-editor.remove-line-comment',
		'editor.action.removeCommentLine',
		chord('KeyU', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.removeLineComment },
	),
	codeEditorMoveSelectionToNextFindMatch: codeEditorSequence(
		'code-editor.move-selection-to-next-find-match',
		'editor.action.moveSelectionToNextFindMatch',
		chord('KeyD', ['mod']),
		'editorFocus',
		{ message: codeEditorMessages.moveSelectionToNextFindMatch },
	),
	codeEditorSetSelectionAnchor: codeEditorSequence(
		'code-editor.set-selection-anchor',
		'editor.action.setSelectionAnchor',
		chord('KeyB', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.setSelectionAnchor },
	),
	codeEditorSelectFromAnchorToCursor: codeEditorSequence(
		'code-editor.select-from-anchor-to-cursor',
		'editor.action.selectFromAnchorToCursor',
		chord('KeyK', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.selectFromAnchorToCursor },
	),
	codeEditorShowHover: codeEditorSequence(
		'code-editor.show-hover',
		'editor.action.showHover',
		chord('KeyI', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.showHover },
	),
	codeEditorTrimTrailingWhitespace: codeEditorSequence(
		'code-editor.trim-trailing-whitespace',
		'editor.action.trimTrailingWhitespace',
		chord('KeyX', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.trimTrailingWhitespace },
	),
	codeEditorToggleFold: codeEditorSequence(
		'code-editor.toggle-fold',
		'editor.toggleFold',
		chord('KeyL', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.toggleFold },
	),
	codeEditorToggleFoldRecursively: codeEditorSequence(
		'code-editor.toggle-fold-recursively',
		'editor.toggleFoldRecursively',
		chord('KeyL', ['mod', 'shift']),
		'editorTextFocus',
		{ message: codeEditorMessages.toggleFoldRecursively },
	),
	codeEditorFoldRecursively: codeEditorSequence(
		'code-editor.fold-recursively',
		'editor.foldRecursively',
		chord('BracketLeft', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.foldRecursively },
	),
	codeEditorUnfoldRecursively: codeEditorSequence(
		'code-editor.unfold-recursively',
		'editor.unfoldRecursively',
		chord('BracketRight', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.unfoldRecursively },
	),
	codeEditorFoldAll: codeEditorSequence(
		'code-editor.fold-all',
		'editor.foldAll',
		chord('Digit0', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.foldAll },
	),
	codeEditorUnfoldAll: codeEditorSequence(
		'code-editor.unfold-all',
		'editor.unfoldAll',
		chord('KeyJ', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.unfoldAll },
	),
	codeEditorFoldAllBlockComments: codeEditorSequence(
		'code-editor.fold-all-block-comments',
		'editor.foldAllBlockComments',
		chord('Slash', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.foldAllBlockComments },
	),
	codeEditorFoldAllRegions: codeEditorSequence(
		'code-editor.fold-all-regions',
		'editor.foldAllMarkerRegions',
		chord('Digit8', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.foldAllRegions },
	),
	codeEditorUnfoldAllRegions: codeEditorSequence(
		'code-editor.unfold-all-regions',
		'editor.unfoldAllMarkerRegions',
		chord('Digit9', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.unfoldAllRegions },
	),
	codeEditorFoldAllExcept: codeEditorSequence(
		'code-editor.fold-all-except',
		'editor.foldAllExcept',
		chord('Minus', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.foldAllExcept },
	),
	codeEditorUnfoldAllExcept: codeEditorSequence(
		'code-editor.unfold-all-except',
		'editor.unfoldAllExcept',
		chord('Equal', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.unfoldAllExcept },
	),
	codeEditorFoldLevel1: codeEditorFoldLevelSequence(1),
	codeEditorFoldLevel2: codeEditorFoldLevelSequence(2),
	codeEditorFoldLevel3: codeEditorFoldLevelSequence(3),
	codeEditorFoldLevel4: codeEditorFoldLevelSequence(4),
	codeEditorFoldLevel5: codeEditorFoldLevelSequence(5),
	codeEditorFoldLevel6: codeEditorFoldLevelSequence(6),
	codeEditorFoldLevel7: codeEditorFoldLevelSequence(7),
	codeEditorCreateFoldingRange: codeEditorSequence(
		'code-editor.create-folding-range-from-selection',
		'editor.createFoldingRangeFromSelection',
		chord('Comma', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.createFoldingRangeFromSelection },
	),
	codeEditorRemoveManualFoldingRanges: codeEditorSequence(
		'code-editor.remove-manual-folding-ranges',
		'editor.removeManualFoldingRanges',
		chord('Period', ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.removeManualFoldingRanges },
	),
} as const satisfies Readonly<Record<string, WorkbenchScopedShortcutDefinition>>;

/** One of the File Bar family's shortcuts, as the table declares it. */
export type WorkbenchScopedShortcutEntry =
	(typeof WORKBENCH_SCOPED_SHORTCUTS)[keyof typeof WORKBENCH_SCOPED_SHORTCUTS];

export type WorkbenchScopedShortcutId = WorkbenchScopedShortcutEntry['shortcutId'];

/** The File Bar family's shortcuts, in declaration order. */
export const WORKBENCH_SCOPED_SHORTCUT_ENTRIES: readonly WorkbenchScopedShortcutEntry[] =
	Object.freeze(Object.values(WORKBENCH_SCOPED_SHORTCUTS));

function defaultScopedShortcutBindings(
	platform: WorkbenchShortcutPlatform,
): readonly WorkbenchScopedShortcutBinding[] {
	return Object.freeze(
		WORKBENCH_SCOPED_SHORTCUT_ENTRIES.flatMap((definition) => {
			const defaults: WorkbenchScopedShortcutDefinition['defaults'] = definition.defaults;
			const sequence = defaults[platform];
			return sequence === undefined ? [] : [Object.freeze({ definition, sequence })];
		}),
	);
}

const DEFAULT_SCOPED_SHORTCUT_BINDINGS: Readonly<
	Record<WorkbenchShortcutPlatform, readonly WorkbenchScopedShortcutBinding[]>
> = Object.freeze({
	apple: defaultScopedShortcutBindings('apple'),
	standard: defaultScopedShortcutBindings('standard'),
});

/** The File Bar family's shortcuts at their platform defaults. */
export function defaultWorkbenchScopedShortcutBindings(
	platform: WorkbenchShortcutPlatform,
): readonly WorkbenchScopedShortcutBinding[] {
	return DEFAULT_SCOPED_SHORTCUT_BINDINGS[platform];
}

/** Open Editor at Index: VS Code's Alt with a digit, Control with a digit on a Mac. */
function fileTabPositionShortcut<const Position extends WorkbenchTabPositionInput['position']>(
	position: Position,
) {
	return {
		actionId: WORKBENCH_ACTION_IDS.selectFileOverlayTabByPosition,
		defaults: {
			apple: [chord(`Digit${position}`, ['control'])],
			standard: [chord(`Digit${position}`, ['alt'])],
		},
		input: { position } satisfies WorkbenchTabPositionInput,
		name: { message: fileOverlayMessages.positionEditorNumbered, values: { position } },
		scope: 'file-bar',
		shortcutId: `file-overlay.tab.select.${position}`,
	} as const;
}

/**
 * One of the text editor's keys: `Mod+K`, then `step`, running Monaco's command `monacoId` where
 * VS Code's condition `when` holds: `editorTextFocus` while the editor's text has the keys, or
 * `editorFocus` also while one of the editor's widgets, such as its find box, has them. Settings
 * lists it by `name`.
 */
function codeEditorSequence<const ShortcutId extends string>(
	shortcutId: ShortcutId,
	monacoId: string,
	step: KeyboardShortcutChord,
	when: 'editorFocus' | 'editorTextFocus',
	name: WorkbenchScopedShortcutName,
) {
	const sequence = [chord('KeyK', ['mod']), step] as const;
	return {
		actionId: codeEditorCommandActionId(monacoId),
		defaults: { apple: sequence, standard: sequence },
		editorTextFocus: when === 'editorTextFocus',
		name,
		scope: 'code-editor',
		shortcutId,
	} as const;
}

/** Fold Level 1 to 7: `Mod+K`, then the level's digit. */
function codeEditorFoldLevelSequence<const Level extends 1 | 2 | 3 | 4 | 5 | 6 | 7>(level: Level) {
	return codeEditorSequence(
		`code-editor.fold-level.${level}`,
		`editor.foldLevel${level}`,
		chord(`Digit${level}`, ['mod']),
		'editorTextFocus',
		{ message: codeEditorMessages.foldLevel, values: { level } },
	);
}
