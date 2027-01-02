import type {
	ActionDisposable,
	ActionExecution,
	ActionInvocationSource,
	ActionMessageDescriptor,
	ActionRuntime,
	ActionScope,
	ActionTarget,
	PreparedActionInvocation,
} from '@orchbee/actions';
import type { ProductIconName } from '@orchbee/ui/components';
import type { ComponentType, RefObject } from 'react';

import type { FileLinkHover } from '../../file-hover';
import type { TerminalPresentation } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchTerminalBellEffect } from '../model/WorkbenchTerminalBellEffectCoordinator';
import type { WorkbenchChildTerminalCreationSource } from './workbench-child-terminal-creation';
import type { WorkbenchPanelTerminal } from './workbench-focused-panel';

export type WorkbenchTerminalPresentation = TerminalPresentation;
export type WorkbenchTerminalPresentationMode = 'active' | 'incoming' | 'retained';
/**
 * How far a surface is, in this order: `display-ready` with something to show, which may be what the
 * terminal showed last; `activation-ready` with what it shows now, taking input; `redraw-ready` once
 * what runs in a terminal that came with another size has drawn itself for the surface's.
 */
export type WorkbenchTerminalPresentationReadiness =
	| 'activation-ready'
	| 'display-ready'
	| 'redraw-ready';

interface WorkbenchTerminalActionContextCaptureRequest {
	readonly altKey: boolean;
	readonly clientX: number;
	readonly clientY: number;
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
}

export type WorkbenchTerminalActionContextCapture =
	| { readonly kind: 'terminal-owned' }
	| {
			readonly actionInputs?: Readonly<Record<string, unknown>> | undefined;
			/**
			 * How a menu shows the Actions on what lies there, in words for that very thing, which an
			 * Action's own title cannot have.
			 */
			readonly actionLooks?:
				| Readonly<
						Record<
							string,
							{ readonly icon: ProductIconName; readonly title: ActionMessageDescriptor }
						>
				  >
				| undefined;
			readonly focus?: Readonly<Record<string, string | boolean | null>> | undefined;
			readonly kind: 'product';
			readonly target?: ActionTarget | undefined;
	  };

export interface WorkbenchTerminalActionContextProvider {
	capture(
		request: WorkbenchTerminalActionContextCaptureRequest,
	): WorkbenchTerminalActionContextCapture;
	executePrepared(invocation: PreparedActionInvocation): ActionExecution;
	/**
	 * The terminal's selected text as its selection reports it, which Find in Files searches for;
	 * null while nothing is selected or the selection is too long to report.
	 */
	selectionText(): string | null;
}

/**
 * A file a followed terminal link names, with `/` between its names. A relative path is resolved
 * from the directory the terminal's shell reported, and stays as the terminal wrote it without one.
 */
export interface WorkbenchTerminalFileTarget {
	readonly column?: number | undefined;
	readonly line?: number | undefined;
	/**
	 * Text to open the file at where no line is known, as a change left it there: the first of these
	 * that stands in the file once, at its own `line`, from 0.
	 */
	readonly passages?: readonly { readonly line: number; readonly text: string }[] | undefined;
	readonly path: string;
}

/** How opening a terminal link's file went; a failure names why by the File Bar's error code. */
export type WorkbenchTerminalFileOpenResult =
	| { readonly kind: 'cancelled' }
	| { readonly kind: 'completed' }
	| { readonly code: string; readonly kind: 'failed'; readonly retryable: boolean };

/** Opens the file a followed terminal link names; it settles cancelled once the signal aborts. */
type WorkbenchTerminalFileOpener = (
	target: WorkbenchTerminalFileTarget,
	signal: AbortSignal,
) => Promise<WorkbenchTerminalFileOpenResult>;

/**
 * Whether following a terminal link would open a file, asked while the pointer rests on the link:
 * true for a file, false for a folder or no file, and null where it cannot be told or once the
 * signal aborts.
 */
type WorkbenchTerminalFileProbe = (
	target: WorkbenchTerminalFileTarget,
	signal: AbortSignal,
) => Promise<boolean | null>;

