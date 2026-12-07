import {
	DEMO_CUE_MILLISECONDS,
	DEMO_UNTIL_POLL_MILLISECONDS,
	demoShowMilliseconds,
	demoTypingMilliseconds,
	type DemoCues,
	type DemoDeskPlace,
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
	/** Where the cursor aims at `element`: its middle, within what the window shows of it. */
	aim(element: Element): DemoPoint | null;
	/**
	 * Clicks `element` in the Desktop window where the cursor did not go, as the pointer's button
	 * going down and up on it.
	 */
	clickElement(element: HTMLElement): void;
	/** Where the cursor stands, or null while it is hidden. */
	cursor(): DemoPoint | null;
	/** Where the Desktop window stands beside the terminal interface's window. */
	desk(): DemoDeskPlace;
	/** Fades the window out, or back in. */
	fade(fading: boolean): void;
	hideNote(): void;
	/** Moves the cursor to `point` and shows it there; once `resting`, it idles there gently. */
	moveCursor(point: DemoPoint, resting: boolean): void;
	/**
	 * Presses the cursor where it stands, leaving a ripple there: the pointer's button goes down on
	 * `element` there, or on what the Desktop window shows there for none, until `releaseCursor`.
	 * Where the window shows `element` only out of the cursor's reach, as past a narrow stage's edge,
	 * the button goes down on it all the same.
	 */
	pressCursor(element: Element | null): void;
	/**
	 * Presses `key` in the Desktop window's terminal `presentationId` through the window's own key
	 * handling; false where the window shows no such terminal.
	 */
	pressKey(presentationId: string, key: DemoKey): boolean;
	/** Lets the cursor's press go, which clicks what the press went down on. */
	releaseCursor(): void;
	/** Resolves once the visitor leaves the terminal window to the tour: at once, unless they hold it. */
	released(): Promise<void>;
	/** Says that the window did not show what a cue points at. */
	reportMissing(target: DemoTarget): void;
	scope(): DemoTargetScope;
	/** Moves the Desktop window to another place beside the terminal window, or closes it. */
	setDesk(place: DemoDeskPlace): void;
	setWindow(mode: DemoWindowMode): void;
	showNote(note: DemoNoteContent): void;
	/** The stage's place on the page, which the cursor's coordinates start from. */
	stageRect(): DOMRect | null;
	window(): DemoWindowMode;
}

/** The step between two of the cursor's positions as it travels. */
const CURSOR_STEP_MILLISECONDS = 16;
/** Of a click's time, the cursor's travel; its press and what the click opens take the rest. */
const CLICK_TRAVEL_MILLISECONDS = 800;
/** How long a click holds the button down, as a person's quick click does. */
const PRESS_HOLD_MILLISECONDS = 90;
/** After a click, how long the tour gives the window to show what the click opened. */
const SETTLE_MILLISECONDS = 120;
/** Of a change to another app, the window's fade out before the other shows. */
const WINDOW_FADE_MILLISECONDS = 450;
/** Where the cursor enters from, as a share of the stage, the first time a step moves it. */
const CURSOR_ENTRY = { x: 0.62, y: 0.92 } as const;
/**
 * The cursor's travel settles like a spring: damped, it passes its target by about 2% and comes
 * back to it as the travel ends.
 */
const SPRING_DAMPING = 0.78;
const SPRING_FREQUENCY = 5.3 / SPRING_DAMPING;
/** How far its path bows from a straight line, as a share of the way, and at most. */
const PATH_BOW = 0.18;
const PATH_BOW_LIMIT = 120;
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

/** Whether `target` names a terminal window as a whole, which a visitor may hold. */
function isTerminalWindow(target: DemoTarget | undefined): boolean {
	return target?.kind === 'interface' || target?.kind === 'window';
}

function springAt(share: number): number {
	const decay = SPRING_DAMPING * SPRING_FREQUENCY;
	const damped = SPRING_FREQUENCY * Math.sqrt(1 - SPRING_DAMPING ** 2);
	const exponent = Math.exp(-decay * share);
	return 1 - exponent * (Math.cos(damped * share) + (decay / damped) * Math.sin(damped * share));
}

/** The share of the way a spring has come in a share of its time, landing exactly as time ends. */
function spring(share: number): number {
	return share >= 1 ? 1 : springAt(share) / springAt(1);
}

