import {
	DEMO_CUE_MILLISECONDS,
	demoShowMilliseconds,
	demoTypingMilliseconds,
	type DemoCues,
	type DemoTarget,
	type DemoViewEffect,
	type DemoWindowMode,
	type DemoWorkbenchRuntime,
} from '../workbench-client';
import { demoTargetElement, type DemoTargetScope } from './demo-targets';

type DemoKey = Parameters<DemoCues['press']>[1];
type DemoNoteMessage = Parameters<DemoCues['note']>[0];

/** A point in the stage's own coordinates. */
export interface DemoPoint {
	readonly x: number;
	readonly y: number;
}

/** What the tour shows over the window: a note, or the key it presses. */
export type DemoNoteContent =
	| { readonly kind: 'key'; readonly label: string; readonly target: DemoTarget }
	| { readonly kind: 'note'; readonly message: DemoNoteMessage; readonly target: DemoTarget };

/** The tour's hand on the page, which the stage lends the cues. */
export interface DemoTourHand {
	/** Fades the window out, or back in. */
	fade(fading: boolean): void;
	hideNote(): void;
	/** Moves the drawn pointer to `point` and shows it. */
	movePointer(point: DemoPoint): void;
	/** Where the drawn pointer is, or null while it is hidden. */
	pointer(): DemoPoint | null;
	/** Plays the pointer's click. */
	pressPointer(): void;
	/** Says that the window did not show what a cue points at. */
	reportMissing(target: DemoTarget): void;
	scope(): DemoTargetScope;
	setWindow(mode: DemoWindowMode): void;
	showNote(note: DemoNoteContent): void;
	/** The stage's place on the page, which the pointer's coordinates start from. */
	stageRect(): DOMRect | null;
	window(): DemoWindowMode;
}

/** The step between two of the pointer's positions as it travels. */
const POINTER_STEP_MILLISECONDS = 16;
/** Of a click's time, what the press and what follows take after the pointer arrives. */
const PRESS_MILLISECONDS = 300;
/** After a click, how long the tour gives the window to show what the click opened. */
const SETTLE_MILLISECONDS = 120;
const UNTIL_POLL_MILLISECONDS = 120;
/** Of a change to another app, the window's fade out before the other shows. */
const WINDOW_FADE_MILLISECONDS = 450;
/** Where the pointer enters from, as a share of the stage, the first time a chapter moves it. */
const POINTER_ENTRY = { x: 0.62, y: 0.92 } as const;
const KEY_LABELS: Partial<Readonly<Record<DemoKey, string>>> = {
	down: '↓',
	enter: '⏎',
	escape: '⎋',
	tab: '⇥',
	up: '↑',
};

function abortError(): DOMException {
	return new DOMException('The tour stopped.', 'AbortError');
}

/** Eases a travel's share of time into its share of the way: quick to start, gentle to land. */
function ease(share: number): number {
	return 1 - (1 - share) ** 3;
}

/**
 * The cues of a chapter the tour plays on the page: the drawn pointer travels to the real element
 * and clicks it, notes appear beside what they name, and keys and text reach the terminals as a
 * person's would. Each cue takes the time an instant cue takes, so a chapter ends where a jump would
 * leave it. Every cue rejects once `signal` aborts, which is how the tour stops.
 */