/** A file or folder under where a terminal stands, its path below there with forward slashes. */
export interface WorkbenchTerminalFileMatch {
	readonly kind: 'file' | 'folder';
	readonly path: string;
}

/** The file links of the terminals Panels show, each from where its terminal stands. */
export interface WorkbenchPanelTerminalFileLinks {
	/** Opens the file a followed link names. */
	readonly open: (
		terminal: WorkbenchPanelTerminal,
		target: WorkbenchTerminalFileTarget,
		signal: AbortSignal,
	) => Promise<WorkbenchTerminalFileOpenResult>;
	/** Whether following a link the pointer rests on would open a file. */
	readonly probe: (
		terminal: WorkbenchPanelTerminal,
		target: WorkbenchTerminalFileTarget,
		signal: AbortSignal,
	) => Promise<boolean | null>;
	/**
	 * Shows what is in the file of a link that the pointer or the keys came to rest on, once they
	 * stayed there for a moment and the link is known to open a file. Call what it returns as soon as
	 * they are off the link.
	 */
	readonly hover: (terminal: WorkbenchPanelTerminal, link: FileLinkHover) => () => void;
	/**
	 * The whole path, as its machine writes it, of what a link names: of the file following it opens or
	 * the folder it comes to; null where that cannot be told.
	 */
	readonly wholePath: (
		terminal: WorkbenchPanelTerminal,
		target: WorkbenchTerminalFileTarget,
	) => Promise<string | null>;
	/**
	 * The files and folders under where the terminal stands whose paths match `query`, the best first,
	 * for the conversation of the Agent it runs to name after `@`; for an empty query, those of `named`
	 * that are there, by paths from there or whole ones, and then what the folder itself holds. Null
	 * where they cannot be listed.
	 */
	readonly find: (
		terminal: WorkbenchPanelTerminal,
		query: string,
		named: readonly string[],
		signal: AbortSignal,
	) => Promise<readonly WorkbenchTerminalFileMatch[] | null>;
	/**
	 * A picture that the conversation of the Agent the terminal runs names, looked up as a link's file
	 * is; null where it cannot be read or is no picture. One the person named in a message of theirs is
	 * read wherever it lies, and one the Agent named only within the files the terminal's links open
	 * without asking.
	 */
	readonly readImage: (
		terminal: WorkbenchPanelTerminal,
		path: string,
		namedBy: 'agent' | 'person',
	) => Promise<Blob | null>;
}

/**
 * Which way a followed web address opens: the main way, which a `Ctrl`/`Cmd`+click and the first item
 * of the link's bar take, or the other way, its second item.
 */
export type WorkbenchTerminalLinkWay = 'main' | 'other';

/** Where the second item of a web link's bar opens the address. */
export interface WorkbenchTerminalLinkOtherWay {
	readonly kind: 'orchbee' | 'system-browser';
	/**
	 * The name of the terminal's machine where only it reaches the address, which the other way then
	 * cannot open; null where the other way can.
	 */
	readonly onlyOn: string | null;
}

/** How the web addresses a terminal shows open: as a page in the window or in the system browser. */
interface WorkbenchTerminalWebLinks {
	/** Opens a followed web address; it settles cancelled once the signal aborts. */
	readonly open: (
		url: string,
		way: WorkbenchTerminalLinkWay,
		signal: AbortSignal,
	) => Promise<WorkbenchTerminalFileOpenResult>;
	/** Where the link's bar opens the address second. */
	readonly otherWay: (url: string) => WorkbenchTerminalLinkOtherWay;
}

/** The web links of the terminals Panels show, each opened from its terminal and on its machine. */
export interface WorkbenchPanelTerminalWebLinks {
	readonly open: (
		terminal: WorkbenchPanelTerminal,
		url: string,
		way: WorkbenchTerminalLinkWay,
		signal: AbortSignal,
	) => Promise<WorkbenchTerminalFileOpenResult>;
	readonly otherWay: (
		terminal: WorkbenchPanelTerminal,
		url: string,
	) => WorkbenchTerminalLinkOtherWay;
}

