// The demo's story as time. A beat is a moment at which its picture changes; the drawn parts name the
// beats they show from and until, and the script moves through them.

/** A scene of the demo: its first beat, when its beats come and how long it lasts, both in
 * milliseconds from its start, and the beat that tells it best without motion. */
interface DemoScene {
	readonly first: number;
	readonly beats: readonly number[];
	readonly length: number;
	readonly still: number;
}

/** Claude Code starts Codex and OpenCode; Codex asks the person, who goes there and answers; the
 * window closes, all of them finish, and it opens again. */
export const DEMO_SCENES: readonly DemoScene[] = [
	{ first: 0, beats: [0, 500, 1200, 2000, 2800], length: 4400, still: 4 },
	{ first: 5, beats: [0, 1400, 2700], length: 4200, still: 6 },
	{ first: 8, beats: [0, 1000, 1500, 2000, 3000], length: 6200, still: 8 },
];

/** The beat of the picture the page holds before its script runs, and without it. */
export const DEMO_PICTURE = 4;

/** What `track` sets at `beat`: the last of its `beat:value` entries, parted by spaces, that has
 * come. */
export function demoValueAt(track: string, beat: number): string | undefined {
	let current: string | undefined;
	for (const entry of track.split(' ')) {
		const [at, value] = entry.split(':');
		if (Number(at) <= beat) current = value;
	}
	return current;
}
