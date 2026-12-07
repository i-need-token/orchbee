import { websiteDemoMessages, type MessageDescriptor } from '@orchbee/i18n';
import { z } from 'zod';

import type { WebApplicationRouting } from '../application-routing';
import type {
	DemoDeskPlace,
	DemoTarget,
	DemoWindowMode,
	DemoWorkbenchRuntime,
} from '../workbench-client';
import {
	createLiveDemoCues,
	type DemoNoteContent,
	type DemoPoint,
	type DemoTourHand,
} from './createLiveDemoCues';
import { demoTargetElement, demoTargetRect, type DemoTargetScope } from './demo-targets';
import { DemoPointer } from './DemoPointer';
import { placeDemoNote } from './placeDemoNote';
import { pressDemoTerminalKey } from './pressDemoTerminalKey';
import { restoreDemoColumns } from './restoreDemoColumns';

/** What one run of the story needs: a fresh Session and the Workbench's routes over it. */
export interface DemoEpisodeParts {
	readonly routing: WebApplicationRouting;
	readonly runtime: DemoWorkbenchRuntime;
}

export interface DemoEpisode extends DemoEpisodeParts {
	readonly id: number;
}

/** What the stage shows: the episode's Workbench, the window it shows, and the window's theme. */
export interface DemoStageState {
	readonly colorTheme: string | null;
	/** Where the Desktop window stands beside the terminal interface's window. */
	readonly desk: DemoDeskPlace;
	readonly episode: DemoEpisode | null;
	/** Before the story starts over, the window fades out and back. */
	readonly fading: boolean;
	/** Whether the visitor holds the terminal window, which the tour leaves to them until they give it back. */
	readonly held: boolean;
	/** Whether the window stands still: its own animations stop with the Session's time. */
	readonly still: boolean;
	readonly theme: string | null;
	readonly window: DemoWindowMode;
}

export interface DemoRailState {
	readonly chapter: number;
	readonly chapters: readonly MessageDescriptor[];
	readonly dark: boolean;
	readonly playing: boolean;
}

export interface DemoNoteState {
	readonly content: DemoNoteContent;
	readonly id: number;
}

/** Inside another page's frame, what the step is about, which stays bright while the rest dims. */
export interface DemoSpotState {
	readonly id: number;
	readonly target: DemoTarget;
}

export interface DemoTourOptions {
	/** Inside another page's frame, the tour shows the step that page asks for. */
	readonly embedded: boolean;
	/** A fresh Session that stands after the story's first `steps` steps. */
	readonly openEpisode: (steps: number, signal: AbortSignal) => Promise<DemoEpisodeParts>;
	/** `?paused`: the tour stands at its step without moving on. */
	readonly paused: boolean;
	/**
	 * Starts the code editor while a step stands before one that opens it, until `signal` aborts as
	 * the tour moves on; resolves whether it started.
	 */
	readonly prepareCodeEditor: (signal: AbortSignal) => Promise<boolean>;
	/** No step plays for the visitor: each shows as it ends, standing still. */
	readonly reducedMotion: boolean;
	readonly setDark: (dark: boolean) => void;
	/** `?step=`: the step the tour opens at; its start otherwise. */
	readonly step: number | null;
	readonly view: Window;
}

type DemoPhase = 'loading' | 'playing' | 'settled';

/** How far the cursor's drawing reaches from its point toward each edge, in pixels. */
interface DemoCursorReach {
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
}

/** The window's fade before the story starts over. */
const FADE_MILLISECONDS = 450;
/** How long the tour, playing by itself, lets each step stand before the next, and the last. */
const HOLD_MILLISECONDS = 2_200;
const HOLD_LAST_MILLISECONDS = 4_000;
/** How often the page's title looks for an Agent that waits for the person. */
const TITLE_POLL_MILLISECONDS = 400;
/** How often a resting cursor follows what it rests on, as the window lays itself out. */
const CURSOR_FOLLOW_MILLISECONDS = 250;
/** The cursor's point stays this far inside what the stage shows until its drawing is measured. */
const CURSOR_EDGE = 4;
/**
 * Where the cursor goes to a terminal window as a whole, clear of its text, as shares across and
 * down what shows of the window: low in the terminal interface's Sidebar, or low on a shell's
 * right.
 */
const REST_INTERFACE = { x: 0.1, y: 0.8 } as const;
const REST_SHELL = { x: 0.78, y: 0.82 } as const;
/** The cursor's press, and the ripple it leaves. */
const PRESS_MILLISECONDS = 280;
const RIPPLE_MILLISECONDS = 520;
/** One round of the cursor's idle drift. */
const DRIFT_MILLISECONDS = 2_400;
/** How often a resting cursor's pointer goes where its drifting drawing points. */
const POINTER_REST_MILLISECONDS = 200;
const PRODUCT_TITLE = 'Orchbee';
/** The messages a framing page and the demo exchange. */
const MESSAGE_TYPE = 'orchbee-demo';
/** What pops in as it arrives in the Sidebar while a step plays inside another page's frame. */
const ARRIVAL_SELECTOR = '[data-agent-row], [data-slot="workbench-workspace-agent-status"] button';
const ARRIVAL_MILLISECONDS = 360;
const ARRIVAL_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
/** The furthest step a framing page may ask for; the story's own count bounds it further. */
const STEP_LIMIT = 99;
const ParentCommandSchema = z.union([
	z.object({
		command: z.literal('step'),
		step: z.number().int().min(0).max(STEP_LIMIT),
		type: z.literal(MESSAGE_TYPE),
	}),
	z.object({ command: z.enum(['pause', 'play']), type: z.literal(MESSAGE_TYPE) }),
	z.object({
		command: z.literal('shown'),
		type: z.literal(MESSAGE_TYPE),
		width: z.number().positive(),
	}),
	z.object({
		command: z.literal('theme'),
		theme: z.enum(['dark', 'light']),
		type: z.literal(MESSAGE_TYPE),
	}),
]);