/** Link feedback shares the window's existing, non-blocking notification cards. */
export interface WorkbenchTerminalNotifications {
	notify(request: {
		readonly message: string;
		readonly severity: 'info' | 'warning';
	}): Promise<unknown>;
}

export interface WorkbenchTerminalSurfaceProps {
	readonly notifications?: WorkbenchTerminalNotifications | undefined;
	/** Accepted terminal editing input, distinct from focus, navigation and input rejection. */
	readonly onTerminalEdit?: (() => void) | undefined;
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	readonly admitBellEffect: (event: WorkbenchTerminalBellEffect) => boolean;
	readonly autoFocus: boolean;
	readonly focusRequest: number;
	readonly bindActionContextProvider: (
		provider: WorkbenchTerminalActionContextProvider,
	) => ActionDisposable;
	/**
	 * Closes the terminal this surface shows, which a surface that cannot show it offers, as does an
	 * ended child terminal's: a main terminal closes its Panel as the Panel's own Close does, which
	 * closes the Tab when the Panel is its last, and a child terminal closes alone, as its bottom bar
	 * item's close does. Absent for a child terminal where the Session closes no child terminal alone.
	 */
	readonly closeTerminal?: ((source: ActionInvocationSource) => void) | undefined;
	/**
	 * Starts another child terminal in a child terminal's Panel, as its bottom bar's + does, which a
	 * failed or ended child terminal offers in place of New Tab. Absent for a main terminal, and where
	 * the Panel starts no child terminal here.
	 */
	readonly createChildTerminal?:
		| ((source: WorkbenchChildTerminalCreationSource) => void)
		| undefined;
	/** Opens a new Tab as the Workbench's New Tab does. */
	readonly createTab: (source: ActionInvocationSource) => void;
	/**
	 * Shows what is in the file of a link that the pointer came to rest on; what it returns is called
	 * once the pointer is off it. Absent where nothing can look into a terminal's files.
	 */
	readonly hoverFile?: ((link: FileLinkHover) => () => void) | undefined;
	/**
	 * Opens the file a followed link names, in the file overlay. Absent in a window that does not
	 * offer the File Bar, where file links keep the terminal's own behavior.
	 */
	readonly openFile?: WorkbenchTerminalFileOpener | undefined;
	/**
	 * Whether following a file link the pointer rests on would open a file, so the terminal shows
	 * only links that do. Absent where nothing can tell, where every file link shows.
	 */
	readonly probeFile?: WorkbenchTerminalFileProbe | undefined;
	/**
	 * Starts this surface's terminal after a restore held it for an unavailable directory: in the
	 * saved directory again, or in the home folder. Absent where nothing can hold a restore.
	 */
	readonly restoreTerminal?: ((directory: 'home' | 'saved') => Promise<void>) | undefined;
	/**
	 * Opens the web addresses the terminal shows, as pages in the window or in the system browser, as
	 * the person's setting says. Absent in a window that shows no pages, where they open as the
	 * terminal's own links do; its presence as the terminal starts decides.
	 */
	readonly webLinks?: WorkbenchTerminalWebLinks | undefined;
	/**
	 * The whole path of what a file link names, as its machine writes it, which copying it from the
	 * link's bar gives; null where it cannot be told. Absent where nothing can tell.
	 */
	readonly wholePath?:
		| ((target: WorkbenchTerminalFileTarget) => Promise<string | null>)
		| undefined;
	/**
	 * Whether this window's last start of this held terminal in its saved folder found that folder
	 * gone, so a terminal that had ended before the restart offers the home folder too.
	 */
	readonly restoreFolderGone?: boolean | undefined;
	/** Report actual display readiness for both initial active and incoming surfaces. */
	readonly onPresentationReady: (readiness: WorkbenchTerminalPresentationReadiness) => void;
	readonly presentation: WorkbenchTerminalPresentation;
	readonly presentationMode: WorkbenchTerminalPresentationMode;
	/** The focusable viewport that hosts this terminal's input and Find surface. */
	readonly viewportRef?: RefObject<HTMLElement | null> | undefined;
}

export type WorkbenchTerminalSurface = ComponentType<WorkbenchTerminalSurfaceProps>;