export function createLiveDemoCues(
	runtime: DemoWorkbenchRuntime,
	hand: DemoTourHand,
	signal: AbortSignal,
): DemoCues {
	const { session, story } = runtime;
	const { timeline } = session;

	const wait = async (milliseconds: number): Promise<void> => {
		if (signal.aborted) throw abortError();
		let stop = (): void => undefined;
		const aborted = new Promise<never>((_resolve, reject) => {
			const onAbort = (): void => reject(abortError());
			signal.addEventListener('abort', onAbort, { once: true });
			stop = () => signal.removeEventListener('abort', onAbort);
		});
		try {
			await Promise.race([timeline.wait(milliseconds), aborted]);
		} finally {
			stop();
		}
	};

	const centerOf = (element: Element): DemoPoint | null => {
		const stage = hand.stageRect();
		if (stage === null) return null;
		const rect = element.getBoundingClientRect();
		return {
			x: rect.left + rect.width / 2 - stage.left,
			y: rect.top + rect.height / 2 - stage.top,
		};
	};

	const shows = (target: DemoTarget): boolean => demoTargetElement(hand.scope(), target) !== null;

	/**
	 * Waits out a note or key shown over `target`, which counts as missing only when the window shows
	 * it neither as the cue starts nor as it ends: what a click just opened may still be on its way.
	 */
	const show = async (target: DemoTarget, duration: number): Promise<void> => {
		const shownAtStart = shows(target);
		await wait(duration);
		if (!shownAtStart && !shows(target)) hand.reportMissing(target);
	};

	/** Moves the pointer onto `target` over `duration`, following the element should it move. */
	const travel = async (target: DemoTarget, duration: number): Promise<HTMLElement | null> => {
		const started = timeline.now();
		const stage = hand.stageRect();
		const from: DemoPoint = hand.pointer() ?? {
			x: (stage?.width ?? 0) * POINTER_ENTRY.x,
			y: (stage?.height ?? 0) * POINTER_ENTRY.y,
		};
		let element = demoTargetElement(hand.scope(), target);
		for (;;) {
			const share = Math.min(1, (timeline.now() - started) / duration);
			element = demoTargetElement(hand.scope(), target) ?? element;
			const to = element === null ? null : centerOf(element);
			if (to !== null) {
				const step = ease(share);
				hand.movePointer({
					x: from.x + (to.x - from.x) * step,
					y: from.y + (to.y - from.y) * step,
				});
			}
			if (share >= 1) return element;
			await wait(Math.min(POINTER_STEP_MILLISECONDS, duration - (timeline.now() - started)));
		}
	};

	/** Turns the window to what `effect` names, as a notification or a shortcut would. */
	const reveal = (effect: DemoViewEffect): void => {
		switch (effect.kind) {
			case 'none':
				return;
			case 'window':
				hand.setWindow(effect.mode);
				return;
			case 'workspace':
				session.revealWorkspace(effect.workspaceId);
				return;
			case 'terminal':
				session.reveal(effect.presentationId);
				return;
		}
	};

	/** Leaves the window as the click would have, should the click not have reached it. */
	const ensure = (effect: DemoViewEffect): void => {
		switch (effect.kind) {
			case 'none':
				return;
			case 'window':
				if (hand.window() !== effect.mode) hand.setWindow(effect.mode);
				return;
			case 'workspace': {
				const item = hand
					.scope()
					.page.querySelector(`li[data-workspace-id="${CSS.escape(effect.workspaceId)}"]`);
				if (item?.hasAttribute('data-current') !== true)
					session.revealWorkspace(effect.workspaceId);
				return;
			}
			case 'terminal': {
				const surface = hand
					.scope()
					.page.querySelector(
						`[data-terminal-presentation-id="${CSS.escape(effect.presentationId)}"]`,
					);
				const rect = surface?.getBoundingClientRect();
				if (rect === undefined || rect.width === 0 || rect.height === 0) {
					session.reveal(effect.presentationId);
				}
				return;
			}
		}
	};

	return {
		click: async (target, effect) => {
			hand.hideNote();
			const element = await travel(target, DEMO_CUE_MILLISECONDS.click - PRESS_MILLISECONDS);
			if (element === null) hand.reportMissing(target);
			hand.pressPointer();
			element?.click();
			story.view.apply(session, effect);
			await wait(SETTLE_MILLISECONDS);
			ensure(effect);
			await wait(PRESS_MILLISECONDS - SETTLE_MILLISECONDS);
		},
		note: async (message, target, duration) => {
			story.view.note = { message, target };
			hand.showNote({ kind: 'note', message, target });
			await show(target, duration);
		},
		press: async (presentationId, key) => {
			hand.hideNote();
			const target: DemoTarget = { kind: 'panel', presentationId };
			hand.showNote({ kind: 'key', label: KEY_LABELS[key] ?? key, target });
			await show(target, DEMO_CUE_MILLISECONDS.press);
			session.input(presentationId, { key, kind: 'key' });
			hand.hideNote();
		},
		show: async (effect) => {
			const duration = demoShowMilliseconds(effect);
			story.view.apply(session, effect);
			if (effect.kind !== 'window') {
				reveal(effect);
				await wait(duration);
				return;
			}
			hand.hideNote();
			hand.fade(true);
			await wait(WINDOW_FADE_MILLISECONDS);
			reveal(effect);
			hand.fade(false);
			await wait(duration - WINDOW_FADE_MILLISECONDS);
		},
		type: async (presentationId, text) => {
			hand.hideNote();
			const started = timeline.now();
			for (const character of text) {
				session.input(presentationId, { kind: 'text', text: character });
				await wait(DEMO_CUE_MILLISECONDS.typeCharacter);
			}
			const typed = timeline.now() - started;
			await wait(Math.max(0, demoTypingMilliseconds(text) - typed));
			session.input(presentationId, { key: 'enter', kind: 'key' });
		},
		until: async (test) => {
			while (!test()) await wait(UNTIL_POLL_MILLISECONDS);
		},
		wait,
	};
}
