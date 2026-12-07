import type { MessageDescriptor } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { DemoTimeline } from '../demo-timeline';
import type { DemoSession } from '../session';
import type { DemoKey } from '../terminal';
import type { DemoSceneView } from './viewDemoScene';

/** What the demo's window shows: the Desktop Workbench, the terminal interface, or a shell. */
export type DemoWindowMode = 'cli' | 'desktop' | 'tui';

/**
 * Where the Desktop window stands beside the terminal window, the two sharing the stage in thirds:
 * in focus, in two thirds; aside, in one third while the terminal window takes two; wide, across
 * the whole stage while the terminal window steps away, so the File Bar at its right end shows; or
 * closed, while the terminal window takes the whole stage.
 */
export type DemoDeskPlace = 'aside' | 'closed' | 'focus' | 'wide';

/** One of the File Bar's views. */
type DemoFileBarView = 'explorer' | 'search' | 'source-control';

/**
 * An element of the real interface a note points at or the cursor clicks, named by what it shows
 * rather than where it is, so the tour finds it wherever the Workbench lays it out.
 */
export type DemoTarget =
	/** The Panel whose main terminal, or shown child terminal, this is. */
	| { readonly kind: 'panel'; readonly presentationId: string }
	/** The Panels of the Tab the window shows. */
	| { readonly kind: 'panels' }
	/** A Tab's button in the Tab strip of the Workspace the window shows. */
	| { readonly kind: 'tab'; readonly tabId: string }
	| { readonly kind: 'sidebar-workspace'; readonly workspaceId: string }
	/** The Sidebar row or glyph of the Agent in this terminal, or its Workspace's row. */
	| { readonly kind: 'sidebar-agent'; readonly presentationId: string }
	/** The fold control of a main Agent row in the Sidebar, by the main terminal of its Panel. */
	| { readonly kind: 'sidebar-agent-fold'; readonly presentationId: string }
	/**
	 * A Workspace's Agent rows in the Sidebar: its main Agent rows, with the sub-Agent rows they show
	 * and the status lines of the ones they fold.
	 */
	| { readonly kind: 'sidebar-agents'; readonly workspaceId: string }
	/** The child terminal strip at the bottom of the Panel whose main terminal this is. */
	| { readonly kind: 'child-strip'; readonly presentationId: string }
	/** A child terminal's item in the strip of its Panel. */
	| { readonly kind: 'child-item'; readonly presentationId: string }
	| { readonly kind: 'file-bar-toggle' }
	/** The button that shows and hides the Sidebar. */
	| { readonly kind: 'sidebar-toggle' }
	/** The File Bar's button for one of its views. */
	| { readonly kind: 'file-bar-view'; readonly view: DemoFileBarView }
	| { readonly kind: 'file-bar-content' }
	/** A changed file's row in Source Control, by its path in the Workspace. */
	| { readonly kind: 'scm-file'; readonly path: string }
	| { readonly kind: 'diff' }
	/** The button that closes the files open over the Panels. */
	| { readonly kind: 'file-overlay-close' }
	/**
	 * Beside the Desktop window, the terminal window that runs the terminal interface or a shell, as
	 * far as it shows.
	 */
	| { readonly kind: 'interface' }
	| { readonly kind: 'window' };

/** What the File Bar shows, which lives in the Workbench alone and which no Session records. */
export interface DemoFilesView {
	/** The changed file whose diff lies over the Panels, by its path in the Workspace. */
	readonly diff: string | null;
	readonly open: boolean;
	/** The view the tour chose; null leaves the one the File Bar opens on. */
	readonly view: DemoFileBarView | null;
}

/** What a click or a cue leaves the window showing, as a story played ahead records it. */
export type DemoViewEffect =
	/** The Desktop window moves to another place beside the terminal window, or closes. */
	| { readonly kind: 'desk'; readonly place: DemoDeskPlace }
	| { readonly files: Partial<DemoFilesView>; readonly kind: 'files' }
	| { readonly kind: 'none' }
	/** The Sidebar shows, or hides to leave its room to the Panels and the File Bar. */
	| { readonly kind: 'sidebar'; readonly shown: boolean }
	/**
	 * A main Agent row's sub-Agent rows show beneath it in the Sidebar, or fold into its status line;
	 * by the main terminal of its Panel.
	 */
	| { readonly kind: 'sub-agents'; readonly presentationId: string; readonly shown: boolean }
	| { readonly kind: 'tab'; readonly tabId: string }
	| { readonly kind: 'terminal'; readonly presentationId: string }
	| { readonly kind: 'window'; readonly mode: DemoWindowMode }
	| { readonly kind: 'workspace'; readonly workspaceId: string };

