import type { DemoShellCommand, DemoShellIo } from '../programs';
import { span, type DemoLine, type DemoStyle } from '../screen';
import { BaconScreen } from './BaconScreen';
import {
	DEMO_PORT_MODULES,
	DEMO_PORT_PARTS,
	DEMO_PORT_TESTS,
	demoPartModules,
	demoPortCrate,
	type DemoPortCompileError,
	type DemoPortModule,
} from './tolva-port';

/** A module's crate as its sub-Agent last left it. */
export interface TolvaCrateState {
	/** What stops it compiling, if anything does. */
	readonly error: DemoPortCompileError | null;
	/** Of its module's existing tests, how many fail on a build of it. */
	readonly failing: number;
}

/** A release binary: what the suite and the benchmarks find in it. */
interface TolvaBinary {
	/** Modules built in Rust at the start of this build. The others still forward to Zig. */
	readonly modules: ReadonlyMap<string, TolvaCrateState>;
	readonly id: number;
}

/** One benchmark: its time on the Zig build, and the Rust build's share of it before and after the port. */
interface TolvaBenchmark {
	readonly name: string;
	readonly zigMilliseconds: number;
	/** With every call through the bridge, and with no call left there. */
	readonly bridged: number;
	readonly ported: number;
}

/** The binary every run of the suite starts and the benchmarks time, which a release build replaces. */
const RELEASE_BINARY = 'target/release/tolva';
const SUITE_COMMAND = './target/release/tolva test test/js';
/** The script that times the benchmarks on both builds. */
export const DEMO_BENCH_COMMAND = './bench/compare.sh';
const RELEASE_COMMAND = 'cargo build --release';
/** The package bacon names its badge after. */
const BACON_PROJECT = 'tolva';
/**
 * The jobs of the port's `bacon.toml`: each runs as bacon starts, and again on a change to what it
 * watches: Cargo's sources, or the release binary alone. A change while a job runs waits for it.
 */
const BACON_JOBS: ReadonlyMap<
	string,
	{ readonly command: string; readonly watch: 'binary' | 'sources' }
> = new Map([
	['release', { command: RELEASE_COMMAND, watch: 'sources' }],
	['suite', { command: SUITE_COMMAND, watch: 'binary' }],
]);
const ZIG_SUITE_COMMAND = './zig-out/bin/tolva test test/js';
/** Crates every module's crate depends on: a change to one rebuilds them all. */
const SHARED_CRATES = ['tolva-core', 'tolva-bridge'] as const;
/** The registry crates the FFI module's crate loads native libraries with, as the lockfile pins them. */
const REGISTRY_CRATES: ReadonlyMap<string, string> = new Map([
	['cfg-if', '1.0.1'],
	['libloading', '0.8.8'],
]);
/** Milliseconds of the Session's time each run takes, however long the story says it took. */
const COMPILE_LINE_MILLISECONDS = 30;
const BUILD_MILLISECONDS = 250;
const SUITE_MILLISECONDS = 1_370;
const BENCH_MILLISECONDS = 600;
const ZIG_BUILD_MILLISECONDS = 380;
const ZIG_SUITE_MILLISECONDS = 1_460;
/**
 * What each run reports it took in the story: a release build's base and its time per crate it
 * compiles, the whole suite on the Rust build, and the suite on the Zig build.
 */
const BUILD_SECONDS = 12;
const BUILD_SECONDS_PER_CRATE = 1.4;
const SUITE_SECONDS = 400;
const ZIG_SUITE_SECONDS = 430;
/** How often bacon looks for a change, and how long it lets changes settle before it runs. */
const WATCH_POLL_MILLISECONDS = 100;
const WATCH_DEBOUNCE_MILLISECONDS = 100;
const BENCHMARKS: readonly TolvaBenchmark[] = [
	{ bridged: 1.31, name: 'startup.js', ported: 0.94, zigMilliseconds: 7.9 },
	{ bridged: 1.42, name: 'http.js', ported: 1.02, zigMilliseconds: 412 },
	{ bridged: 1.36, name: 'fs-read.js', ported: 0.97, zigMilliseconds: 236 },
	{ bridged: 1.28, name: 'json.js', ported: 1.01, zigMilliseconds: 518 },
	{ bridged: 1.39, name: 'bundle.js', ported: 0.96, zigMilliseconds: 1_920 },
];
// Leave room for the ratio on a narrow terminal, including the shell reading this output back.
const BENCH_COLUMNS = [12, 8, 8] as const;

