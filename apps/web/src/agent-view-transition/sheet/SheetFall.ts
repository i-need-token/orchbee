/** About how many points a sheet has, whatever its size: enough for folds, few enough to move at once. */
const POINTS = 700;
/** How many steps a second is moved in, and how many of them pass from one kept moment to the next. */
const STEPS = 300;
const STEPS_KEPT = 5;
/** How long the edge takes to come loose from one end to the other, and the longest a fall is followed. */
const LOOSENING_S = 0.5;
const LONGEST_S = 1.6;
/** What moves the sheet, in its own heights per second and second, so that all sizes fall alike. */
const GRAVITY = 9.8;
const SIDEWAYS = 0.8;
/** The air behind it: a push that lifts it off, and the waves that run through it. */
const PUSH = 2.8;
const GUST = 20;
/** The waves' lengths, in turns over one height of the sheet. */
const WAVE = 9.6;
/** How long the air takes to come up. */
const SWELL_S = 0.16;
/** How much the air holds back what meets it broadside, and all that moves, per second. */
const DRAG = 1.2;
const DAMPING = 0.8;
/** How far a thread gives: one that runs aslant, and one that only keeps the sheet from creasing. */
const SLANT_GIVE = 4e-8;
const CREASE_GIVE = 6e-6;
/** How far below its place the edge has to be for all of the sheet to be out of sight, in heights. */
const OUT_OF_SIGHT = 1.06;

/** The number at `place`, which every caller keeps inside of `numbers`. */
function at(numbers: Float64Array, place: number): number {
	return numbers[place] ?? 0;
}

/** The threads that keep the sheet's points as far apart as the sheet has them. */
interface SheetThreads {
	/** How much of a pull reaches its ends, while both of them move and while one does. */
	readonly both: Float64Array;
	readonly one: Float64Array;
	/** The numbers of the two points each thread joins, one after the other. */
	readonly ends: Float64Array;
	/** Their lengths, squared. */
	readonly squares: Float64Array;
}

/**
 * How a sheet of cloth falls that hangs by its upper edge, once that comes loose, first at one place
 * and from there on to its ends. The fall is worked out as far as it is asked for and kept, so that
 * it can be played back, too, as a sheet that is hung.
 *
 * Its points are numbered from the upper left on, row by row. What is held of them has three numbers
 * a point: across, down, and toward the viewer.
 */
export class SheetFall {
	readonly columns: number;
	readonly rows: number;
	/** Where the points were a step before. */
	readonly #before: Float64Array;
	#fallen = false;
	readonly #height: number;
	/** When each point comes loose, in seconds. */
	readonly #loose: Float64Array;
	readonly #moments: Float32Array[] = [];
	readonly #places: Float64Array;
	readonly #speeds: Float64Array;
	#steps = 0;
	readonly #threads: SheetThreads;
	readonly #toward: number;
	/** Where each point stands in the long and in the short waves of the air. */
	readonly #longWaves: Float64Array;
	readonly #shortWaves: Float64Array;

	/** A sheet of this size in CSS pixels whose edge first comes loose `origin` from its left end. */
	constructor(width: number, height: number, origin: number) {
		const cell = Math.sqrt((width * height) / POINTS);
		this.columns = Math.max(4, Math.round(width / cell)) + 1;
		this.rows = Math.max(4, Math.round(height / cell)) + 1;
		this.#height = height;
		this.#toward = origin > width / 2 ? -1 : 1;
		const across = width / (this.columns - 1);
		const down = height / (this.rows - 1);
		const reach = Math.max(origin, width - origin);
		const count = this.columns * this.rows;
		this.#places = new Float64Array(count * 3);
		this.#loose = new Float64Array(count);
		this.#longWaves = new Float64Array(count);
		this.#shortWaves = new Float64Array(count);
		for (let point = 0; point < count; point += 1) {
			const x = (point % this.columns) * across;
			const y = Math.floor(point / this.columns) * down;
			this.#places[point * 3] = x;
			this.#places[point * 3 + 1] = y;
			if (y === 0) this.#loose[point] = LOOSENING_S * (Math.abs(x - origin) / reach) ** 0.9;
			this.#longWaves[point] = (WAVE * (x + y * 0.43)) / height;
			this.#shortWaves[point] = (WAVE * (x * 2 - y * 0.76)) / height + 1.3;
		}
		this.#before = this.#places.slice();
		this.#speeds = new Float64Array(count * 3);
		this.#threads = threadsOf(this.columns, this.rows, across, down);
		this.#keep();
	}

