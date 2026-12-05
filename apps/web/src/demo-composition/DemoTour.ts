import { websiteDemoMessages, type MessageDescriptor } from '@orchbee/i18n';
import { z } from 'zod';

import type { WebApplicationRouting } from '../application-routing';
import type { DemoTarget, DemoWindowMode, DemoWorkbenchRuntime } from '../workbench-client';
import {
	createLiveDemoCues,
	type DemoNoteContent,
	type DemoPoint,
	type DemoTourHand,
} from './createLiveDemoCues';
import { demoTargetRect, type DemoTargetScope } from './demo-targets';
import { placeDemoNote } from './placeDemoNote';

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
	readonly episode: DemoEpisode | null;
	/** Between the last chapter and the first, the window fades out and back. */
	readonly fading: boolean;
	readonly theme: string | null;
	readonly window: DemoWindowMode;
}

export interface DemoRailState {
	readonly chapter: number;
	readonly chapters: readonly MessageDescriptor[];
	readonly dark: boolean;
	readonly playing: boolean;
	/** The person took over: the tour waits for Resume, or for a while of quiet. */
	readonly takenOver: boolean;
	readonly window: DemoWindowMode;
}

export interface DemoNoteState {
	readonly content: DemoNoteContent;
	readonly id: number;
}

export interface DemoTourOptions {
	/** The chapter the tour opens at, from 0. */
	readonly chapter: number;
	/** Inside another page's frame, the tour plays only when that page says so. */
	readonly embedded: boolean;
	readonly openEpisode: (chapter: number, settled: boolean) => Promise<DemoEpisodeParts>;
	/** `?paused`: the tour opens without playing. */
	readonly paused: boolean;
	/** The tour plays nothing by itself; a chapter shows as it ends, standing still. */
	readonly reducedMotion: boolean;
	readonly setDark: (dark: boolean) => void;
	readonly view: Window;
}

/** How long a person who took over stays undisturbed before the tour takes up its chapter again. */
const QUIET_MILLISECONDS = 30_000;
/** The window's fade between the last chapter and the first. */
const FADE_MILLISECONDS = 450;
/** How often the page's title looks for an Agent that waits for the person. */
const TITLE_POLL_MILLISECONDS = 400;
const PRODUCT_TITLE = 'Orchbee';
/** The messages a framing page and the demo exchange. */
const MESSAGE_TYPE = 'orchbee-demo';
const ParentCommandSchema = z.object({
	command: z.enum(['pause', 'play']),
	type: z.literal(MESSAGE_TYPE),
});

function isAbort(error: unknown): boolean {
	return error instanceof DOMException && error.name === 'AbortError';
}

function disposeEpisode(episode: DemoEpisodeParts): void {
	episode.routing.dispose();
	episode.runtime.dispose();
}

/**
 * The website demo's tour over the real Workbench. Each run of the story is an episode: a fresh
 * Session that plays the chapters before the one asked for ahead with no time to see them, then
 * plays on with the tour's pointer and notes. The first real click or key in the window hands the
 * window to the person; Resume, or a while of quiet, takes the chapter up again from its start.
 * After the last chapter the story starts over.
 */
export class DemoTour {
	readonly #listeners = new Set<() => void>();
	/** The targets already reported missing, each once for the page. */
	readonly #missing = new Set<string>();
	readonly #mounted = new Map<number, () => void>();
	readonly #options: DemoTourOptions;
	readonly #retired: DemoEpisode[] = [];
	#abort: AbortController | null = null;
	#chapter: number;
	#disposed = false;
	#episode: DemoEpisode | null = null;
	#fading = false;
	#lastActivity = 0;
	#mode: 'live' | 'settled' = 'live';
	#note: DemoNoteState | null = null;
	#noteIds = 0;
	#observer: MutationObserver | null = null;
	#openings = 0;
	#pointer: HTMLElement | null = null;
	#pointerAt: DemoPoint | null = null;
	#posted = '';
	#railState: DemoRailState;
	#stage: HTMLElement | null = null;
	#stageState: DemoStageState;
	#takenOver = false;
	#title = PRODUCT_TITLE;
	#titleTimer: number | null = null;
	/** Whether the tour should be playing, as the person or the framing page last asked. */
	#wanted: boolean;
	#window: DemoWindowMode = 'desktop';
	#windowElement: HTMLElement | null = null;

