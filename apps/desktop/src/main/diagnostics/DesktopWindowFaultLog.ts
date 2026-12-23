import type {
	DesktopWindowFaultErrorClass,
	DesktopWindowFaultSite,
	DesktopWindowResizeLoop,
} from '@orchbee/desktop-client-protocol';

import type { DesktopDiagnosticRecorder } from './DesktopDiagnosticLog';

/**
 * A window records at most this many of each in any one period; the rest are counted. Resize loops
 * have places of their own, so a page that loops still records its errors.
 */
const RECORDS_PER_PERIOD = { fault: 20, resizeLoop: 5 };
const PERIOD_MILLISECONDS = 60_000;

interface DesktopWindowFaultLogClock {
	clearTimeout(timer: ReturnType<typeof setTimeout>): void;
	now(): number;
	setTimeout(callback: () => void, milliseconds: number): ReturnType<typeof setTimeout>;
}

const systemClock: DesktopWindowFaultLogClock = {
	clearTimeout: (timer) => clearTimeout(timer),
	now: () => Date.now(),
	setTimeout: (callback, milliseconds) => setTimeout(callback, milliseconds),
};

/**
 * Writes one window's faults, which its page reports by site, and the runs of its resize loops to the
 * daily diagnostic log. A page that keeps failing cannot fill the log: past the bound in a period
 * what it reports is dropped, and once the period ends one record says how many.
 */
export class DesktopWindowFaultLog {
	readonly #clock: DesktopWindowFaultLogClock;
	#dropped = 0;
	#flushTimer: ReturnType<typeof setTimeout> | undefined;
	#periodStart = Number.NEGATIVE_INFINITY;
	#recorded = { fault: 0, resizeLoop: 0 };
	readonly #recordEvent: DesktopDiagnosticRecorder;

	constructor(
		recordEvent: DesktopDiagnosticRecorder,
		clock: DesktopWindowFaultLogClock = systemClock,
	) {
		this.#recordEvent = recordEvent;
		this.#clock = clock;
	}

	record(site: DesktopWindowFaultSite, errorClass?: DesktopWindowFaultErrorClass): void {
		if (!this.#takePlace('fault')) return;
		if (errorClass === undefined) this.#recordEvent('warning', 'window-fault', { site });
		else this.#recordEvent('warning', 'window-fault', { errorClass, site });
	}

	recordResizeLoop({ frames, milliseconds, part }: DesktopWindowResizeLoop): void {
		if (!this.#takePlace('resizeLoop')) return;
		this.#recordEvent('warning', 'window-resize-loop', { frames, milliseconds, part });
	}

	/** Writes what was dropped so far; the window this log belongs to is gone. */
	dispose(): void {
		this.#flush();
	}

	/** Whether the period still has a place for one more of this kind; what finds none is counted. */
	#takePlace(kind: keyof typeof RECORDS_PER_PERIOD): boolean {
		const now = this.#clock.now();
		if (now - this.#periodStart >= PERIOD_MILLISECONDS) {
			this.#flush();
			this.#periodStart = now;
			this.#recorded = { fault: 0, resizeLoop: 0 };
		}
		if (this.#recorded[kind] < RECORDS_PER_PERIOD[kind]) {
			this.#recorded[kind] += 1;
			return true;
		}
		this.#dropped += 1;
		this.#flushTimer ??= this.#clock.setTimeout(
			() => this.#flush(),
			this.#periodStart + PERIOD_MILLISECONDS - now,
		);
		return false;
	}

	#flush(): void {
		if (this.#flushTimer !== undefined) this.#clock.clearTimeout(this.#flushTimer);
		this.#flushTimer = undefined;
		if (this.#dropped === 0) return;
		this.#recordEvent('warning', 'window-faults-dropped', { count: this.#dropped });
		this.#dropped = 0;
	}
}