	/** How long the sheet takes to be out of sight, in seconds. */
	get duration(): number {
		while (!this.#fallen) this.#goOn();
		return ((this.#moments.length - 1) * STEPS_KEPT) / STEPS;
	}

	/**
	 * Writes where each point is this many seconds into the fall. False once the sheet is out of sight.
	 */
	readAt(seconds: number, points: Float32Array): boolean {
		const moment = (Math.max(0, seconds) * STEPS) / STEPS_KEPT;
		const index = Math.floor(moment);
		while (this.#moments.length < index + 2 && !this.#fallen) this.#goOn();
		const earlier = this.#moments[index];
		const later = this.#moments[index + 1];
		if (earlier === undefined || later === undefined) {
			points.set(this.#moments.at(-1) ?? []);
			return false;
		}
		const share = moment - index;
		for (const [place, from] of earlier.entries()) {
			points[place] = from + ((later[place] ?? from) - from) * share;
		}
		return true;
	}

	/** Moves the sheet on to the next moment that is kept. */
	#goOn(): void {
		for (let step = 0; step < STEPS_KEPT; step += 1) {
			this.#steps += 1;
			this.#pushPoints();
			this.#pullThreads();
			this.#settlePoints();
		}
		this.#keep();
	}

	#keep(): void {
		const places = this.#places;
		let highest = Number.POSITIVE_INFINITY;
		for (let down = 1; down < places.length; down += 3) {
			highest = Math.min(highest, at(places, down));
		}
		this.#moments.push(Float32Array.from(places));
		this.#fallen = highest > this.#height * OUT_OF_SIGHT || this.#steps >= LONGEST_S * STEPS;
	}

	/** Moves each loose point by its speed, its weight, and the air that its part of the sheet meets. */
	#pushPoints(): void {
		const { columns } = this;
		const height = this.#height;
		const loose = this.#loose;
		const longWaves = this.#longWaves;
		const places = this.#places;
		const shortWaves = this.#shortWaves;
		const speeds = this.#speeds;
		const now = this.#steps / STEPS;
		const swell = Math.min(1, now / SWELL_S);
		const sideways = this.#toward * SIDEWAYS * height * swell;
		const slowed = (1 - DAMPING / STEPS) / STEPS;
		this.#before.set(places);
		for (let point = 0; point < loose.length; point += 1) {
			if (now < at(loose, point)) continue;
			const own = point * 3;
			const column = point % columns;
			// Its neighbours, or itself where the sheet ends.
			const left = column === 0 ? own : own - 3;
			const right = column === columns - 1 ? own : own + 3;
			const above = point < columns ? own : own - columns * 3;
			const below = point >= loose.length - columns ? own : own + columns * 3;
			const acrossX = at(places, right) - at(places, left);
			const acrossY = at(places, right + 1) - at(places, left + 1);
			const acrossZ = at(places, right + 2) - at(places, left + 2);
			const downX = at(places, below) - at(places, above);
			const downY = at(places, below + 1) - at(places, above + 1);
			const downZ = at(places, below + 2) - at(places, above + 2);
			// The way the sheet faces here, as long as the piece of it is large.
			const faceX = acrossY * downZ - acrossZ * downY;
			const faceY = acrossZ * downX - acrossX * downZ;
			const faceZ = acrossX * downY - acrossY * downX;
			const size = faceX * faceX + faceY * faceY + faceZ * faceZ;
			const speedX = at(speeds, own);
			const speedY = at(speeds, own + 1);
			const speedZ = at(speeds, own + 2);
			const met = speedX * faceX + speedY * faceY + speedZ * faceZ;
			const drag = size === 0 ? 0 : (DRAG * met) / size;
			const waves =
				0.6 * Math.sin(at(longWaves, point) - 9.5 * now) +
				0.4 * Math.sin(at(shortWaves, point) + 7 * now);
			const air = (PUSH + GUST * waves) * height * swell;
			places[own] = at(places, own) + (speedX + (sideways - drag * faceX) / STEPS) * slowed;
			places[own + 1] =
				at(places, own + 1) + (speedY + (GRAVITY * height - drag * faceY) / STEPS) * slowed;
			places[own + 2] = at(places, own + 2) + (speedZ + (air - drag * faceZ) / STEPS) * slowed;
		}
	}

	/** Pulls the points each thread joins back to its length. What still hangs does not move. */
	#pullThreads(): void {
		const { both, ends, one, squares } = this.#threads;
		const loose = this.#loose;
		const places = this.#places;
		const now = this.#steps / STEPS;
		for (let thread = 0; thread < squares.length; thread += 1) {
			const from = at(ends, thread * 2);
			const to = at(ends, thread * 2 + 1);
			const fromHangs = now < at(loose, from);
			const toHangs = now < at(loose, to);
			if (fromHangs && toHangs) continue;
			const start = from * 3;
			const end = to * 3;
			const x = at(places, end) - at(places, start);
			const y = at(places, end + 1) - at(places, start + 1);
			const z = at(places, end + 2) - at(places, start + 2);
			// How far it is off its length, of how far its ends are apart: close to the root, and quicker.
			const apart = x * x + y * y + z * z;
			const off = (apart - at(squares, thread)) / (apart + at(squares, thread));
			const pull = off * at(fromHangs || toHangs ? one : both, thread);
			if (!fromHangs) {
				places[start] = at(places, start) + x * pull;
				places[start + 1] = at(places, start + 1) + y * pull;
				places[start + 2] = at(places, start + 2) + z * pull;
			}
			if (!toHangs) {
				places[end] = at(places, end) - x * pull;
				places[end + 1] = at(places, end + 1) - y * pull;
				places[end + 2] = at(places, end + 2) - z * pull;
			}
		}
	}

	/** Stops the sheet at what is behind it, and takes each point's speed from how far it came. */
	#settlePoints(): void {
		const before = this.#before;
		const places = this.#places;
		const speeds = this.#speeds;
		for (let toward = 2; toward < places.length; toward += 3) {
			if (at(places, toward) < 0) places[toward] = 0;
		}
		for (let place = 0; place < places.length; place += 1) {
			speeds[place] = (at(places, place) - at(before, place)) * STEPS;
		}
	}
}

