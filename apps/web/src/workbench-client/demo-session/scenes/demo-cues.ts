import type { MessageDescriptor } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { DemoTimeline } from '../demo-timeline';
import type { DemoSession } from '../session';
import type { DemoKey } from '../terminal';
import type { DemoSceneView } from './viewDemoScene';

/** What the demo's window shows: the Desktop Workbench, the terminal interface, or a shell. */
export type DemoWindowMode = 'cli' | 'desktop' | 'tui';

/**
 * An element of the real interface a note points at or the pointer clicks, named by what it shows
 * rather than where it is, so the tour finds it wherever the Workbench lays it out.
 */
export type DemoTarget =
	/** The Panel whose main terminal, or shown child terminal, this is. */
	| { readonly kind: 'panel'; readonly presentationId: string }
	/** The Panels of the Tab the window shows. */
	| { readonly kind: 'panels' }
	| { readonly kind: 'sidebar-workspace'; readonly workspaceId: string }
	/** The Sidebar row or glyph of the Agent in this terminal, or its Workspace's row. */
	| { readonly kind: 'sidebar-agent'; readonly presentationId: string }
	/** The child terminal strip at the bottom of the Panel whose main terminal this is. */
	| { readonly kind: 'child-strip'; readonly presentationId: string }
	| { readonly kind: 'file-bar-toggle' }
	/** The File Bar's button for one of its views. */
	| { readonly kind: 'file-bar-view'; readonly view: 'explorer' | 'search' | 'source-control' }
	| { readonly kind: 'file-bar-content' }
	/** A changed file's row in Source Control, by its path in the Workspace. */
	| { readonly kind: 'scm-file'; readonly path: string }
	| { readonly kind: 'diff' }
	/** The button that closes the files open over the Panels. */
	| { readonly kind: 'file-overlay-close' }
	| { readonly kind: 'window' };

/** What a click or a cue leaves the window showing, as a story played ahead records it. */
export type DemoViewEffect =
	| { readonly kind: 'none' }
	| { readonly kind: 'terminal'; readonly presentationId: string }
	| { readonly kind: 'window'; readonly mode: DemoWindowMode }
	| { readonly kind: 'workspace'; readonly workspaceId: string };

/** How long each cue takes, the same whether the tour plays it or a jump plays it ahead. */
export const DEMO_CUE_MILLISECONDS = {
	/** The pointer's travel to its target, and its press. */
	click: 1_100,
	/** A key the tour presses in a terminal. */
	press: 650,
	/** A terminal or Workspace the window turns to without the pointer. */
	reveal: 350,
	/** Each character the tour types, and the pause before it presses Enter. */
	typeCharacter: 38,
	typeSettle: 450,
	/** The window's change to another app: it fades out, and in again on the other. */
	window: 1_000,
} as const;

/** The tour's hand in a chapter: what it shows the visitor and what it does in the interface. */
export interface DemoCues {
	/** Moves the pointer to `target` and clicks it; `effect` is what the click leaves shown. */
	click(target: DemoTarget, effect: DemoViewEffect): Promise<void>;
	/** Shows `note` beside `target` for `duration` milliseconds; it stays until the next note. */
	note(note: MessageDescriptor, target: DemoTarget, duration: number): Promise<void>;
	/** Presses a key in a terminal, as the person would at their keyboard. */
	press(presentationId: string, key: DemoKey): Promise<void>;
	/**
	 * Leaves the window showing what `effect` names without the pointer, as a notification, a
	 * shortcut or a change to another app would.
	 */
	show(effect: DemoViewEffect): Promise<void>;
	/** Types `text` into a terminal and presses Enter. */
	type(presentationId: string, text: string): Promise<void>;
	/** Settles once `test` holds, looking again as time passes. */
	until(test: () => boolean): Promise<void>;
	wait(milliseconds: number): Promise<void>;
}

/** How long a `show` cue takes, which a played and a skipped chapter share. */
export function demoShowMilliseconds(effect: DemoViewEffect): number {
	return effect.kind === 'window' ? DEMO_CUE_MILLISECONDS.window : DEMO_CUE_MILLISECONDS.reveal;
}

/** Each cue's duration for `text`, which a played and a skipped chapter share. */
export function demoTypingMilliseconds(text: string): number {
	return [...text].length * DEMO_CUE_MILLISECONDS.typeCharacter + DEMO_CUE_MILLISECONDS.typeSettle;
}

/** How often `until` looks again. */
const UNTIL_POLL_MILLISECONDS = 120;

/** What the window shows as the chapters played so far left it, which a jump opens the Workbench on. */
export class DemoStoryView implements DemoSceneView {
	readonly activeTabs = new Map<string, string>();
	readonly expandedProjectIds: string[] = [];
	readonly focusedPanels = new Map<string, string>();
	/** The last note shown, which a still state keeps showing. */
	note: { readonly message: MessageDescriptor; readonly target: DemoTarget } | null = null;
	readonly openChildren = new Map<string, TerminalPresentationId>();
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
			case 'window':
				this.window = effect.mode;
				return;
			case 'workspace':
				this.workspaceId = effect.workspaceId;
				return;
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
}

/**
 * The cues of a chapter played ahead with no time to see it: each takes its time and leaves what it
 * would have, without a pointer, a note, or a page to show them on.
 */
export function instantDemoCues(
	session: DemoSession,
	timeline: DemoTimeline,
	view: DemoStoryView,
): DemoCues {
	const wait = (milliseconds: number): Promise<void> => timeline.wait(milliseconds);
	return {
		click: async (_target, effect) => {
			await wait(DEMO_CUE_MILLISECONDS.click);
			view.apply(session, effect);
		},
		note: async (message, target, duration) => {
			view.note = { message, target };
			await wait(duration);
		},
		press: async (presentationId, key) => {
			await wait(DEMO_CUE_MILLISECONDS.press);
			session.input(presentationId, { key, kind: 'key' });
		},
		show: async (effect) => {
			await wait(demoShowMilliseconds(effect));
			view.apply(session, effect);
		},
		type: async (presentationId, text) => {
			await wait(demoTypingMilliseconds(text));
			session.input(presentationId, { kind: 'text', text });
			session.input(presentationId, { key: 'enter', kind: 'key' });
		},
		until: async (test) => {
			while (!test()) await wait(UNTIL_POLL_MILLISECONDS);
		},
		wait,
	};
}