/** A point along a path from `from` to `to` that bows a little upward, as a hand's travel does. */
function pathPoint(from: DemoPoint, to: DemoPoint, progress: number): DemoPoint {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const distance = Math.hypot(dx, dy);
	if (distance === 0) return to;
	const upward = dx / distance > 0 ? -1 : 1;
	const bow = Math.min(distance * PATH_BOW, PATH_BOW_LIMIT);
	const control = {
		x: (from.x + to.x) / 2 + upward * (-dy / distance) * bow,
		y: (from.y + to.y) / 2 + upward * (dx / distance) * bow,
	};
	const rest = 1 - progress;
	return {
		x: rest * rest * from.x + 2 * rest * progress * control.x + progress * progress * to.x,
		y: rest * rest * from.y + 2 * rest * progress * control.y + progress * progress * to.y,
	};
}

/**
 * The cues of a step the tour plays on the page: the tour's cursor travels to the real element and
 * clicks it, notes appear beside what they name, and keys and text reach the terminals as a
 * person's would. Each cue takes the Session's time an instant cue takes, so a step ends where a
 * jump would leave it. A cue that would take the terminal window from a visitor who holds it waits
 * first until they give it back. Every cue rejects once `signal` aborts, which is how the tour
 * abandons a step.
 */
export function createLiveDemoCues(
	runtime: DemoWorkbenchRuntime,
	hand: DemoTourHand,
	signal: AbortSignal,
): DemoCues {
	const { clock, session, story } = runtime;
	const { timeline } = session;
	/** The terminals of the terminal window, which a visitor may hold. */
	const terminals = new Set<string>([story.tui, story.cli]);

	/** Waits for `pending`, rejecting at once should `signal` abort first. */
	const abortable = async (pending: () => Promise<void>): Promise<void> => {
		if (signal.aborted) throw abortError();
		let stop = (): void => undefined;
		const aborted = new Promise<never>((_resolve, reject) => {
			const onAbort = (): void => reject(abortError());
			signal.addEventListener('abort', onAbort, { once: true });
			stop = () => signal.removeEventListener('abort', onAbort);
		});
		try {
			await Promise.race([pending(), aborted]);
		} finally {
			stop();
		}
	};

	const wait = (milliseconds: number): Promise<void> =>
		abortable(() => timeline.wait(milliseconds));

	/** Before a cue that takes the terminal window, waits until the visitor gives it back. */
	const takeTerminal = (takes: boolean): Promise<void> =>
		takes ? abortable(() => hand.released()) : Promise.resolve();

	/** Waits until the Session's time reaches `at`. */
	const waitUntil = (at: number): Promise<void> => wait(Math.max(0, at - timeline.now()));

	const until = async (test: () => boolean): Promise<void> => {
		while (!test()) await wait(DEMO_UNTIL_POLL_MILLISECONDS);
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

	/** Moves the cursor onto `target` over `duration`, following the element should it move. */
	const travel = async (target: DemoTarget, duration: number): Promise<HTMLElement | null> => {
		const started = timeline.now();
		const end = started + duration;
		const stage = hand.stageRect();
		const from: DemoPoint = hand.cursor() ?? {
			x: (stage?.width ?? 0) * CURSOR_ENTRY.x,
			y: (stage?.height ?? 0) * CURSOR_ENTRY.y,
		};
		let element: HTMLElement | null = null;
		for (;;) {
			const share = Math.min(1, (timeline.now() - started) / duration);
			element = demoTargetElement(hand.scope(), target) ?? element;
			const to = element === null ? null : hand.aim(element);
			if (to !== null) hand.moveCursor(pathPoint(from, to, spring(share)), share >= 1);
			if (share >= 1) return element;
			await wait(Math.min(CURSOR_STEP_MILLISECONDS, end - timeline.now()));
		}
	};

	/** Turns the window to what `effect` names, as a notification or a shortcut would. */
	const reveal = (effect: DemoViewEffect): void => {
		switch (effect.kind) {
			case 'none':
			case 'files':
			case 'sidebar':
				return;
			case 'desk':
				hand.setDesk(effect.place);
				return;
			case 'window':
				hand.setWindow(effect.mode);
				return;
			case 'workspace':
				session.revealWorkspace(effect.workspaceId);
				return;
			case 'tab':
			case 'terminal': {
				const shown = story.view.shownTerminal(session);
				if (shown !== null) session.reveal(shown);
				return;
			}
		}
	};

	/** Leaves the window as the click would have, should the click not have reached it. */
	const ensure = (effect: DemoViewEffect): void => {
		const { page } = hand.scope();
		switch (effect.kind) {
			case 'none':
			case 'files':
				return;
			case 'sidebar': {
				const toggle = demoTargetElement(hand.scope(), { kind: 'sidebar-toggle' });
				if (toggle !== null && (toggle.getAttribute('aria-pressed') === 'true') !== effect.shown) {
					hand.clickElement(toggle);
				}
				return;
			}
			case 'desk':
				if (hand.desk() !== effect.place) hand.setDesk(effect.place);
				return;
			case 'window':
				if (hand.window() !== effect.mode) hand.setWindow(effect.mode);
				return;
			case 'workspace': {
				const item = page.querySelector(
					`li[data-workspace-id="${CSS.escape(effect.workspaceId)}"]`,
				);
				if (item?.hasAttribute('data-current') !== true) reveal(effect);
				return;
			}
			case 'tab': {
				const tab = page.querySelector(`[role="tab"][data-tab-id="${CSS.escape(effect.tabId)}"]`);
				if (tab?.hasAttribute('data-active') !== true) reveal(effect);
				return;
			}
			case 'terminal': {
				const surface = page.querySelector(
					`[data-terminal-presentation-id="${CSS.escape(effect.presentationId)}"]`,
				);
				const rect = surface?.getBoundingClientRect();
				if (rect === undefined || rect.width === 0 || rect.height === 0) reveal(effect);
				return;
			}
		}
	};

	return {
		click: async (target, effect) => {
			await takeTerminal(isTerminalWindow(target) || effect.kind === 'window');
			const started = timeline.now();
			story.view.note = null;
			hand.hideNote();
			const element = await travel(target, CLICK_TRAVEL_MILLISECONDS);
			if (element === null) hand.reportMissing(target);
			const pressed = started + CLICK_TRAVEL_MILLISECONDS + PRESS_HOLD_MILLISECONDS;
			// Abandoned meanwhile, the press clicks nothing: the cursor leaves the window it pressed in.
			hand.pressCursor(element);
			await waitUntil(pressed);
			hand.releaseCursor();
			story.view.apply(session, effect);
			story.view.cursor = target;
			await waitUntil(pressed + SETTLE_MILLISECONDS);
			ensure(effect);
			await waitUntil(started + DEMO_CUE_MILLISECONDS.click);
		},
		lapse: async (test, rate) => {
			try {
				clock.rate = rate;
				await until(test);
			} finally {
				clock.rate = 1;
			}
		},
		note: async (message, target, duration) => {
			await takeTerminal(isTerminalWindow(target));
			story.view.note = { message, target };
			hand.showNote({ kind: 'note', message, target });
			await show(target, duration);
		},
		point: async (target) => {
			await takeTerminal(isTerminalWindow(target));
			const started = timeline.now();
			await travel(target, DEMO_CUE_MILLISECONDS.point);
			story.view.cursor = target;
			await waitUntil(started + DEMO_CUE_MILLISECONDS.point);
		},
		press: async (presentationId, key, at) => {
			await takeTerminal(isTerminalWindow(at) || terminals.has(presentationId));
			story.view.note = null;
			hand.hideNote();
			const target: DemoTarget = at ?? { kind: 'panel', presentationId };
			hand.showNote({ kind: 'key', label: KEY_LABELS[key] ?? key, target });
			await show(target, DEMO_CUE_MILLISECONDS.press);
			// In the Desktop window the key goes through the window's own key handling to the terminal.
			const inWindow = !isTerminalWindow(at) && !terminals.has(presentationId);
			if (!inWindow || !hand.pressKey(presentationId, key)) {
				session.input(presentationId, { key, kind: 'key' });
			}
			hand.hideNote();
		},
		show: async (effect) => {
			await takeTerminal(effect.kind === 'window');
			const started = timeline.now();
			const duration = demoShowMilliseconds(effect);
			if (effect.kind !== 'window') {
				story.view.apply(session, effect);
				reveal(effect);
				await waitUntil(started + duration);
				return;
			}
			story.view.note = null;
			hand.hideNote();
			hand.fade(true);
			await waitUntil(started + WINDOW_FADE_MILLISECONDS);
			story.view.apply(session, effect);
			hand.setWindow(effect.mode);
			hand.fade(false);
			await waitUntil(started + duration);
		},
		type: async (presentationId, text) => {
			await takeTerminal(terminals.has(presentationId));
			const started = timeline.now();
			story.view.note = null;
			hand.hideNote();
			for (const character of text) {
				session.input(presentationId, { kind: 'text', text: character });
				await wait(DEMO_CUE_MILLISECONDS.typeCharacter);
			}
			await waitUntil(started + demoTypingMilliseconds(text));
			session.input(presentationId, { key: 'enter', kind: 'key' });
		},
		until,
		wait,
	};
}
