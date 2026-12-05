import {
	hardWrapDemoLine,
	padDemoLine,
	span,
	type DemoLine,
	type DemoScreenContent,
	type DemoScreenSize,
	type DemoSpan,
	type DemoStyle,
} from '../screen';
import type {
	DemoProgram,
	DemoProgramHost,
	DemoProgramStatus,
	DemoTerminalInput,
} from '../terminal';

/** bacon's default skin, which names its colors by their 256-color codes. */
const PINK = 0xff_5f_87; // 204
const GRAY_235 = 0x26_26_26;
const GRAY_239 = 0x4e_4e_4e;
const GRAY_240 = 0x58_58_58;
const GRAY_252 = 0xd0_d0_d0;
const GRAY_255 = 0xee_ee_ee;
const STATUS: DemoStyle = { background: GRAY_239, foreground: GRAY_252 };
const STATUS_KEY: DemoStyle = { background: GRAY_239, bold: true, foreground: PINK };
const COMPUTING: DemoStyle = { background: PINK, foreground: GRAY_235 };
const ITEM: DemoStyle = { background: 'red', bold: true, foreground: 'black' };
/** The badge line, the `computing...` line and the help line leave the rest to the output. */
const CHROME_ROWS = 3;

/** One hint of the help line: its key, and what the key does. */
type BaconHint = readonly [key: string, action: string];

const SEARCH: BaconHint = ['/', 'to search'];
const SUMMARY: BaconHint = ['s', 'to toggle summary mode'];
const HELP: BaconHint = ['h', 'for help'];
/** bacon starts with lines wrapped, so its hint offers the other way. */
const WRAP: BaconHint = ['w', 'to not wrap lines'];
const PAUSE: BaconHint = ['p', 'to pause'];
const QUIT: BaconHint = ['q', 'to quit'];

type DemoColor = NonNullable<DemoStyle['foreground']>;

function badge(text: string, foreground: DemoColor, background: DemoColor): DemoLine {
	return [span(` ${text} `, { background, foreground }), span(' ')];
}

/** Cargo's and rustc's error titles, without the closing lines that only count them. */
function isErrorTitle(line: DemoLine): boolean {
	const [title, body] = line;
	return (
		title?.style?.foreground === 'red' &&
		title.style.bold === true &&
		title.text.startsWith('error') &&
		!/^: (?:aborting due to|could not compile)/u.test(body?.text ?? '')
	);
}

/** A row cut at the screen's edge, as bacon draws it. */
function cut(line: DemoLine, columns: number): DemoLine {
	return hardWrapDemoLine(line, columns)[0] ?? [];
}

export interface BaconScreenOptions {
	/** The folder bacon runs in, which it reports as its terminal's. */
	readonly directory: string;
	/** The job's name, as its badge shows it. */
	readonly job: string;
	/** The package's name, as its badge shows it. */
	readonly project: string;
	/** Ends the `bacon` command, once its screen closed. */
	readonly quit: () => void;
	/** The command line that started bacon, which titles its terminal. */
	readonly title: string;
}

/**
 * bacon's screen over one job, drawn as bacon draws it: a line of badges, `computing...` while the
 * job runs, then its output, or the errors alone when the job found some, and the help line. The
 * job's runs report to it; `q` or an interrupt closes it.
 */
export class BaconScreen implements DemoProgram {
	readonly #options: BaconScreenOptions;
	#computing = false;
	#host: DemoProgramHost | null = null;
	/** What the run printed, as it printed it. */
	#lines: DemoLine[] = [];
	/** The last run's exit status, until the next run starts. */
	#status: number | null = null;

	public constructor(options: BaconScreenOptions) {
		this.#options = options;
	}

	/** The screen as the terminal runs it. */
	public open(host: DemoProgramHost): this {
		this.#host = host;
		return this;
	}

	/** A run starts: bacon clears the last one's output and result. */
	public start(): void {
		this.#computing = true;
		this.#lines = [];
		this.#status = null;
		this.#changed();
	}

	public print(...lines: readonly DemoLine[]): void {
		this.#lines.push(...lines);
		this.#changed();
	}

	public finish(status: number): void {
		this.#computing = false;
		this.#status = status;
		this.#changed();
	}

	public dispose(): void {
		this.#host = null;
	}