const BOLD: DemoStyle = { bold: true };
const GREEN: DemoStyle = { foreground: 'green' };
const GREEN_BOLD: DemoStyle = { bold: true, foreground: 'green' };
const RED: DemoStyle = { foreground: 'red' };
const RED_BOLD: DemoStyle = { bold: true, foreground: 'red' };
const YELLOW_BOLD: DemoStyle = { bold: true, foreground: 'yellow' };

/** Where a run of the toolchain prints and lets time pass: a shell, or bacon's screen. */
type TolvaRun = Pick<DemoShellIo, 'now' | 'place' | 'wait'> & {
	print(...lines: readonly DemoLine[]): void;
};

/** How long a run took, as Cargo and the runtime's test runner word it. */
export function cargoDuration(seconds: number): string {
	if (seconds < 60) return `${seconds.toFixed(2)}s`;
	const whole = Math.round(seconds);
	return `${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, '0')}s`;
}

/** A benchmark's time as the script prints it: milliseconds, or seconds from one upward. */
function benchTime(milliseconds: number): string {
	if (milliseconds >= 1_000) return `${(milliseconds / 1_000).toFixed(2)} s`;
	return milliseconds < 10 ? `${milliseconds.toFixed(1)} ms` : `${Math.round(milliseconds)} ms`;
}

/** Where a crate of the runtime lives in the checkout at `root`. */
function crateFolder(crate: string, root: string): string {
	return `${root}/crates/${crate.replace(/^tolva-/u, '').replaceAll('-', '_')}`;
}

/**
 * How Cargo names a crate it compiles: one from the registry by its version, one of the runtime's
 * with its folder in full.
 */
function crateTitle(crate: string, root: string): string {
	const version = REGISTRY_CRATES.get(crate);
	return version === undefined
		? `${crate} v0.1.0 (${crateFolder(crate, root)})`
		: `${crate} v${version}`;
}

function compiling(crate: string, root: string): DemoLine {
	return [span('   Compiling', GREEN_BOLD), span(` ${crateTitle(crate, root)}`)];
}

/**
 * What `cargo build -p` prints for a module's crate in the checkout at `root`, as an Agent's tool
 * reads it without colors: that it waited for the build directory another build held, if it did;
 * the crates it depends on that the build directory did not hold yet, then the crate; and the
 * error it stopped at, or how long it took.
 */
export function cargoBuildOutput(
	crate: string,
	root: string,
	outcome: {
		readonly blocked: boolean;
		readonly dependencies: readonly string[];
		readonly error: DemoPortCompileError | null;
		readonly seconds: number;
	},
): string {
	const lines = [
		...(outcome.blocked ? ['    Blocking waiting for file lock on build directory'] : []),
		...[...outcome.dependencies, crate].map((each) => `   Compiling ${crateTitle(each, root)}`),
	];
	const { error } = outcome;
	if (error === null) {
		lines.push(
			`    Finished \`dev\` profile [unoptimized + debuginfo] target(s) in ${cargoDuration(outcome.seconds)}`,
		);
	} else {
		lines.push(
			`error[${error.code}]: ${error.message}`,
			...error.detail,
			`error: could not compile \`${crate}\` (lib) due to 1 previous error`,
		);
	}
	return lines.join('\n');
}

function suiteSummary(failing: number, seconds: number): DemoLine {
	return [
		span(`${DEMO_PORT_TESTS} tests: `),
		span(`${DEMO_PORT_TESTS - failing} passed`, GREEN),
		span(', '),
		span(`${failing} failed`, failing > 0 ? RED : undefined),
		span(` (${cargoDuration(seconds)})`),
	];
}

function benchRow(cells: readonly string[], style?: DemoStyle): DemoLine {
	return [
		span(
			cells.map((cell, index) => cell.padEnd(BENCH_COLUMNS[index] ?? cell.length)).join(''),
			style,
		),
	];
}