/**
 * Joins the points of a sheet: each with the next ones, straight and aslant, and with the next but
 * one. They run from the edge down, so that one pass over them carries its hold to the far end.
 */
function threadsOf(columns: number, rows: number, across: number, down: number): SheetThreads {
	const ends: number[] = [];
	const gives: number[] = [];
	const lengths: number[] = [];
	const slant = Math.hypot(across, down);
	for (let row = 0; row < rows; row += 1) {
		for (let column = 0; column < columns; column += 1) {
			/** Joins the point here with the one so many columns and rows from it, where there is one. */
			const join = (aside: number, up: number, length: number, give: number): void => {
				if (column + aside < 0 || column + aside >= columns || row < up) return;
				ends.push((row - up) * columns + column + aside, row * columns + column);
				gives.push(give * STEPS * STEPS);
				lengths.push(length);
			};
			join(0, 1, down, 0);
			join(-1, 0, across, 0);
			join(-1, 1, slant, SLANT_GIVE);
			join(1, 1, slant, SLANT_GIVE);
			join(0, 2, 2 * down, CREASE_GIVE);
			join(-2, 0, 2 * across, CREASE_GIVE);
		}
	}
	return {
		both: Float64Array.from(gives, (give) => 1 / (2 + give)),
		ends: Float64Array.from(ends),
		one: Float64Array.from(gives, (give) => 1 / (1 + give)),
		squares: Float64Array.from(lengths, (length) => length * length),
	};
}