	public input(input: DemoTerminalInput): void {
		const quits =
			(input.kind === 'text' && input.text === 'q') ||
			(input.kind === 'key' && input.key === 'interrupt');
		if (!quits) return;
		this.#host?.exit();
		this.#host = null;
		this.#options.quit();
	}

	public render(size: DemoScreenSize): DemoScreenContent {
		const { columns, rows } = size;
		const errors = this.#errors();
		const failed = this.#status !== null && this.#status !== 0;
		const lines: DemoLine[] = [cut(this.#badges(errors, failed), columns)];
		lines.push(this.#computing ? [span(this.#centered('computing...', columns), COMPUTING)] : []);
		const page = Math.max(0, rows - CHROME_ROWS);
		const body = this.#body(errors, columns);
		const thumb = this.#thumb(body.length, page);
		for (let row = 0; row < page; row += 1) {
			const line = body[row] ?? [];
			lines.push(
				thumb !== null && row >= thumb.start && row < thumb.end
					? [...padDemoLine(line, columns - 1), span('▐')]
					: line,
			);
		}
		lines.push(this.#helpLine(errors.length > 0, columns));
		return { cursor: null, lines, title: null };
	}

	public status(): DemoProgramStatus {
		return { agent: null, directory: this.#options.directory, title: this.#options.title };
	}

	#changed(): void {
		this.#host?.screenChanged();
	}

	/** The output's error titles, when the run failed on errors bacon recognizes. */
	#errors(): number[] {
		if (this.#status === null || this.#status === 0) return [];
		return this.#lines.flatMap((line, index) => (isErrorTitle(line) ? [index] : []));
	}

	#badges(errors: readonly number[], failed: boolean): DemoLine {
		const line = [
			...badge(this.#options.project, GRAY_255, GRAY_240),
			...badge(this.#options.job, GRAY_235, PINK),
		];
		if (errors.length > 0) {
			const count = errors.length === 1 ? '1 error' : `${errors.length} errors`;
			line.push(...badge(count, GRAY_235, 'brightRed'));
		} else if (failed) {
			line.push(...badge(`Command error code: ${this.#status ?? 0}`, GRAY_235, 'brightRed'));
		}
		return line;
	}

	#centered(text: string, columns: number): string {
		const left = Math.max(0, Math.floor((columns - text.length) / 2));
		return `${' '.repeat(left)}${text}`.padEnd(columns);
	}

	/**
	 * The output, wrapped past the scrollbar's column. With errors, bacon lists them alone, each
	 * title under its number.
	 */
	#body(errors: readonly number[], columns: number): DemoLine[] {
		const room = Math.max(1, columns - 2);
		if (errors.length === 0) {
			return this.#lines.flatMap((line) =>
				hardWrapDemoLine(line, room).map((row) => [span(' '), ...row]),
			);
		}
		const first = errors[0] ?? 0;
		return this.#lines.slice(first).flatMap((line, offset) => {
			const item = errors.indexOf(first + offset);
			if (item === -1) return hardWrapDemoLine(line, room).map((row) => [span(' '), ...row]);
			const [title = [], ...rest] = hardWrapDemoLine(line, Math.max(1, room - 3));
			return [
				[
					span(
						String(item + 1)
							.padStart(2)
							.padEnd(3),
						ITEM,
					),
					span(' '),
					...title,
				],
				...rest.map((row) => [span(' '), ...row]),
			];
		});
	}

	/** The rows the scrollbar's thumb covers, when the output runs past the page. */
	#thumb(content: number, page: number): { readonly end: number; readonly start: number } | null {
		if (page <= 0 || content <= page) return null;
		return { end: Math.max(1, Math.round((page * page) / content)), start: 0 };
	}

	#helpLine(errors: boolean, columns: number): DemoLine {
		const hints = errors
			? [SEARCH, SUMMARY, HELP, WRAP, PAUSE, QUIT]
			: [SEARCH, HELP, WRAP, PAUSE, QUIT];
		const line: DemoSpan[] = [span('Hit ', STATUS)];
		for (const [index, [key, action]] of hints.entries()) {
			if (index > 0) line.push(span(', ', STATUS));
			line.push(span(key, STATUS_KEY), span(` ${action}`, STATUS));
		}
		return padDemoLine(cut(line, columns), columns, STATUS);
	}
}