/**
 * The port's release build as the Build & test Tab follows it: which crates the sub-Agents changed
 * since the last build, whether they compile, what the whole suite finds in each binary, and what
 * the benchmarks find in the last. The scene's `cargo` and `zig` run over it in the worktree;
 * elsewhere, they find the runtime as it was before the port.
 */
export class TolvaBuild {
	readonly #crates = new Map<string, TolvaCrateState>();
	/** Crates changed since the release build last started. */
	readonly #pending = new Set<string>();
	readonly #roots: readonly string[];
	#binary: TolvaBinary | null = null;
	#building = false;
	#failed = false;
	/** How many changes there were, which a watcher compares with the last it ran for. */
	#changes = 0;
	#tested = 0;

	public constructor(roots: readonly string[]) {
		this.#roots = roots;
	}

	/** Records that a sub-Agent changed its module's crate, which stays as `state` until its next change. */
	public change(module: DemoPortModule, state: TolvaCrateState): void {
		this.#crates.set(module.name, state);
		this.#pending.add(demoPortCrate(module));
		this.#changes += 1;
	}

	/** Records a change to a crate every module's crate depends on, such as the bridge. */
	public touch(crate: (typeof SHARED_CRATES)[number]): void {
		this.#pending.add(crate);
		this.#changes += 1;
	}

	/** The last release job left compiler diagnostics on screen, with no new build running. */
	public failed(): boolean {
		return this.#failed && !this.#building;
	}

	/** Whether the last change is built, and that binary passed the whole suite. */
	public verified(): boolean {
		const binary = this.#binary;
		return (
			binary !== null &&
			binary.modules.size === DEMO_PORT_MODULES.length &&
			[...binary.modules.values()].every((module) => module.failing === 0) &&
			!this.#building &&
			this.#pending.size === 0 &&
			this.#tested === binary.id
		);
	}

	/** The commands the scene adds to every shell, as the port's toolchain answers them. */
	public commands(): ReadonlyMap<string, DemoShellCommand> {
		return new Map<string, DemoShellCommand>([
			['bacon', (io) => this.#bacon(io)],
			['cargo', (io) => this.#cargo(io)],
			['zig', (io) => this.#zig(io)],
			[DEMO_BENCH_COMMAND, (io) => this.#bench(io)],
		]);
	}

	#portRoot(io: TolvaRun): string | undefined {
		return this.#roots.find(
			(root) => io.place.path === root || io.place.path.startsWith(`${root}/`),
		);
	}

	#cargo(io: DemoShellIo): number | Promise<number> {
		const [command, ...rest] = io.args;
		switch (command) {
			case 'build':
				return this.#build(io, rest.includes('--release'));
			case '--version':
			case '-V':
				io.print([span('cargo 1.97.0')]);
				return 0;
			default:
				io.print([span('error', RED_BOLD), span(`: no such command: \`${command ?? ''}\``)]);
				return 101;
		}
	}

	/**
	 * `bacon <job>`: shows the job's screen and runs the job as it starts, then again after each
	 * change to what the job watches, until its terminal closes. Only the port changes; elsewhere,
	 * the first run stays.
	 */
	#bacon(io: DemoShellIo): number | Promise<number> {
		const name = io.args[0] ?? 'check';
		const job = BACON_JOBS.get(name);
		if (job === undefined) {
			io.print([span(`Error: job not found: "${name}"`)]);
			return 1;
		}
		const screen = new BaconScreen({
			directory: io.place.path,
			job: name,
			project: BACON_PROJECT,
			title: ['bacon', ...io.args].join(' '),
		});
		io.launch((host) => screen.open(host));
		const run: TolvaRun = {
			now: () => io.now(),
			place: io.place,
			print: (...lines) => screen.print(...lines),
			wait: (milliseconds) => io.wait(milliseconds),
		};
		void this.#watch(run, screen, job);
		return new Promise<number>(() => undefined);
	}

