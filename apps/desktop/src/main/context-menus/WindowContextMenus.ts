import {
	DESKTOP_WINDOW_LANGUAGE_IPC_CHANNEL,
	DesktopWindowLanguageSchema,
} from '@orchbee/desktop-client-protocol';
import {
	createOrchbeeIntl,
	desktopMenuMessages,
	resolveOrchbeeLocale,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import {
	app,
	Menu,
	type BrowserWindow,
	type ContextMenuParams,
	type MenuItemConstructorOptions,
	type Point,
	type WebContents,
} from 'electron';

import { containListenerFault, type DesktopDiagnosticRecorder } from '../diagnostics';

/** Rows that belong together, between the menu's separators. */
export type ContextMenuRows = readonly MenuItemConstructorOptions[];

/**
 * The system's own menus of one window, which a right click opens where the document draws none:
 * over its text fields and selected text, as a browser does for the same document, and in its web
 * pages. A menu the document draws would take the keyboard from a field, which then drops what was
 * typed or ends its editing, and would show over a page only once a still replaced it.
 */
export class WindowContextMenus {
	readonly #window: BrowserWindow;
	/** The system's language until the document says which one it shows. */
	#intl: IntlShape = createOrchbeeIntl(resolveOrchbeeLocale(app.getPreferredSystemLanguages()));

	constructor(window: BrowserWindow, recordEvent: DesktopDiagnosticRecorder) {
		this.#window = window;
		const { webContents } = window;
		webContents.ipc.on(
			DESKTOP_WINDOW_LANGUAGE_IPC_CHANNEL,
			containListenerFault(
				recordEvent,
				'ipc-window-language',
				(_event: unknown, value: unknown) => {
					const language = DesktopWindowLanguageSchema.safeParse(value);
					if (!language.success) return;
					this.#intl = createOrchbeeIntl(resolveOrchbeeLocale([language.data]));
				},
				undefined,
			),
		);
		webContents.on('context-menu', (_event, params) => {
			this.open([this.textRows(webContents, params)], params, { x: 0, y: 0 });
		});
	}

	/** A row that runs `click`, labeled in the document's language. */
	row(
		descriptor: MessageDescriptor,
		click: () => void,
		options: Pick<MenuItemConstructorOptions, 'accelerator' | 'enabled'> = {},
	): MenuItemConstructorOptions {
		return { ...options, click, label: this.#intl.formatMessage(descriptor) };
	}

	/** What a click on text offers: editing in a field, else a copy of the text selected there. */
	textRows(contents: WebContents, params: ContextMenuParams): ContextMenuRows {
		const { editFlags, isEditable, selectionText } = params;
		const copy = this.row(desktopMenuMessages.copy, () => contents.copy(), {
			accelerator: 'CommandOrControl+C',
			enabled: editFlags.canCopy,
		});
		if (!isEditable) return selectionText.trim() === '' ? [] : [copy];
		return [
			this.row(desktopMenuMessages.cut, () => contents.cut(), {
				accelerator: 'CommandOrControl+X',
				enabled: editFlags.canCut,
			}),
			copy,
			this.row(desktopMenuMessages.paste, () => contents.paste(), {
				accelerator: 'CommandOrControl+V',
				enabled: editFlags.canPaste,
			}),
			this.row(desktopMenuMessages.selectAll, () => contents.selectAll(), {
				accelerator: 'CommandOrControl+A',
				enabled: editFlags.canSelectAll,
			}),
		];
	}

	/**
	 * Opens the menu of `groups`, those without rows left out, at the click `params` tells of, in the
	 * contents whose view starts at `origin` in the window. A menu without rows does not open.
	 */
	open(groups: readonly ContextMenuRows[], params: ContextMenuParams, origin: Point): void {
		const template = groups
			.filter((rows) => rows.length > 0)
			.flatMap((rows, index) => (index === 0 ? rows : [{ type: 'separator' as const }, ...rows]));
		// The system would show the menu of a window no one sees, as a test's, on the screen by itself.
		if (template.length === 0 || this.#window.isDestroyed() || !this.#window.isVisible()) return;
		Menu.buildFromTemplate(template).popup({
			sourceType: params.menuSourceType,
			window: this.#window,
			x: Math.round(origin.x + params.x),
			y: Math.round(origin.y + params.y),
			...(params.frame === null ? {} : { frame: params.frame }),
		});
	}
}
