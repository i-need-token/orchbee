import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import {
	readWorkbenchClientSelection,
	showWorkbenchClientTarget,
	type WorkbenchClientTarget,
} from '../model/workbench-client-selection';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import type {
	WorkbenchRequestedPage,
	WorkbenchWebContentOpened,
	WorkbenchWebContents,
} from '../types/workbench-web-contents';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';
import { findWorkbenchWebPageAt } from './findWorkbenchWebPageAt';
import { webPageHref } from './webPageHref';

/** An address a terminal links to or serves, on that terminal's machine. */
interface WorkbenchTerminalPage {
	readonly machine: string;
	readonly presentationId: string;
	readonly url: string;
	/** The Workspace it opens in, which the window goes to first; absent for the one it shows. */
	readonly workspaceId?: string | undefined;
}

type OpeningContext = Pick<ActionExecutionContext, 'markCommitted' | 'signal'>;

/** Shows a person the page of an address a terminal links to or serves. */
export type OpenTerminalPage = (
	context: OpeningContext,
	page: WorkbenchTerminalPage,
) => Promise<ActionResult<void>>;

/** A file's address, on the machine that holds the file. */
interface WorkbenchFilePage {
	readonly machine: string;
	readonly url: string;
}

/** Shows a person the page of a file, which loads the file again where it is open already. */
export type OpenFilePage = (
	context: OpeningContext,
	page: WorkbenchFilePage,
) => Promise<ActionResult<void>>;

interface FloatingPageOpenerOptions {
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly floatingWindows: Pick<WorkbenchFloatingWindows, 'expect'>;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	readonly webContents: Pick<WorkbenchWebContents, 'open'>;
	readonly webPages: Pick<WorkbenchWebPages, 'getSnapshot' | 'navigate'>;
}

type PanelTarget = Extract<WorkbenchClientTarget, { readonly kind: 'panel' }>;

/** Where the keys were as the person asked for a page, and the claim on the keyboard since then. */
interface KeysBefore {
	readonly handover: WorkbenchTerminalHandover;
	/** Null where no Panel had them. */
	readonly panel: PanelTarget | null;
}

const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** No page opens the address. */
const REFUSED: ActionResult<void> = { failure: { code: 'page-refused' }, kind: 'failed' };
/** The window shows no Workspace to open the page in. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

function shownWorkspace(runtime: WorkbenchProjectWorkspaceRuntime): string | null {
	const { activeLocation } = runtime.getSnapshot();
	return activeLocation.kind === 'workspace' ? activeLocation.workspaceId : null;
}

/** Goes to the Workspace a page is asked for, where it is another; null once that is gone. */
function goToWorkspace(
	runtime: WorkbenchProjectWorkspaceRuntime,
	asked: string | undefined,
): string | null {
	if (asked === undefined || asked === shownWorkspace(runtime)) return shownWorkspace(runtime);
	runtime.transition({ type: 'workspace-activated', workspaceId: asked });
	return shownWorkspace(runtime) === asked ? asked : null;
}

/** The Panel the window's keys act on; null where there is none. */
function panelWithKeys(runtime: WorkbenchProjectWorkspaceRuntime): PanelTarget | null {
	const selection = readWorkbenchClientSelection(runtime);
	if (selection === null || selection === undefined) return null;
	const { panelId, tabId, terminalContextId } = selection;
	return panelId === null || tabId === null
		? null
		: { kind: 'panel', panelId, tabId, terminalContextId };
}

/**
 * Opens pages in the shown Workspace's floating window. An address a person opens from a terminal, or a
 * file they open as a page, comes up in a new Tab there, the window large, or, where the Workspace has a page of that address on
 * that machine already, docked or floating, as that page. The page has the keys, and as it closes with
 * them they go back to the Panel that had them before, not to another Tab the window holds. A page
 * another Client asks for only joins the window, which stays as it is and leaves the keys where they are.
 */
export class FloatingPageOpener {
	private readonly options: FloatingPageOpenerOptions;
	/** Stops waiting for the page that has the keys to close; null while none it opened has them. */
	private stopWaiting: (() => void) | null = null;

	public constructor(options: FloatingPageOpenerOptions) {
		this.options = options;
	}

	public readonly dispose = (): void => {
		this.stopWaiting?.();
		this.stopWaiting = null;
	};

	public readonly openFile: OpenFilePage = (context, page) => this.open(context, page, true);

