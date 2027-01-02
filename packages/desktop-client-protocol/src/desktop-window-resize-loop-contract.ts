import { z } from 'zod';

/**
 * The page posts each run of frames that gave the browser's "ResizeObserver loop" notice, one upon the
 * other, to its own window, and the preload forwards it to Main on this channel, so it reaches the
 * daily diagnostic log. Only counts and a closed token travel, never anything the window shows.
 */
export const DESKTOP_WINDOW_RESIZE_LOOP_WINDOW_MESSAGE = 'orchbee.desktop.window-resize-loop';
export const DESKTOP_WINDOW_RESIZE_LOOP_IPC_CHANNEL = 'orchbee.desktop.window-resize-loop';

/**
 * The part of the window that kept changing size, by the `data-slot` its component gives it: the
 * nearest of these around the element that did. `other` is an element in none of them, and `none` a
 * run in which nothing was found to change.
 */
const DESKTOP_WINDOW_PARTS = [
	'alert-dialog-content',
	'code-editor-diff-view',
	'code-editor-multi-diff-view',
	'code-editor-output-view',
	'code-editor-text-view',
	'combobox-content',
	'context-menu-content',
	'dialog-content',
	'dropdown-menu-content',
	'file-bar',
	'file-explorer',
	'file-search',
	'file-tab-page',
	'file-tab-row',
	'floating-frame',
	'image-preview',
	'markdown-preview',
	'none',
	'other',
	'select-content',
	'source-control',
	'terminal-settings-surface',
	'web-page-address-bar',
	'workbench-child-terminal-drawer',
	'workbench-docked-area',
	'workbench-floating-area',
	'workbench-floating-tab-bar',
	'workbench-mobile-bar',
	'workbench-notification-cards',
	'workbench-panel',
	'workbench-panel-bottom-bar',
	'workbench-panel-conversation',
	'workbench-panel-file',
	'workbench-panel-header',
	'workbench-panel-page',
	'workbench-processes-page-place',
	'workbench-search-surface',
	'workbench-session-switcher-position',
	'workbench-sidebar',
	'workbench-tab-bar',
	'workbench-tab-list',
	'workbench-terminal-viewport',
	'workbench-usage-page-place',
] as const;

export const DesktopWindowPartSchema = z.enum(DESKTOP_WINDOW_PARTS);

/** One run: how many frames gave the notice, how long it took, and where. */
export const DesktopWindowResizeLoopSchema = z.strictObject({
	frames: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
	milliseconds: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
	part: DesktopWindowPartSchema,
});

export const DesktopWindowResizeLoopWindowMessageSchema = z.strictObject({
	loop: DesktopWindowResizeLoopSchema,
	type: z.literal(DESKTOP_WINDOW_RESIZE_LOOP_WINDOW_MESSAGE),
});

export type DesktopWindowPart = z.infer<typeof DesktopWindowPartSchema>;
export type DesktopWindowResizeLoop = z.infer<typeof DesktopWindowResizeLoopSchema>;