	async #watch(
		run: TolvaRun,
		screen: BaconScreen,
		job: { readonly command: string; readonly watch: 'binary' | 'sources' },
	): Promise<void> {
		const port = this.#portRoot(run) !== undefined;
		let seenBinary = this.#binary?.id ?? 0;
		let seenChanges = this.#changes;
		for (let first = true; ; first = false) {
			if (!first) {
				if (!port) return;
				if (job.watch === 'binary') {
					while ((this.#binary?.id ?? 0) === seenBinary) await run.wait(WATCH_POLL_MILLISECONDS);
				} else {
					while (this.#changes === seenChanges) await run.wait(WATCH_POLL_MILLISECONDS);
				}
				await run.wait(WATCH_DEBOUNCE_MILLISECONDS);
			}
			seenBinary = this.#binary?.id ?? 0;
			seenChanges = this.#changes;
			screen.start();
			screen.finish(await this.#run(run, job.command));
		}
	}

	#run(io: TolvaRun, command: string): number | Promise<number> {
		switch (command) {
			case RELEASE_COMMAND:
				return this.#build(io, true);
			case SUITE_COMMAND:
				return this.#suite(io);
			default:
				io.print([span(`sh: ${command.split(' ')[0] ?? ''}: command not found`)]);
				return 127;
		}
	}

	/** Compiles what changed since the last build: every crate the first time, and after a shared one. */
	async #build(io: TolvaRun, release: boolean): Promise<number> {
		const started = io.now();
		const checkout = this.#portRoot(io);
		const port = checkout !== undefined;
		const root = checkout ?? io.place.path;
		const changed = port ? [...this.#pending] : [];
		if (port) this.#pending.clear();
		const modules = new Map(this.#crates);
		const broken = port
			? DEMO_PORT_MODULES.flatMap((module) => {
					const error = modules.get(module.name)?.error ?? null;
					return error === null ? [] : [{ crate: demoPortCrate(module), error }];
				})
			: [];
		const everything =
			!port ||
			this.#binary === null ||
			changed.some((crate) => SHARED_CRATES.some((shared) => shared === crate));
		// A crate that failed stays to compile again, whatever changed since; the registry's compile
		// once.
		const registry = !port || this.#binary === null ? [...REGISTRY_CRATES.keys()] : [];
		const crates = everything
			? [...registry, ...SHARED_CRATES, ...DEMO_PORT_MODULES.map((module) => demoPortCrate(module))]
			: [...new Set([...changed, ...broken.map(({ crate }) => crate)])];
		this.#building = port;
		try {
			// Print every line due by this frame, including during a time-lapse.
			for (const [index, crate] of crates.entries()) {
				io.print(compiling(crate, root));
				const remaining = started + (index + 1) * COMPILE_LINE_MILLISECONDS - io.now();
				if (remaining > 0) await io.wait(remaining);
			}
			await io.wait(Math.max(0, started + BUILD_MILLISECONDS - io.now()));
			if (port && release) this.#failed = broken.length > 0;
			if (broken.length > 0) {
				// Cargo starts nothing more after the first failure, and waits for the crates compiling
				// beside it, which report their own.
				for (const [index, { crate, error }] of broken.entries()) {
					io.print(
						[span(`error[${error.code}]`, RED_BOLD), span(`: ${error.message}`, BOLD)],
						...error.detail.map((line): DemoLine => [span(line)]),
						[
							span('error', RED_BOLD),
							span(`: could not compile \`${crate}\` (lib) due to 1 previous error`),
						],
					);
					if (index === 0 && crates.length > 1) {
						io.print([
							span('warning', YELLOW_BOLD),
							span(': build failed, waiting for other jobs to finish...'),
						]);
					}
				}
				return 101;
			}
			const seconds =
				BUILD_SECONDS +
				BUILD_SECONDS_PER_CRATE * crates.length +
				((this.#binary?.id ?? 0) % 7) * 0.31;
			io.print([
				span('    Finished', GREEN_BOLD),
				span(
					` \`${release ? 'release' : 'dev'}\` profile [${release ? 'optimized' : 'unoptimized + debuginfo'}] target(s) in ${cargoDuration(seconds)}`,
				),
			]);
			// With nothing compiled, Cargo leaves the binary as it was, so nothing watching it runs.
			if (port && release && crates.length > 0) {
				this.#binary = {
					id: (this.#binary?.id ?? 0) + 1,
					modules,
				};
			}
			return 0;
		} finally {
			this.#building = false;
		}
	}

	/** The runtime's whole test suite on the release binary, which fails where a ported module still does. */
	async #suite(io: TolvaRun): Promise<number> {
		const binary = this.#portRoot(io) === undefined ? null : this.#binary;
		if (binary === null) {
			io.print([span(`sh: ${SUITE_COMMAND.split(' ')[0] ?? ''}: No such file or directory`)]);
			return 127;
		}
		// One dot per module in the same order as its lead's manifest. The three rows
		// and the final total describe the same build, even if a new one finishes during a run.
		const ported = binary.modules.size;
		if (io.place.machine !== undefined)
			io.print([span(`${io.place.machine.label}  ${io.place.machine.platform}`, BOLD)]);
		io.print([span(`Zig ${DEMO_PORT_MODULES.length - ported}`), span(`    Rust ${ported}`, BOLD)]);
		let failing = 0;
		for (const part of DEMO_PORT_PARTS) {
			await io.wait(SUITE_MILLISECONDS / DEMO_PORT_PARTS.length);
			let total = 0;
			let failed = 0;
			const dots = demoPartModules(part).map((module) => {
				total += module.tests;
				const state = binary.modules.get(module.name);
				if (state === undefined) return span('·');
				failed += state.failing;
				return state.failing === 0 ? span('•', GREEN) : span('×', RED_BOLD);
			});
			failing += failed;
			io.print(
				[span(`port/${part}.txt`, BOLD)],
				[...dots, span(`  ${total - failed}/${total}`)],
				[],
			);
		}
		io.print(suiteSummary(failing, SUITE_SECONDS + ((binary.id * 7) % 12)));
		this.#tested = binary.id;
		return failing === 0 ? 0 : 1;
	}

	/** Each benchmark on the Zig build and the release binary: the more it runs in Rust, the less the bridge costs. */
	async #bench(io: TolvaRun): Promise<number> {
		const binary = this.#portRoot(io) === undefined ? null : this.#binary;
		if (binary === null) {
			io.print([
				span(`${DEMO_BENCH_COMMAND}: line 4: ./${RELEASE_BINARY}: No such file or directory`),
			]);
			return 127;
		}
		// The benchmark script rebuilds the tested revision for this host's architecture.
		if (io.place.machine !== undefined) {
			io.print([span('Building', GREEN_BOLD), span(` for ${io.place.machine.platform}`)]);
		}
		await io.wait(BENCH_MILLISECONDS);
		const share = binary.modules.size / DEMO_PORT_MODULES.length;
		io.print(
			benchRow(['bench', 'zig', 'rust', 'rust/zig'], BOLD),
			...BENCHMARKS.map((benchmark) => {
				const ratio = benchmark.ported + (benchmark.bridged - benchmark.ported) * (1 - share);
				return benchRow(
					[
						benchmark.name,
						benchTime(benchmark.zigMilliseconds),
						benchTime(benchmark.zigMilliseconds * ratio),
						ratio.toFixed(2),
					],
					ratio <= 1 ? GREEN : undefined,
				);
			}),
		);
		return 0;
	}

	/** `zig build`, and the suite on the Zig build it makes, which every test passes. */
	async #zig(io: DemoShellIo): Promise<number> {
		const [command] = io.args;
		if (command === 'version') {
			io.print([span('0.16.0')]);
			return 0;
		}
		if (command !== 'build') {
			io.print([span('error', RED_BOLD), span(`: unknown command: ${command ?? ''}`)]);
			return 1;
		}
		await io.wait(ZIG_BUILD_MILLISECONDS);
		const chained = io.args.indexOf('&&');
		if (chained === -1) return 0;
		const next = io.args.slice(chained + 1).join(' ');
		if (next !== ZIG_SUITE_COMMAND) {
			io.print([span(`zsh: command not found: ${io.args[chained + 1] ?? ''}`)]);
			return 127;
		}
		await io.wait(ZIG_SUITE_MILLISECONDS);
		io.print(suiteSummary(0, ZIG_SUITE_SECONDS));
		return 0;
	}
}