	public readonly openLinked: OpenTerminalPage = async (
		context,
		{ machine, presentationId, url: written, workspaceId },
	) => {
		const url = webPageHref(written);
		if (url === null) return REFUSED;
		const opener = { kind: 'terminal', presentationId } as const;
		return this.open(context, { machine, opener, url }, false, workspaceId);
	};

	/**
	 * Opens an address in the shown Workspace, or in the one asked for, or shows the page that has it,
	 * which loads it again with `reloads`.
	 */
	private async open(
		context: OpeningContext,
		{ machine, opener, url }: Pick<WorkbenchRequestedPage, 'machine' | 'opener' | 'url'>,
		reloads: boolean,
		asked?: string,
	): Promise<ActionResult<void>> {
		const { beginTerminalHandover, floatingWindows, runtime, webContents, webPages } = this.options;
		const workspaceId = goToWorkspace(runtime, asked);
		if (workspaceId === null) return SCOPE_CHANGED;
		const before = { handover: beginTerminalHandover(), panel: panelWithKeys(runtime) };
		const standing = findWorkbenchWebPageAt(runtime, webPages, { machine, url, workspaceId });
		if (standing !== null) {
			context.markCommitted();
			const { contentId } = standing.content;
			if (reloads) webPages.navigate(contentId, { kind: 'reload' });
			this.show({ ...standing, contentId }, workspaceId, before);
			return COMPLETED;
		}
		const release = floatingWindows.expect();
		let opened: Awaited<ReturnType<WorkbenchWebContents['open']>>;
		try {
			opened = await webContents.open(context, {
				destination: { kind: 'float' },
				machine,
				opener,
				profile: { kind: 'default' },
				url,
				workspaceId,
			});
		} finally {
			release();
		}
		if (opened.kind !== 'completed' && opened.kind !== 'unchanged') return opened;
		// The person may have opened another link, or gone to another Workspace, meanwhile.
		const wanted = !context.signal.aborted && shownWorkspace(runtime) === workspaceId;
		if (wanted && opened.value !== undefined) this.show(opened.value, workspaceId, before);
		return COMPLETED;
	}

	/** The content of the page another Client asks this window for; null where it cannot open. */
	public readonly openRequested = async (page: WorkbenchRequestedPage): Promise<string | null> => {
		const { runtime, webContents } = this.options;
		const workspaceId = shownWorkspace(runtime);
		if (workspaceId === null) return null;
		const opened = await webContents.open(
			{ markCommitted: () => undefined, signal: new AbortController().signal },
			{ ...page, destination: { kind: 'float' }, workspaceId },
		);
		return opened.kind === 'completed' ? (opened.value?.contentId ?? null) : null;
	};

	/** Brings a page of the shown Workspace in front with the keys, wherever it is. */
	private show(
		{ contentId, panelId, tabId, terminalContextId }: Omit<WorkbenchWebContentOpened, 'existing'>,
		workspaceId: string,
		before: KeysBefore,
	): void {
		const { runtime } = this.options;
		const target: PanelTarget = { contentId, kind: 'panel', panelId, tabId, terminalContextId };
		this.dispose();
		if (showWorkbenchClientTarget(runtime, target).kind !== 'shown') return;
		runtime.enterArea(terminalContextId);
		before.handover.complete();
		if (before.panel !== null && before.panel.panelId !== panelId) {
			this.returnKeys(contentId, workspaceId, before.panel);
		}
	}

	/**
	 * Gives the keys back to `panel` as a page that has them closes, however it closes. Once another
	 * Panel has them, or another Workspace shows, the page closes as any other.
	 */
	private returnKeys(contentId: string, workspaceId: string, panel: PanelTarget): void {
		const { beginTerminalHandover, runtime } = this.options;
		this.stopWaiting = runtime.subscribeClientView(() => {
			const page = findWorkbenchWebPage(runtime, contentId);
			if (page !== null) {
				const keys = readWorkbenchClientSelection(runtime);
				if (keys !== undefined && keys?.panelId !== page.panelId) this.dispose();
				return;
			}
			this.dispose();
			const handover = beginTerminalHandover();
			// The close itself gives the keys to what it leaves in the window; they go on from there.
			requestAnimationFrame(() => {
				if (!handover.held() || shownWorkspace(runtime) !== workspaceId) return;
				if (showWorkbenchClientTarget(runtime, panel).kind !== 'shown') return;
				runtime.enterArea(panel.terminalContextId);
				handover.complete();
			});
		});
	}
}