function isAbort(error: unknown): boolean {
	return error instanceof DOMException && error.name === 'AbortError';
}

function disposeEpisode(episode: DemoEpisodeParts): void {
	episode.routing.dispose();
	episode.runtime.dispose();
}

function sameTarget(left: DemoTarget, right: DemoTarget): boolean {
	return JSON.stringify(left) === JSON.stringify(right);
}

/** Whether `target` names a terminal window as a whole, rather than a part of the Desktop window. */
function isTerminalWindow(target: DemoTarget | null): boolean {
	return target?.kind === 'interface' || target?.kind === 'window';
}

/** The Sidebar's rows and glyphs in what was just added to the window. */
function arrivals(node: Element): Element[] {
	const found = node.matches(ARRIVAL_SELECTOR) ? [node] : [];
	found.push(...node.querySelectorAll(ARRIVAL_SELECTOR));
	return found;
}

/**
 * The website demo's tour over the real Workbench, told in steps. The page asks for a step, or the
 * tour moves on by itself; the step after the one shown plays for the visitor, with the tour's
 * cursor and notes, then stands still at its end. Any other step opens a fresh Session that played
 * ahead to it with no time to see it: back to an earlier step's end, or forward to the start of the
 * step asked for, which then plays. Steps passed quickly never queue. The visitor watches the
 * Desktop window, which takes no pointer or keys; a pointer down in the terminal window beside it
 * hands that window to them, and the tour holds every cue that would take it until they give it
 * back. The wheel there scrolls the page, as it does over the rest of the stage.
 */
export class DemoTour {
	readonly #listeners = new Set<() => void>();
	/** The targets already reported missing, each once for the page. */
	readonly #missing = new Set<string>();
	readonly #mounted = new Map<number, () => void>();
	readonly #options: DemoTourOptions;
	readonly #retired: DemoEpisode[] = [];
	/** Whether the Session stopped partway through a step, which no step's end can show. */
	#abandoned = false;
	/** Whether the next fresh Session stands before the step asked for, which then plays. */
	#animateJump: boolean;
	/** Whether the tour moves on by itself, step after step, starting over after the last. */
	#autoplay: boolean;
	/** Whether a build failed, after which the tour stays where it is. */
	#broken = false;
	/** The Session being built: the step it will stand after, and how to abandon it. */
	#building: { readonly controller: AbortController; readonly steps: number } | null = null;
	#cursor: HTMLElement | null = null;
	#cursorAt: DemoPoint | null = null;
	/** How far the cursor's drawing reaches from its point each way, once measured. */
	#cursorReach: DemoCursorReach | null = null;
	#cursorTimer: number | null = null;
	/** Stops the code editor's start, which waits for the tour to stand still. */
	#codeEditorStart: AbortController | null = null;
	/** Whether the code editor started for the page, which it does once. */
	#codeEditorStarted = false;
	/** Where the Desktop window stands beside the terminal interface's window. */
	#desk: DemoDeskPlace = 'focus';
	#disposed = false;
	#drift: Animation | null = null;
	#driving = false;
	#episode: DemoEpisode | null = null;
	#fading = false;
	/** Time stands still, as the visitor or the framing page asked. */
	#frozen = false;
	/** The step the tour should stand at the end of. */
	#goal: number;
	/** Whether the visitor holds the terminal window, whose cues then wait for them to give it back. */
	#held = false;
	#hold: number | null = null;
	#interfaceElement: HTMLElement | null = null;
	/** How much of the stage, from its left edge, the framing page shows, when it crops the frame. */
	#shownWidth: number | null = null;
	/** How the step playing now is abandoned. */
	#live: AbortController | null = null;
	#note: DemoNoteState | null = null;
	#noteIds = 0;
	#observer: MutationObserver | null = null;
	#openings = 0;
	#phase: DemoPhase = 'loading';
	/** The tour's mouse in the Desktop window, from the tour's start. */
	#pointer: DemoPointer | null = null;
	/** Where the pointer stands in the page's viewport, the cursor's drift aside. */
	#pointerAt: DemoPoint | null = null;
	#pointerRest: number | null = null;
	/** How many steps the episode's Session stands after. */
	#position = 0;
	#posted = '';
	#railState: DemoRailState;
	/** The cues that wait for the visitor to give the terminal window back. */
	#releases: (() => void)[] = [];
	/** Whether the episode's Sidebar and File Bar have yet to show as the story's view records. */
	#restoreColumns = false;
	#spot: DemoSpotState | null = null;
	#spots = 0;
	#stage: HTMLElement | null = null;
	#stageState: DemoStageState;
	#title = PRODUCT_TITLE;
	#titleTimer: number | null = null;
	/** Wakes the step playing now, to look at the step asked for again. */
	#wake: (() => void) | null = null;
	#window: DemoWindowMode = 'desktop';
	#windowElement: HTMLElement | null = null;

	public constructor(options: DemoTourOptions) {
		this.#options = options;
		const { embedded, paused, reducedMotion, step } = options;
		this.#autoplay = !embedded && !paused && !reducedMotion;
		this.#animateJump = this.#autoplay;
		const asked = step ?? 0;
		// Playing by itself, or standing still for a visitor who reduces motion, the tour opens on its
		// first step rather than before it.
		this.#goal = this.#autoplay || (reducedMotion && !embedded) ? Math.max(asked, 1) : asked;
		this.#stageState = this.#nextStage(null);
		this.#railState = this.#nextRail(null);
	}

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	public readonly stage = (): DemoStageState => this.#stageState;