	public constructor(options: DemoTourOptions) {
		this.#options = options;
		this.#chapter = options.chapter;
		this.#wanted = !options.embedded && !options.paused && !options.reducedMotion;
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

	public start(): void {
		const { embedded, reducedMotion, view } = this.#options;
		this.#observer = new MutationObserver(() => this.#emit());
		this.#observer.observe(view.document.documentElement, {
			attributeFilter: ['data-color-theme', 'data-theme'],
			attributes: true,
		});
		this.#titleTimer = view.setInterval(() => this.#syncTitle(), TITLE_POLL_MILLISECONDS);
		view.addEventListener('keydown', this.#onKey, { capture: true });
		if (embedded) view.addEventListener('message', this.#onMessage);
		void this.#open(this.#chapter, reducedMotion ? 'settled' : 'live');
	}

	public dispose(): void {
		const { view } = this.#options;
		this.#disposed = true;
		this.#openings += 1;
		this.#abort?.abort();
		this.#observer?.disconnect();
		if (this.#titleTimer !== null) view.clearInterval(this.#titleTimer);
		view.removeEventListener('keydown', this.#onKey, { capture: true });
		view.removeEventListener('message', this.#onMessage);
		this.attachStage(null);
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
		this.#stage?.removeEventListener('pointerdown', this.#onPointer, { capture: true });
		this.#stage?.removeEventListener('pointermove', this.#onMove);
		this.#stage?.removeEventListener('wheel', this.#onMove);
		this.#stage = element;
		element?.addEventListener('pointerdown', this.#onPointer, { capture: true });
		element?.addEventListener('pointermove', this.#onMove, { passive: true });
		element?.addEventListener('wheel', this.#onMove, { passive: true });
	};

	public readonly attachWindow = (element: HTMLElement | null): void => {
		this.#windowElement = element;
	};

	public readonly attachPointer = (element: HTMLElement | null): void => {
		this.#pointer = element;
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
		if (this.#takenOver) {
			this.resume();
			return;
		}
		const episode = this.#episode;
		if (episode === null) return;
		if (this.#mode === 'settled') {
			this.#wanted = true;
			void this.#open(this.#chapter, 'live');
			return;
		}
		const { clock } = episode.runtime;
		this.#wanted = !clock.playing;
		if (this.#wanted) clock.play();
		else clock.pause();
		this.#emit();
	};

	public readonly resume = (): void => {
		this.#wanted = !this.#options.reducedMotion;
		this.#reopen();
	};

	public readonly chooseChapter = (chapter: number): void => {
		this.#wanted = !this.#options.reducedMotion;
		void this.#open(chapter, this.#options.reducedMotion ? 'settled' : 'live');
	};

	/** Shows the Desktop Workbench, the terminal interface or a shell; a person's choice takes over. */
	public readonly chooseWindow = (mode: DemoWindowMode, byPerson: boolean): void => {
		if (byPerson) this.#activity();
		this.#setWindow(mode);
	};

	public readonly toggleDark = (): void => {
		this.#options.setDark(!this.#dark());
	};

	async #open(chapter: number, mode: 'live' | 'settled'): Promise<void> {
		this.#openings += 1;
		const id = this.#openings;
		this.#stopTour();
		this.#takenOver = false;
		let parts: DemoEpisodeParts;
		try {
			parts = await this.#options.openEpisode(chapter, mode === 'settled');
		} catch (error) {
			this.#options.view.reportError(error);
			return;
		}
		if (id !== this.#openings || this.#disposed) {
			disposeEpisode(parts);
			return;
		}
		const previous = this.#episode;
		if (previous !== null) this.#retired.push(previous);
		const episode: DemoEpisode = { ...parts, id };
		this.#episode = episode;
		this.#chapter = chapter;
		this.#mode = mode;
		this.#fading = false;
		this.#window = parts.runtime.story.view.window;
		const mounted = new Promise<void>((resolve) => {
			this.#mounted.set(id, resolve);
		});
		this.#emit();
		await mounted;
		if (id !== this.#openings || this.#disposed) return;
		if (mode === 'settled') {
			const { note } = parts.runtime.story.view;
			if (note !== null) this.#setNote({ kind: 'note', ...note });
		} else {
			const abort = new AbortController();
			this.#abort = abort;
			this.#play(episode, chapter, abort.signal).catch((error: unknown) => {
				if (!isAbort(error)) this.#options.view.reportError(error);
			});
			if (this.#wanted) parts.runtime.clock.play();
		}
		this.#emit();
	}

	#reopen(): void {
		void this.#open(this.#chapter, this.#options.reducedMotion ? 'settled' : 'live');
	}

	async #play(episode: DemoEpisode, from: number, signal: AbortSignal): Promise<void> {
		const { chapters } = episode.runtime.story;
		const cues = createLiveDemoCues(episode.runtime, this.#handOf(episode), signal);
		for (let index = from; index < chapters.length; index += 1) {
			const chapter = chapters[index];
			if (chapter === undefined) break;
			this.#chapter = index;
			this.#emit();
			await chapter.play(cues);
			this.#setNote(null);
			this.#hidePointer();
		}
		if (signal.aborted) return;
		this.#fading = true;
		this.#emit();
		await new Promise<void>((resolve) => {
			this.#options.view.setTimeout(resolve, FADE_MILLISECONDS);
		});
		if (signal.aborted) return;
		await this.#open(0, 'live');
	}

	#handOf(episode: DemoEpisode): DemoTourHand {
		return {
			hideNote: () => this.#setNote(null),
			movePointer: (point) => this.#movePointer(point),
			pointer: () => this.#pointerAt,
			pressPointer: () => this.#pressPointer(),
			reportMissing: (target) => this.#reportMissing(target),
			scope: () => this.#scope(episode),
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
		const name = JSON.stringify(target);
		if (this.#missing.has(name)) return;
		this.#missing.add(name);
		this.#options.view.reportError(new Error(`The demo tour found no element for ${name}.`));
	}

	#scope(episode: DemoEpisode): DemoTargetScope {
		return {
			page: this.#options.view.document,
			session: episode.runtime.session,
			window: this.#windowElement,
		};
	}

	#stopTour(): void {
		this.#abort?.abort();
		this.#abort = null;
		this.#setNote(null);
		this.#hidePointer();
	}

	/** A person's click or key in the window: the first one takes the window over. */
	#activity(): void {
		const episode = this.#episode;
		if (episode === null) return;
		const { clock, session } = episode.runtime;
		this.#lastActivity = clock.now();
		if (this.#takenOver) return;
		this.#takenOver = true;
		this.#stopTour();
		clock.play();
		const check = (): void => {
			if (!this.#takenOver || this.#episode !== episode) return;
			const remaining = QUIET_MILLISECONDS - (clock.now() - this.#lastActivity);
			if (remaining <= 0) this.#reopen();
			// At least a millisecond on: a remainder too small for the clock to tell apart from now
			// would run this check again at the same moment, without end.
			else session.timeline.after(Math.max(1, remaining), check);
		};
		session.timeline.after(QUIET_MILLISECONDS, check);
		this.#emit();
	}

	readonly #onPointer = (event: PointerEvent): void => {
		if (event.isTrusted) this.#activity();
	};

	readonly #onMove = (event: Event): void => {
		if (!event.isTrusted || !this.#takenOver) return;
		this.#lastActivity = this.#episode?.runtime.clock.now() ?? this.#lastActivity;
	};

	readonly #onKey = (event: KeyboardEvent): void => {
		if (!event.isTrusted) return;
		// The rail's own controls answer keys without taking the window over.
		if (event.target instanceof Element && event.target.closest('[data-demo-rail]') !== null)
			return;
		this.#activity();
	};

	readonly #onMessage = (event: MessageEvent): void => {
		const { reducedMotion, view } = this.#options;
		if (event.source !== view.parent) return;
		const parsed = ParentCommandSchema.safeParse(event.data);
		if (!parsed.success) return;
		const clock = this.#episode?.runtime.clock;
		if (parsed.data.command === 'play') {
			if (reducedMotion) return;
			this.#wanted = true;
			if (!this.#takenOver && this.#mode === 'live') clock?.play();
		} else {
			this.#wanted = false;
			if (!this.#takenOver) clock?.pause();
		}
		this.#emit();
	};

	#setWindow(mode: DemoWindowMode): void {
		if (this.#window === mode) return;
		this.#window = mode;
		this.#emit();
	}

	#setNote(content: DemoNoteContent | null): void {
		if (content === null && this.#note === null) return;
		this.#noteIds += 1;
		this.#note = content === null ? null : { content, id: this.#noteIds };
		for (const listener of new Set(this.#listeners)) listener();
	}

	#movePointer(point: DemoPoint): void {
		this.#pointerAt = point;
		const pointer = this.#pointer;
		if (pointer === null) return;
		pointer.style.setProperty('--ob-comp-demo-pointer-inline-start', `${Math.round(point.x)}px`);
		pointer.style.setProperty('--ob-comp-demo-pointer-block-start', `${Math.round(point.y)}px`);
		pointer.toggleAttribute('data-shown', true);
	}

	#hidePointer(): void {
		this.#pointerAt = null;
		this.#pointer?.toggleAttribute('data-shown', false);
	}

	#pressPointer(): void {
		const ring = this.#pointer?.querySelector('[data-demo-pointer-ring]');
		ring?.animate(
			[
				{ opacity: 0.9, scale: '0.3' },
				{ opacity: 0, scale: '1.5' },
			],
			{ duration: 550, easing: 'ease-out' },
		);
	}

	#dark(): boolean {
		return this.#options.view.document.documentElement.dataset['theme'] === 'dark';
	}

	#playing(): boolean {
		return (
			!this.#takenOver && this.#mode === 'live' && this.#episode?.runtime.clock.playing === true
		);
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

	#nextStage(current: DemoStageState | null): DemoStageState {
		const root = this.#options.view.document.documentElement;
		const next: DemoStageState = {
			colorTheme: root.getAttribute('data-color-theme'),
			episode: this.#episode,
			fading: this.#fading,
			theme: root.getAttribute('data-theme'),
			window: this.#window,
		};
		return current !== null &&
			current.colorTheme === next.colorTheme &&
			current.episode === next.episode &&
			current.fading === next.fading &&
			current.theme === next.theme &&
			current.window === next.window
			? current
			: next;
	}

	#nextRail(current: DemoRailState | null): DemoRailState {
		const chapters = this.#episode?.runtime.story.chapters.map((chapter) => chapter.name) ?? [];
		const next: DemoRailState = {
			chapter: this.#chapter,
			chapters,
			dark: this.#dark(),
			playing: this.#playing(),
			takenOver: this.#takenOver,
			window: this.#window,
		};
		return current !== null &&
			current.chapter === next.chapter &&
			current.chapters.length === next.chapters.length &&
			current.chapters.every((name, index) => name === next.chapters[index]) &&
			current.dark === next.dark &&
			current.playing === next.playing &&
			current.takenOver === next.takenOver &&
			current.window === next.window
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

	/** Tells a framing page how the tour stands. */
	#post(): void {
		const { embedded, view } = this.#options;
		if (!embedded) return;
		let state = 'paused';
		if (this.#takenOver) state = 'taken-over';
		else if (this.#playing()) state = 'playing';
		const message = {
			chapter: this.#chapter + 1,
			state,
			title: this.#title,
			type: MESSAGE_TYPE,
		};
		const posted = JSON.stringify(message);
		if (posted === this.#posted) return;
		this.#posted = posted;
		view.parent.postMessage(message, '*');
	}
}
