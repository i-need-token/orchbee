/**
 * When a part of a drawn figure shows while a script plays the figure: from beat `from` on, up to
 * but not including beat `until`. `shown` says whether the picture the page opens with holds it. A
 * component writes a cue as `data-from`, `data-until` and `hidden`.
 */
export interface Cue {
	readonly from: number;
	readonly until?: number;
	readonly shown: boolean;
}