	public readonly rail = (): DemoRailState => this.#railState;

	public readonly note = (): DemoNoteState | null => this.#note;

	public readonly spotlight = (): DemoSpotState | null => this.#spot;

	/** Inside another page's frame, which shows the tour's place and controls in its stead. */
	public get embedded(): boolean {
		return this.#options.embedded;
	}

	public start(): void {
		const { embedded, view } = this.#options;
		this.#observer = new MutationObserver(() => this.#emit());
		this.#observer.observe(view.document.documentElement, {
			attributeFilter: ['data-color-theme', 'data-theme'],
			attributes: true,
		});
		this.#titleTimer = view.setInterval(() => this.#syncTitle(), TITLE_POLL_MILLISECONDS);
		if (embedded) view.addEventListener('message', this.#onMessage);
		this.#pointer = new DemoPointer(view);
		this.#pointer.attach(this.#windowElement);
		void this.#drive();
	}

	public dispose(): void {
		const { view } = this.#options;
		this.#disposed = true;
		this.#clearHold();
		this.#stopFollowing();
		this.#stopDrift();
		this.#building?.controller.abort();
		this.#live?.abort();
		this.#wake?.();
		this.#observer?.disconnect();
		this.#pointer?.dispose();
		this.#pointer = null;
		this.#stopCodeEditorStart();
		if (this.#titleTimer !== null) view.clearInterval(this.#titleTimer);
		view.removeEventListener('message', this.#onMessage);
		for (const resolve of this.#mounted.values()) resolve();
		this.#mounted.clear();
		this.attachStage(null);
		this.attachInterface(null);
		for (const episode of this.#retired.splice(0)) disposeEpisode(episode);
		if (this.#episode !== null) disposeEpisode(this.#episode);
		this.#episode = null;
	}

	/** The stage shows episode `id`; the episodes it replaced can go. */
	public readonly shown = (id: number): void => {
		for (const episode of this.#retired.splice(0)) disposeEpisode(episode);
		for (const [waiting, resolve] of this.#mounted) {
			if (waiting > id) continue;
			this.#mounted.delete(waiting);
			resolve();
		}
	};

	public readonly attachStage = (element: HTMLElement | null): void => {
		this.#stage = element;
		this.#shareShownWidth();
	};

	public readonly attachWindow = (element: HTMLElement | null): void => {
		this.#windowElement = element;
		this.#pointer?.attach(element);
	};

	public readonly attachCursor = (element: HTMLElement | null): void => {
		this.#cursor = element;
	};

	/**
	 * The terminal window beside the Desktop window, inside another page's frame: a pointer down in
	 * it hands it to the visitor, and its wheel goes past its terminal to scroll the page.
	 */
	public readonly attachInterface = (element: HTMLElement | null): void => {
		const previous = this.#interfaceElement;
		previous?.removeEventListener('pointerdown', this.#onInterfacePointer, true);
		previous?.removeEventListener('wheel', this.#onInterfaceWheel, true);
		this.#interfaceElement = element;
		element?.addEventListener('pointerdown', this.#onInterfacePointer, true);
		element?.addEventListener('wheel', this.#onInterfaceWheel, { capture: true, passive: true });
	};

	/**
	 * Gives the terminal window back to the tour: what the visitor started in it ends, the terminal
	 * interface starts again where the tour wants it, and the cues that waited for it go on.
	 */
	public readonly resume = (): void => {
		const episode = this.#episode;
		if (!this.#held || episode === null) return;
		this.#held = false;
		const { clock, session, story } = episode.runtime;
		session.resetShell(story.cli);
		session.resumeInterface(story.tui);
		session.holdInterface(false);
		if (this.#phase !== 'playing' || this.#frozen) clock.pause();
		const active = this.#options.view.document.activeElement;
		if (active instanceof HTMLElement && this.#interfaceElement?.contains(active) === true) {
			active.blur();
		}
		this.#release();
		if (this.#phase === 'settled') this.#restCursor(episode);
		this.#emit();
	};

	/**
	 * Where the spotlit target lies on the page when it lies in `frame`, one of the windows:
	 * 'elsewhere' while it lies in the other, and null while neither shows it or the visitor holds
	 * `frame`, which then never dims.
	 */
	public readonly spotRect = (
		target: DemoTarget,
		frame: HTMLElement,
	): DOMRect | 'elsewhere' | null => {
		const episode = this.#episode;
		if (episode === null || (this.#held && frame === this.#interfaceElement)) return null;
		const scope = this.#scope(episode);
		const element = demoTargetElement(scope, target);
		if (element === null) return null;
		// The other window shows none of this one.
		if (!frame.contains(element)) return 'elsewhere';
		const rect = demoTargetRect(scope, target);
		return rect === null
			? null
			: new DOMRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);
	};

	/** Where a note of `size` stands on the stage, or null while its target is not shown. */
	public readonly placeNote = (
		content: DemoNoteContent,
		size: { readonly height: number; readonly width: number },
	): DemoPoint | null => {
		const episode = this.#episode;
		const stage = this.#stage;
		if (episode === null || stage === null) return null;
		const target = demoTargetRect(this.#scope(episode), content.target);
		if (target === null) return null;
		const bounds = stage.getBoundingClientRect();
		const placed = placeDemoNote({
			bounds,
			kind: content.kind === 'key' ? 'key' : content.target.kind,
			size,
			target,
		});
		return { x: placed.x - bounds.left, y: placed.y - bounds.top };
	};

	public readonly togglePlay = (): void => {
		if (this.#autoplay && !this.#frozen) {
			this.#frozen = true;
			this.#episode?.runtime.clock.pause();
			this.#clearHold();
		} else {
			this.#autoplay = true;
			this.#unfreeze();
		}
		this.#emit();
	};

	public readonly chooseChapter = (chapter: number): void => {
		const steps = this.#episode?.runtime.story.steps ?? [];
		const first = steps.findIndex((step) => step.chapter === chapter);
		if (first === -1) return;
		this.#abandoned = true;
		this.#setGoal(first + 1, true);
	};

	public readonly toggleDark = (): void => {
		this.#options.setDark(!this.#dark());
	};

	/**
	 * Asks for the end of step `goal`. The step after the one shown plays; any other opens a fresh
	 * Session there, which stands before it once `animate` says the step should play.
	 */
	#setGoal(goal: number, animate?: boolean): void {
		const count = this.#episode?.runtime.story.steps.length ?? STEP_LIMIT;
		const next = Math.max(0, Math.min(goal, count));
		const from = this.#building?.steps ?? this.#position;
		this.#animateJump = animate ?? next > from;
		this.#goal = next;
		this.#clearHold();
		const building = this.#building;
		if (building !== null && building.steps !== this.#buildTarget()) {
			building.controller.abort();
		}
		this.#wake?.();
		void this.#drive();
	}

	/** Where a fresh Session for the step asked for stands: at its end, or before it to play it. */
	#buildTarget(): number {
		const goal = this.#goal;
		return this.#animateJump && !this.#options.reducedMotion && goal > 0 ? goal - 1 : goal;
	}

	async #drive(): Promise<void> {
		if (this.#driving) return;
		this.#driving = true;
		try {
			for (;;) {
				if (this.#disposed || this.#broken) return;
				const episode = this.#episode;
				const goal = this.#goal;
				if (episode === null || this.#abandoned) {
					await this.#build(this.#buildTarget());
					continue;
				}
				if (goal === this.#position) {
					if (this.#phase !== 'settled') await this.#settle(episode);
					if (this.#goal === goal && this.#episode === episode && !this.#abandoned) return;
					continue;
				}
				if (goal === this.#position + 1 && !this.#options.reducedMotion) {
					await this.#playStep(episode, this.#position);
					continue;
				}
				this.#abandoned = true;
			}
		} finally {
			this.#driving = false;
		}
	}

	/** Opens a fresh Session that stands after `steps` steps, and shows it. */
	async #build(steps: number): Promise<void> {
		const controller = new AbortController();
		this.#building = { controller, steps };
		this.#openings += 1;
		const id = this.#openings;
		this.#episode?.runtime.clock.pause();
		this.#stopCodeEditorStart();
		this.#phase = 'loading';
		this.#stopFollowing();
		this.#hideCursor();
		this.#spot = null;
		this.#setNote(null);
		this.#emit();
		let parts: DemoEpisodeParts;
		try {
			parts = await this.#options.openEpisode(steps, controller.signal);
		} catch (error) {
			if (this.#building?.controller === controller) this.#building = null;
			if (!controller.signal.aborted && !this.#disposed) {
				this.#options.view.reportError(error);
				this.#broken = true;
			}
			return;
		}
		if (this.#building?.controller === controller) this.#building = null;
		if (controller.signal.aborted || this.#disposed) {
			disposeEpisode(parts);
			return;
		}
		const previous = this.#episode;
		if (previous !== null) this.#retired.push(previous);
		this.#episode = { ...parts, id };
		// A fresh Session's terminal window is the tour's, whatever the visitor did in the last one.
		this.#held = false;
		this.#release();
		this.#abandoned = false;
		this.#fading = false;
		this.#position = steps;
		this.#restoreColumns = true;
		this.#window = parts.runtime.story.view.window;
		this.#desk = parts.runtime.story.view.desk;
		const mounted = new Promise<void>((resolve) => {
			this.#mounted.set(id, resolve);
		});
		this.#emit();
		await mounted;
	}

	/** Plays step `index` for the visitor, until it ends or the page asks for another step. */
	async #playStep(episode: DemoEpisode, index: number): Promise<void> {
		const step = episode.runtime.story.steps[index];
		if (step === undefined) return;
		if (this.#restoreColumns) await this.#restore(episode);
		if (this.#episode !== episode || this.#goal !== index + 1 || this.#disposed) return;
		const { clock } = episode.runtime;
		const controller = new AbortController();
		this.#live = controller;
		this.#stopCodeEditorStart();
		this.#phase = 'playing';
		this.#stopFollowing();
		this.#emit();
		const arriving = this.#watchArrivals();
		if (!this.#frozen) clock.play();
		let finished = false;
		let failure: unknown = null;
		const ended = step
			.play(createLiveDemoCues(episode.runtime, this.#handOf(episode), controller.signal))
			.then(
				() => {
					finished = true;
				},
				(error: unknown) => {
					finished = true;
					failure = error;
				},
			);
		while (!finished) {
			const woken = new Promise<void>((resolve) => {
				this.#wake = resolve;
			});
			await Promise.race([ended, woken]);
			this.#wake = null;
			if (finished) break;
			if (this.#goal === index + 1 && !this.#disposed) continue;
			// Asked for another step: this one stops where it is, and a fresh Session takes over.
			controller.abort();
			await ended;
			this.#abandoned = true;
		}
		if (this.#live === controller) this.#live = null;
		arriving?.disconnect();
		// Time runs on while the visitor holds the terminal window, as it does for what they type.
		if (!this.#held) clock.pause();
		clock.rate = 1;
		this.#stopDrift();
		if (this.#abandoned || this.#disposed) return;
		if (failure !== null && !isAbort(failure)) this.#options.view.reportError(failure);
		this.#position = index + 1;
	}

	/** Stands still at the end of the step shown, as the story's view records it. */
	async #settle(episode: DemoEpisode): Promise<void> {
		const { clock, story } = episode.runtime;
		if (!this.#held) clock.pause();
		clock.rate = 1;
		this.#phase = 'settled';
		this.#fading = false;
		this.#window = story.view.window;
		this.#desk = story.view.desk;
		this.#emit();
		if (this.#restoreColumns) await this.#restore(episode);
		if (this.#episode !== episode || this.#goal !== this.#position || this.#disposed) return;
		this.#restCursor(episode);
		const { note } = story.view;
		const shown = this.#note?.content;
		if (note === null) this.#setNote(null);
		else if (
			shown?.kind !== 'note' ||
			shown.message !== note.message ||
			!sameTarget(shown.target, note.target)
		) {
			this.#setNote({ kind: 'note', ...note });
		}
		this.#emit();
		this.#scheduleHold();
		// The step to come opens a file, so the code editor starts while nothing moves.
		if (
			!this.#codeEditorStarted &&
			this.#codeEditorStart === null &&
			story.steps[this.#position]?.codeEditor === true
		) {
			const start = new AbortController();
			this.#codeEditorStart = start;
			void this.#options
				.prepareCodeEditor(start.signal)
				// A start that fails leaves the step to load the editor itself.
				.catch(() => false)
				.then((started) => {
					if (this.#codeEditorStart === start) this.#codeEditorStart = null;
					if (started) this.#codeEditorStarted = true;
				});
		}
	}

	/** The tour moves: a start of the code editor still waiting for it to stand still begins no part. */
	#stopCodeEditorStart(): void {
		this.#codeEditorStart?.abort();
		this.#codeEditorStart = null;
	}

	/**
	 * Shows a fresh Workbench's Sidebar and File Bar as the story's view records them, once it has
	 * laid out.
	 */
	async #restore(episode: DemoEpisode): Promise<void> {
		this.#restoreColumns = false;
		const { view } = this.#options;
		const stale = (): boolean => this.#episode !== episode || this.#disposed;
		for (let frame = 0; frame < 2; frame += 1) {
			await new Promise<void>((resolve) => {
				view.requestAnimationFrame(() => resolve());
			});
		}
		if (stale()) return;
		await restoreDemoColumns(this.#scope(episode), episode.runtime.story.view, view, {
			click: (element) => this.#click(element),
			stale,
		});
	}

	/** Lets the tour, playing by itself, move on after a while: to the next step, or over again. */
	#scheduleHold(): void {
		this.#clearHold();
		const episode = this.#episode;
		if (!this.#autoplay || this.#frozen || episode === null || this.#phase !== 'settled') return;
		const { view } = this.#options;
		const last = this.#position >= episode.runtime.story.steps.length;
		this.#hold = view.setTimeout(
			() => {
				this.#hold = null;
				if (!last) {
					this.#setGoal(this.#position + 1);
					return;
				}
				this.#fading = true;
				this.#emit();
				this.#hold = view.setTimeout(() => {
					this.#hold = null;
					this.#abandoned = true;
					this.#setGoal(1, true);
				}, FADE_MILLISECONDS);
			},
			last ? HOLD_LAST_MILLISECONDS : HOLD_MILLISECONDS,
		);
	}

	#clearHold(): void {
		if (this.#hold !== null) this.#options.view.clearTimeout(this.#hold);
		this.#hold = null;
	}

	/**
	 * A pointer down in the terminal window hands it to the visitor: the terminal interface stays
	 * where they take it, the Session's time runs for what they type, and the tour's cursor leaves
	 * the window to theirs.
	 */
	readonly #onInterfacePointer = (event: PointerEvent): void => {
		const episode = this.#episode;
		if (!event.isTrusted || this.#held || episode === null || this.#building !== null) return;
		this.#held = true;
		episode.runtime.session.holdInterface(true);
		episode.runtime.clock.play();
		if (this.#cursorOnTerminal()) {
			this.#stopFollowing();
			this.#hideCursor();
		}
		this.#emit();
	};

	/** The wheel over the terminal window scrolls the page, as over the rest of the stage. */
	readonly #onInterfaceWheel = (event: WheelEvent): void => {
		event.stopPropagation();
	};

	/** Resolves once the visitor leaves the terminal window to the tour: at once, unless they hold it. */
	#released(): Promise<void> {
		if (!this.#held) return Promise.resolve();
		return new Promise((resolve) => {
			this.#releases.push(resolve);
		});
	}

	#release(): void {
		for (const resolve of this.#releases.splice(0)) resolve();
	}

	#unfreeze(): void {
		this.#frozen = false;
		if (this.#phase === 'playing') this.#episode?.runtime.clock.play();
		else if (this.#phase === 'settled') this.#scheduleHold();
	}

	#handOf(episode: DemoEpisode): DemoTourHand {
		return {
			aim: (element) => this.#aim(element),
			clickElement: (element) => this.#click(element),
			cursor: () => this.#cursorAt,
			desk: () => this.#desk,
			fade: (fading) => this.#setFading(fading),
			hideNote: () => this.#setNote(null),
			moveCursor: (point, resting) => this.#moveCursor(point, resting),
			pressCursor: (element) => this.#pressCursor(element),
			pressKey: (presentationId, key) =>
				pressDemoTerminalKey(this.#windowElement, presentationId, key),
			releaseCursor: () => this.#pointer?.release(),
			released: () => this.#released(),
			reportMissing: (target) => this.#reportMissing(target),
			scope: () => this.#scope(episode),
			setDesk: (place) => this.#setDesk(place),
			setWindow: (mode) => this.#setWindow(mode),
			showNote: (content) => this.#setNote(content),
			stageRect: () => this.#stage?.getBoundingClientRect() ?? null,
			window: () => this.#window,
		};
	}

	/**
	 * Says through the page's own error reporting, once for each target, that the window did not show
	 * what a cue points at, so a change to the product's markup cannot leave the tour pointing at
	 * nothing unnoticed, in a production build too.
	 */
	#reportMissing(target: DemoTarget): void {
		// A narrow frame shows one window at a time, so the terminal window hides while the Desktop
		// window shows.
		const shown = this.#interfaceElement;
		const hidden =
			shown !== null && this.#options.view.getComputedStyle(shown).visibility === 'hidden';
		if (target.kind === 'interface' && hidden) return;
		const name = JSON.stringify(target);
		if (this.#missing.has(name)) return;
		this.#missing.add(name);
		this.#options.view.reportError(new Error(`The demo tour found no element for ${name}.`));
	}

	#scope(episode: DemoEpisode): DemoTargetScope {
		return {
			interface: this.#interfaceElement,
			page: this.#options.view.document,
			session: episode.runtime.session,
			window: this.#windowElement,
		};
	}

	readonly #onMessage = (event: MessageEvent): void => {
		if (event.source !== this.#options.view.parent) return;
		const parsed = ParentCommandSchema.safeParse(event.data);
		if (!parsed.success) return;
		const message = parsed.data;
		if (message.command === 'step') {
			this.#setGoal(message.step);
			return;
		}
		if (message.command === 'theme') {
			this.#options.setDark(message.theme === 'dark');
			return;
		}
		if (message.command === 'shown') {
			// A resting cursor keeps within the new width as it follows its target.
			this.#shownWidth = message.width;
			this.#shareShownWidth();
			return;
		}
		if (message.command === 'play') this.#unfreeze();
		else {
			this.#frozen = true;
			this.#episode?.runtime.clock.pause();
			this.#clearHold();
		}
		this.#emit();
	};

	#setWindow(mode: DemoWindowMode): void {
		if (this.#window === mode) return;
		this.#window = mode;
		if (mode !== 'desktop' && !this.#cursorOnTerminal()) this.#hideCursor();
		this.#emit();
	}

	/**
	 * Moves the Desktop window to another place beside the terminal window: in focus in two thirds
	 * of the stage, aside in one, across the whole stage while the terminal window steps away, or
	 * closed, which leaves the terminal window alone.
	 */
	#setDesk(place: DemoDeskPlace): void {
		if (this.#desk === place) return;
		this.#desk = place;
		if (place === 'closed') {
			if (!this.#cursorOnTerminal()) this.#hideCursor();
			this.#spot = null;
		}
		this.#emit();
	}

	/**
	 * While a step plays inside another page's frame, each Agent arriving in the Sidebar pops in, so
	 * the sub-Agents a lead starts cascade in as the Session starts them.
	 */
	#watchArrivals(): MutationObserver | null {
		const root = this.#windowElement;
		if (!this.#options.embedded || this.#options.reducedMotion || root === null) return null;
		const observer = new MutationObserver((records) => {
			for (const record of records) {
				for (const node of record.addedNodes) {
					if (!(node instanceof Element)) continue;
					for (const arrived of arrivals(node)) {
						const glyph = arrived.matches('button');
						arrived.animate(
							glyph
								? [
										{ opacity: 0, scale: '0.2' },
										{ opacity: 1, scale: '1' },
									]
								: [
										{ opacity: 0, translate: '-12px 0' },
										{ opacity: 1, translate: '0 0' },
									],
							{ duration: ARRIVAL_MILLISECONDS, easing: ARRIVAL_EASING },
						);
					}
				}
			}
		});
		observer.observe(root, { childList: true, subtree: true });
		return observer;
	}

	#setFading(fading: boolean): void {
		if (this.#fading === fading) return;
		this.#fading = fading;
		this.#emit();
	}

	#setNote(content: DemoNoteContent | null): void {
		// Inside another page's frame, that page words each step, so the tour shows no note: what it
		// points at stays bright instead, until the next note points elsewhere.
		if (this.#options.embedded && content !== null) {
			this.#spots += 1;
			this.#spot = { id: this.#spots, target: content.target };
			for (const listener of new Set(this.#listeners)) listener();
		}
		const shown = this.#options.embedded ? null : content;
		if (shown === null && this.#note === null) return;
		this.#noteIds += 1;
		this.#note = shown === null ? null : { content: shown, id: this.#noteIds };
		for (const listener of new Set(this.#listeners)) listener();
	}

	#cursorPart(name: 'body' | 'drift' | 'ripple'): HTMLElement | null {
		const part = this.#cursor?.querySelector(`[data-demo-cursor-${name}]`);
		return part instanceof HTMLElement ? part : null;
	}

	/**
	 * How far the cursor's drawing reaches from its point, which its body marks without a size of its
	 * own; measured once it lays out, and until then a small edge each way.
	 */
	#measureCursor(): DemoCursorReach {
		if (this.#cursorReach !== null) return this.#cursorReach;
		const body = this.#cursorPart('body');
		const point = body?.getBoundingClientRect();
		const drawing = body?.firstElementChild?.getBoundingClientRect();
		if (point === undefined || drawing === undefined || drawing.width === 0) {
			return { bottom: CURSOR_EDGE, left: CURSOR_EDGE, right: CURSOR_EDGE, top: CURSOR_EDGE };
		}
		this.#cursorReach = {
			bottom: drawing.bottom - point.top,
			left: point.left - drawing.left,
			right: drawing.right - point.left,
			top: point.top - drawing.top,
		};
		return this.#cursorReach;
	}

	/**
	 * Where the cursor aims at `element`, from the stage's corner: the middle of what shows of it, or
	 * for a terminal window as a whole a place clear of its text, kept within the panel that shows
	 * its window, since a window runs on unseen past that panel's right and bottom edges.
	 */
	#aim(element: Element): DemoPoint | null {
		const stage = this.#stage?.getBoundingClientRect();
		if (stage === undefined) return null;
		const rect = element.getBoundingClientRect();
		const shown = this.#shownPart(element);
		const left = Math.max(rect.left, shown?.left ?? rect.left);
		const right = Math.min(rect.right, shown?.right ?? rect.right);
		const top = Math.max(rect.top, shown?.top ?? rect.top);
		const bottom = Math.min(rect.bottom, shown?.bottom ?? rect.bottom);
		const terminal = element === this.#interfaceElement || element === this.#windowElement;
		const rest = this.#window === 'cli' ? REST_SHELL : REST_INTERFACE;
		const point = terminal
			? {
					x: left < right ? left + (right - left) * rest.x : rect.left + rect.width * rest.x,
					y: top < bottom ? top + (bottom - top) * rest.y : rect.top + rect.height * rest.y,
				}
			: {
					x: left < right ? (left + right) / 2 : rect.left + rect.width / 2,
					y: top < bottom ? (top + bottom) / 2 : rect.top + rect.height / 2,
				};
		if (shown !== null) {
			point.x = Math.min(Math.max(point.x, shown.left), shown.right);
			point.y = Math.min(Math.max(point.y, shown.top), shown.bottom);
		}
		return { x: point.x - stage.left, y: point.y - stage.top };
	}

	/** The panel that shows the window holding `element`, whose edges cut off the rest. */
	#shownPart(element: Element): DOMRect | null {
		return element.closest('[data-demo-shown]')?.getBoundingClientRect() ?? null;
	}

	/** The windows share out only the width of the stage that the framing page shows. */
	#shareShownWidth(): void {
		const width = this.#shownWidth;
		if (width === null) return;
		this.#stage?.style.setProperty('--ob-comp-demo-pair-shown-inline-size', `${width}px`);
	}

	/**
	 * Puts the cursor's point at `point`, keeping the whole cursor within what the stage shows, which
	 * a framing page may crop; resting, it drifts gently there. The pointer goes to `point` itself,
	 * within the stage: what the cursor points at near the stage's edge stays under the pointer
	 * while the drawing keeps clear of the edge.
	 */
	#moveCursor(point: DemoPoint, resting: boolean): void {
		const cursor = this.#cursor?.querySelector('[data-demo-cursor]');
		const stage = this.#stage?.getBoundingClientRect();
		if (!(cursor instanceof HTMLElement) || stage === undefined) return;
		const reach = this.#measureCursor();
		const width = Math.min(stage.width, this.#shownWidth ?? stage.width);
		const at = {
			x: Math.min(Math.max(point.x, reach.left), width - reach.right),
			y: Math.min(Math.max(point.y, reach.top), stage.height - reach.bottom),
		};
		this.#cursorAt = at;
		const pointerAt = {
			x: stage.left + Math.min(Math.max(point.x, 0), width - 1),
			y: stage.top + Math.min(Math.max(point.y, 0), stage.height - 1),
		};
		this.#pointerAt = pointerAt;
		this.#pointer?.moveTo(pointerAt.x, pointerAt.y);
		cursor.style.setProperty('--ob-comp-demo-cursor-inline-start', `${at.x.toFixed(1)}px`);
		cursor.style.setProperty('--ob-comp-demo-cursor-block-start', `${at.y.toFixed(1)}px`);
		cursor.toggleAttribute('data-shown', true);
		if (resting) this.#startDrift();
		else this.#stopDrift();
	}

	#hideCursor(): void {
		this.#stopDrift();
		this.#cursorAt = null;
		this.#pointerAt = null;
		this.#pointer?.leave();
		this.#cursor?.querySelector('[data-demo-cursor]')?.toggleAttribute('data-shown', false);
	}

	/**
	 * Presses the cursor where it stands, its drawing down and up at once, and sends a ripple out from
	 * there; the pointer's button goes down on `element`, and stays down until the hand lets it go.
	 */
	#pressCursor(element: Element | null): void {
		this.#pointer?.press(element);
		const at = this.#cursorAt;
		if (at === null || this.#options.reducedMotion) return;
		this.#cursorPart('body')?.animate(
			[{ scale: '1' }, { offset: 0.4, scale: '0.84' }, { scale: '1' }],
			{ duration: PRESS_MILLISECONDS, easing: 'ease-out' },
		);
		const ripple = this.#cursorPart('ripple');
		if (ripple === null) return;
		ripple.style.setProperty('--ob-comp-demo-cursor-ripple-inline-start', `${at.x.toFixed(1)}px`);
		ripple.style.setProperty('--ob-comp-demo-cursor-ripple-block-start', `${at.y.toFixed(1)}px`);
		ripple.animate(
			[
				{ opacity: 0.45, scale: '0.3' },
				{ opacity: 0, scale: '1.4' },
			],
			{ duration: RIPPLE_MILLISECONDS, easing: 'ease-out' },
		);
	}

	/** Clicks `element` in the Desktop window where the cursor did not go. */
	#click(element: HTMLElement): void {
		if (this.#pointer === null) element.click();
		else this.#pointer.clickOn(element);
	}

	/**
	 * Lets the resting cursor drift gently, its pointer going along where the drawing points, as a
	 * resting hand's mouse goes; the pointer also finds what the window lays out under it meanwhile.
	 */
	#startDrift(): void {
		const { view } = this.#options;
		this.#pointerRest ??= view.setInterval(() => this.#restPointer(), POINTER_REST_MILLISECONDS);
		if (this.#drift !== null || this.#options.reducedMotion) return;
		this.#drift =
			this.#cursorPart('drift')?.animate(
				[
					{ translate: '0 0' },
					{ translate: '2px -3px' },
					{ translate: '-1.5px -1px' },
					{ translate: '1px 2px' },
					{ translate: '0 0' },
				],
				{ duration: DRIFT_MILLISECONDS, easing: 'ease-in-out', iterations: Infinity },
			) ?? null;
	}

	#stopDrift(): void {
		if (this.#pointerRest !== null) this.#options.view.clearInterval(this.#pointerRest);
		this.#pointerRest = null;
		this.#drift?.cancel();
		this.#drift = null;
	}

	/** Puts the resting cursor's pointer where its drawing points now. */
	#restPointer(): void {
		const at = this.#pointerAt;
		if (at === null) return;
		const drift = this.#cursorPart('drift');
		const translate =
			drift === null ? 'none' : this.#options.view.getComputedStyle(drift).translate;
		const [x = 0, y = 0] = translate === 'none' ? [] : translate.split(' ').map(Number.parseFloat);
		this.#pointer?.moveTo(at.x + x, at.y + y);
	}

	/**
	 * Whether the cursor last went to a terminal window as a whole, which stays shown as the story
	 * turns to the terminal or closes the Desktop window, so the cursor stays with it.
	 */
	#cursorOnTerminal(): boolean {
		return isTerminalWindow(this.#episode?.runtime.story.view.cursor ?? null);
	}

	/**
	 * Rests the cursor, still, on what it last went to, following it as the window lays out: on a
	 * terminal window as a whole, or on the Desktop window's part while that window shows.
	 */
	#restCursor(episode: DemoEpisode): void {
		this.#stopFollowing();
		this.#stopDrift();
		const target = episode.runtime.story.view.cursor;
		const desktopShown = this.#window === 'desktop' && this.#desk !== 'closed';
		const terminal = isTerminalWindow(target);
		// The terminal window the visitor holds shows their own cursor alone.
		if (target === null || (terminal ? this.#held : !desktopShown)) {
			this.#hideCursor();
			return;
		}
		const rest = (): void => {
			const element = demoTargetElement(this.#scope(episode), target);
			const point = element === null ? null : this.#aim(element);
			if (point !== null) this.#moveCursor(point, false);
		};
		rest();
		this.#cursorTimer = this.#options.view.setInterval(rest, CURSOR_FOLLOW_MILLISECONDS);
	}

	#stopFollowing(): void {
		if (this.#cursorTimer !== null) this.#options.view.clearInterval(this.#cursorTimer);
		this.#cursorTimer = null;
	}

	#dark(): boolean {
		return this.#options.view.document.documentElement.dataset['theme'] === 'dark';
	}

	#syncTitle(): void {
		const session = this.#episode?.runtime.session;
		const product = session?.waitingProduct() ?? null;
		const title =
			session === undefined || product === null
				? PRODUCT_TITLE
				: session.context().intl.formatMessage(websiteDemoMessages.titleWaiting, { product });
		if (title === this.#title) return;
		this.#title = title;
		this.#options.view.document.title = title;
		this.#post();
	}

	/** The chapter of the step playing, or of the step whose end the window shows. */
	#chapter(): number {
		const steps = this.#episode?.runtime.story.steps ?? [];
		const step = this.#phase === 'playing' ? steps[this.#position] : steps[this.#position - 1];
		return step?.chapter ?? 0;
	}

	#nextStage(current: DemoStageState | null): DemoStageState {
		const root = this.#options.view.document.documentElement;
		const next: DemoStageState = {
			colorTheme: root.getAttribute('data-color-theme'),
			desk: this.#desk,
			episode: this.#episode,
			fading: this.#fading,
			held: this.#held,
			still: !this.#held && (this.#phase !== 'playing' || this.#frozen),
			theme: root.getAttribute('data-theme'),
			window: this.#window,
		};
		return current !== null &&
			current.colorTheme === next.colorTheme &&
			current.desk === next.desk &&
			current.episode === next.episode &&
			current.fading === next.fading &&
			current.held === next.held &&
			current.still === next.still &&
			current.theme === next.theme &&
			current.window === next.window
			? current
			: next;
	}

	#nextRail(current: DemoRailState | null): DemoRailState {
		const next: DemoRailState = {
			chapter: this.#chapter(),
			chapters: this.#episode?.runtime.story.chapters ?? [],
			dark: this.#dark(),
			playing: this.#autoplay && !this.#frozen,
		};
		return current !== null &&
			current.chapter === next.chapter &&
			current.chapters === next.chapters &&
			current.dark === next.dark &&
			current.playing === next.playing
			? current
			: next;
	}

	#emit(): void {
		if (this.#disposed) return;
		this.#stageState = this.#nextStage(this.#stageState);
		this.#railState = this.#nextRail(this.#railState);
		this.#post();
		for (const listener of new Set(this.#listeners)) listener();
	}

	/** Tells a framing page how the tour stands: the step it shows or plays, of how many. */
	#post(): void {
		const { embedded, view } = this.#options;
		if (!embedded) return;
		let step = this.#position;
		if (this.#phase === 'loading') step = this.#goal;
		else if (this.#phase === 'playing') step = this.#position + 1;
		const message = {
			chapter: this.#chapter() + 1,
			state: this.#frozen ? 'paused' : this.#phase,
			step,
			steps: this.#episode?.runtime.story.steps.length ?? null,
			title: this.#title,
			type: MESSAGE_TYPE,
		};
		const posted = JSON.stringify(message);
		if (posted === this.#posted) return;
		this.#posted = posted;
		view.parent.postMessage(message, '*');
	}
}