/** How long each cue takes, the same whether the tour plays it or a jump plays it ahead. */
export const DEMO_CUE_MILLISECONDS = {
	/** The cursor's travel to its target, and its press. */
	click: 1_100,
	/** The cursor's travel to something it rests beside. */
	point: 800,
	/** A key the tour presses in a terminal. */
	press: 650,
	/** A terminal or Workspace the window turns to without the cursor. */
	reveal: 350,
	/** Each character the tour types, and the pause before it presses Enter. */
	typeCharacter: 38,
	typeSettle: 450,
	/** The window's change to another app: it fades out, and in again on the other. */
	window: 1_000,
} as const;

/** The tour's hand in a step: what it shows the visitor and what it does in the interface. */
export interface DemoCues {
	/** Moves the cursor to `target` and clicks it; `effect` is what the click leaves shown. */
	click(target: DemoTarget, effect: DemoViewEffect): Promise<void>;
	/**
	 * Settles once `test` holds, the Session's time running `rate` times faster meanwhile, as hours
	 * of work pass in seconds.
	 */
	lapse(test: () => boolean, rate: number): Promise<void>;
	/** Shows `note` beside `target` for `duration` milliseconds; it stays until the next note. */
	note(note: MessageDescriptor, target: DemoTarget, duration: number): Promise<void>;
	/** Moves the cursor onto `target`, where it rests. */
	point(target: DemoTarget): Promise<void>;
	/**
	 * Presses a key in a terminal, as the person would at their keyboard: in the window `at` names,
	 * or in the terminal's Panel.
	 */
	press(presentationId: string, key: DemoKey, at?: DemoTarget): Promise<void>;
	/**
	 * Leaves the window showing what `effect` names without the cursor, as a notification, a
	 * shortcut or a change to another app would.
	 */
	show(effect: DemoViewEffect): Promise<void>;
	/** Types `text` into a terminal and presses Enter. */
	type(presentationId: string, text: string): Promise<void>;
	/** Settles once `test` holds, looking again as time passes. */
	until(test: () => boolean): Promise<void>;
	wait(milliseconds: number): Promise<void>;
}

/**
 * How long a `show` cue takes, which a played and a skipped step share. The terminal window widens
 * as the cursor crosses to it, so the cue after it starts as it moves.
 */
export function demoShowMilliseconds(effect: DemoViewEffect): number {
	if (effect.kind === 'desk' && effect.place === 'aside') return DEMO_CUE_MILLISECONDS.reveal;
	return effect.kind === 'window' || effect.kind === 'desk'
		? DEMO_CUE_MILLISECONDS.window
		: DEMO_CUE_MILLISECONDS.reveal;
}

/** Each cue's duration for `text`, which a played and a skipped step share. */
export function demoTypingMilliseconds(text: string): number {
	return [...text].length * DEMO_CUE_MILLISECONDS.typeCharacter + DEMO_CUE_MILLISECONDS.typeSettle;
}

/** How often `until` and `lapse` look again, the same whether the tour plays them or not. */
export const DEMO_UNTIL_POLL_MILLISECONDS = 120;

/** What the window shows as the steps played so far left it, which a jump opens the Workbench on. */
export class DemoStoryView implements DemoSceneView {
	readonly activeTabs = new Map<string, string>();
	/** What the cursor last went to, where it rests while a step stands still. */
	cursor: DemoTarget | null = null;
	/** Where the Desktop window stands beside the terminal window. */
	desk: DemoDeskPlace = 'focus';
	readonly expandedProjectIds: string[] = [];
	files: DemoFilesView = { diff: null, open: false, view: null };
	readonly focusedPanels = new Map<string, string>();
	/** The note showing, which a still state keeps showing. */
	note: { readonly message: MessageDescriptor; readonly target: DemoTarget } | null = null;
	readonly openChildren = new Map<string, TerminalPresentationId>();
	/** Whether the Desktop window shows its Sidebar, as a fresh Workbench does. */
	sidebarShown = true;
	/**
	 * The main Agent rows whose sub-Agent rows the Desktop window's Sidebar shows, by the main
	 * terminals of their Panels; a fresh Workbench folds every one.
	 */
	readonly subAgentsShown = new Set<string>();
	window: DemoWindowMode = 'desktop';
	workspaceId: string;

