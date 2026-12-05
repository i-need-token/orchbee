/** Something the clock flushes once per display frame after it asked. */
export interface DemoFrameClockTarget {
	flush(): void;
}

type FrameView = Pick<Window, 'cancelAnimationFrame' | 'requestAnimationFrame'>;

/**
 * Gathers every change of a display frame into one pass, as a Host coalesces its terminals' output
 * into frames: a terminal that changed many times since the last frame is drawn once.
 */
export class DemoFrameClock {
	readonly #pending = new Set<DemoFrameClockTarget>();
	readonly #view: FrameView | null;
	#handle:
		| { readonly kind: 'frame'; readonly value: number }
		| { readonly kind: 'timeout'; readonly value: ReturnType<typeof globalThis.setTimeout> }
		| null = null;
	#disposed = false;

	public constructor(view: FrameView | null) {
		this.#view = view;
	}

	public dispose(): void {
		this.#disposed = true;
		this.#pending.clear();
		this.#cancel();
	}

	public request(target: DemoFrameClockTarget): void {
		if (this.#disposed) return;
		this.#pending.add(target);
		if (this.#handle !== null) return;
		const run = (): void => this.#run();
		this.#handle =
			this.#view === null
				? { kind: 'timeout', value: globalThis.setTimeout(run, 16) }
				: { kind: 'frame', value: this.#view.requestAnimationFrame(run) };
	}

	#cancel(): void {
		const handle = this.#handle;
		this.#handle = null;
		if (handle === null) return;
		if (handle.kind === 'frame') this.#view?.cancelAnimationFrame(handle.value);
		else globalThis.clearTimeout(handle.value);
	}

	#run(): void {
		this.#handle = null;
		const targets = [...this.#pending];
		this.#pending.clear();
		for (const target of targets) target.flush();
	}
}