	public constructor(workspaceId: string) {
		this.workspaceId = workspaceId;
	}

	/** Records what a click left shown; a terminal shows its Workspace, Tab, Panel and drawer. */
	public apply(session: DemoSession, effect: DemoViewEffect): void {
		switch (effect.kind) {
			case 'none':
				return;
			case 'desk':
				this.desk = effect.place;
				return;
			case 'files':
				this.files = { ...this.files, ...effect.files };
				return;
			case 'sidebar':
				this.sidebarShown = effect.shown;
				return;
			case 'sub-agents':
				if (effect.shown) this.subAgentsShown.add(effect.presentationId);
				else this.subAgentsShown.delete(effect.presentationId);
				return;
			case 'window':
				this.window = effect.mode;
				return;
			case 'workspace':
				this.workspaceId = effect.workspaceId;
				return;
			case 'tab': {
				const workspace = session.world.workspaces.find((each) =>
					each.tabs.some((tab) => tab.tabId === effect.tabId),
				);
				if (workspace === undefined) return;
				this.workspaceId = workspace.workspaceId;
				this.activeTabs.set(workspace.terminalContextId, effect.tabId);
				return;
			}
			case 'terminal': {
				const located = session.locate(effect.presentationId);
				if (located === null) return;
				const { panel, tab, workspace } = located;
				this.workspaceId = workspace.workspaceId;
				this.activeTabs.set(workspace.terminalContextId, tab.tabId);
				this.focusedPanels.set(tab.tabId, panel.panelId);
				const child = panel.children.find((each) => each.presentationId === effect.presentationId);
				if (child === undefined) this.openChildren.delete(panel.panelId);
				else this.openChildren.set(panel.panelId, child.presentationId);
				return;
			}
		}
	}

	/**
	 * The terminal the window shows of the Workspace it shows: in its Tab, the focused Panel's open
	 * child terminal, or that Panel's main terminal.
	 */
	public shownTerminal(session: DemoSession): string | null {
		const workspace = session.world.workspaces.find(
			(each) => each.workspaceId === this.workspaceId,
		);
		if (workspace === undefined) return null;
		const activeTab = this.activeTabs.get(workspace.terminalContextId);
		const tab = workspace.tabs.find((each) => each.tabId === activeTab) ?? workspace.tabs[0];
		if (tab === undefined) return null;
		const panels = session.panelsOf(tab);
		const focused = this.focusedPanels.get(tab.tabId);
		const panel = panels.find((each) => each.panelId === focused) ?? panels[0];
		if (panel === undefined) return null;
		return this.openChildren.get(panel.panelId) ?? panel.primary.presentationId;
	}
}

/**
 * The cues of a step played ahead with no time to see it: each takes its time and leaves what it
 * would have, without a cursor, a note, or a page to show them on.
 */
export function instantDemoCues(
	session: DemoSession,
	timeline: DemoTimeline,
	view: DemoStoryView,
): DemoCues {
	const wait = (milliseconds: number): Promise<void> => timeline.wait(milliseconds);
	const until = async (test: () => boolean): Promise<void> => {
		while (!test()) await wait(DEMO_UNTIL_POLL_MILLISECONDS);
	};
	return {
		click: async (target, effect) => {
			view.note = null;
			await wait(DEMO_CUE_MILLISECONDS.click);
			view.apply(session, effect);
			view.cursor = target;
		},
		lapse: (test) => until(test),
		note: async (message, target, duration) => {
			view.note = { message, target };
			await wait(duration);
		},
		point: async (target) => {
			await wait(DEMO_CUE_MILLISECONDS.point);
			view.cursor = target;
		},
		press: async (presentationId, key) => {
			view.note = null;
			await wait(DEMO_CUE_MILLISECONDS.press);
			session.input(presentationId, { key, kind: 'key' });
		},
		show: async (effect) => {
			if (effect.kind === 'window') view.note = null;
			await wait(demoShowMilliseconds(effect));
			view.apply(session, effect);
		},
		type: async (presentationId, text) => {
			view.note = null;
			await wait(demoTypingMilliseconds(text));
			session.input(presentationId, { kind: 'text', text });
			session.input(presentationId, { key: 'enter', kind: 'key' });
		},
		until,
		wait,
	};
}
