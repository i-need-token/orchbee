import type { GitComparedChange, MemoryGitCommit, MemoryGitHistory } from '../../../file-session';
import { DEMO_PORT_MODULES, demoPortZigPath, TOLVA } from './tolva-port';

/** Who works on Tolva, all of them made up, by what their addresses start with. */
const PEOPLE = {
	aiko: 'Aiko Tanaka',
	demo: 'Demo',
	elena: 'Elena Petrova',
	jonas: 'Jonas Weber',
	maya: 'Maya Lindqvist',
	priya: 'Priya Raman',
	sam: 'Sam Okafor',
	tomas: 'Tomás Herrera',
} as const;
type Person = keyof typeof PEOPLE;
/** Those who merge pull requests. */
const MAINTAINERS: readonly Person[] = ['demo', 'maya', 'jonas'];
/** The files at the top that are older than the Rust workspace. */
const TOP_FILES: readonly string[] = ['.gitignore', 'README.md', 'build.zig'];

/**
 * What one person committed to a branch: the modules or files it is about, and the messages, the
 * oldest first. `(#)` in a message becomes the number of its pull request.
 */
type BranchRow = readonly [branch: string, by: Person, about: string, ...messages: string[]];

/** Tolva's `main` since its source opened, the oldest first: commits on it and branches merged into it. */
const MAIN: readonly BranchRow[] = [
	[
		'fix/http-keep-alive',
		'maya',
		'http net',
		'Close idle keep-alive sockets after five seconds\n\nNode closes them. We kept them for good, so a proxy in front of us ran out of ports.',
		"Answer 408 when a request's headers never end",
	],
	['main', 'demo', 'cli', 'Print the version with its commit'],
	[
		'fix/windows-paths',
		'tomas',
		'path fs cli',
		'Keep the drive letter when a path is resolved',
		'Read UNC paths without a trailing slash',
		'Compare paths without case on Windows',
	],
	[
		'speed/json-parse',
		'aiko',
		'json',
		'Scan JSON strings sixteen bytes at a time\n\nA 40 MB file parses in 61 ms instead of 148 ms.',
		'Intern short object keys',
		'Parse small integers without a float',
	],
	['main', 'sam', 'cli http', 'Accept --port=0 (#)'],
	[
		'add/brotli-streams',
		'priya',
		'brotli streams',
		'Compress with Brotli as the input arrives',
		'Flush a Brotli stream on request',
		'Share one dictionary between encoders',
	],
	[
		'fix/timers-order',
		'sam',
		'timers process',
		'Run timers due at once in the order they were set',
		'Keep the process alive for referenced timers only',
	],
	['main', 'elena', 'js_parser', "Free the parser's arena after each file (#)"],
	[
		'add/workspace-install',
		'jonas',
		'install lockfile',
		'Install workspaces from the root',
		'Link workspace packages instead of copying them',
		'Write one lockfile for every workspace',
		'Say which workspace asks for a missing package',
	],
	['main', 'demo', 'cli', 'Release 0.12.1'],
	[
		'fix/url-ipv6',
		'elena',
		'url',
		'Parse IPv6 hosts with a zone',
		'Shorten the longest run of zeros in an IPv6 host',
	],
	[
		'add/test-watch',
		'demo',
		'test_runner watcher',
		'Run only the tests a change reaches',
		'Clear the screen between runs',
		'Show which file started a run',
	],
	['main', 'aiko', 'console', 'Print objects without a prototype (#)'],
	[
		'fix/fetch-redirects',
		'maya',
		'fetch http',
		'Drop credentials when a redirect leaves the host',
		'Stop after twenty redirects',
	],
	[
		'speed/install-extract',
		'jonas',
		'install zlib fs',
		'Extract packages on every core',
		'Hard-link files from the cache',
		"Check a package's digest while it downloads",
	],
	['main', 'demo', 'build.zig src/main.zig', 'Build with Zig 0.16'],
	[
		'add/sourcemap-stacks',
		'aiko',
		'sourcemap console',
		'Map stack traces through source maps',
		'Load a source map only when a stack is printed',
	],
	[
		'fix/sqlite-bigint',
		'priya',
		'sqlite',
		'Return SQLite integers past 2^53 as BigInt\n\nThey were rounded without a word. A query can still ask for numbers.',
		'Bind BigInt parameters',
	],
	[
		'fix/child-stdio',
		'tomas',
		'child_process process',
		"Close a child's pipes when it exits",
		'Pass extra file descriptors to a child',
		'Quote arguments for cmd.exe',
	],
	['main', 'priya', 'toml', 'Trim comments from TOML keys (#)'],
	['main', 'demo', 'cli', 'Release 0.13.0'],
	[
		'add/websocket-deflate',
		'maya',
		'websocket zlib',
		'Negotiate permessage-deflate',
		'Reuse the deflate window between messages',
		'Leave small messages uncompressed',
	],
	[
		'speed/parser-tokens',
		'elena',
		'js_parser',
		'Skip comments without making tokens',
		'Keep identifiers as slices of the source',
		'Look keywords up in a perfect hash',
	],
	['main', 'sam', 'readline', 'Keep the cursor visible after Ctrl+C (#)'],
	[
		'fix/tls-sni',
		'sam',
		'tls net',
		'Choose a certificate by server name',
		'Reload certificates without dropping connections',
	],
	[
		'add/sql-postgres',
		'priya',
		'sql tls',
		'Speak the Postgres wire protocol',
		'Prepare each statement once per connection',
		"Merge branch 'main' into add/sql-postgres",
		'Cancel a query when its signal aborts',
		'Read arrays and JSON columns',
	],
	['main', 'tomas', 'process', 'Raise the limit on open files at start (#)'],
	[
		'fix/glob-braces',
		'tomas',
		'glob',
		'Expand nested braces in globs',
		'Skip folders no pattern can match',
	],
	[
		'add/css-modules',
		'aiko',
		'css bundler',
		'Scope the class names of CSS modules',
		'Export CSS module names to JavaScript',
		"Merge branch 'main' into add/css-modules",
		'Keep the order of imported stylesheets',
	],
	[
		'fix/worker-exit',
		'sam',
		'workers',
		"Wait for a worker's last message before it exits",
		'Report an error a worker throws while it starts',
	],
	['main', 'maya', 'fetch', 'Free the response of an aborted request (#)'],
	[
		'speed/streams-copy',
		'maya',
		'streams buffer',
		'Hand buffers through a pipe without a copy',
		'Pull from a stream only when it is read',
	],
	[
		'add/shell-globs',
		'jonas',
		'shell glob',
		'Expand globs in shell commands',
		'Pipe a shell command into a Response',
		'Stop a pipeline when one command fails',
	],
	[
		'fix/bundler-cycles',
		'elena',
		'bundler module_loader',
		'Order modules that import each other\n\nA module that is reached again while it loads now runs before the one that asked for it, as in Node.',
		'Keep the side effects of unused imports',
		'Name chunks by their content',
	],
	['main', 'elena', 'transpiler', 'Allow a byte order mark before a shebang (#)'],
	[
		'add/inspector-heap',
		'sam',
		'inspector',
		'Take heap snapshots from the inspector',
		'Stream a snapshot instead of building it in memory',
	],
	['fix/crypto-keys', 'priya', 'crypto', 'Import Ed25519 keys', 'Compare secrets in constant time'],
	['main', 'demo', 'cli', 'Release 0.14.0'],
	[
		'add/node-api-9',
		'tomas',
		'napi',
		'Support Node-API version 9',
		'Free references when an addon unloads',
		'Load addons built for Windows on Arm',
	],
	[
		'fix/repl-await',
		'demo',
		'repl readline',
		'Allow await at the top level of the REPL',
		'Keep the history between sessions',
	],
	[
		'speed/resolver-stat',
		'jonas',
		'resolver fs',
		'Read a folder once instead of asking for each file',
		'Remember which package.json a folder belongs to',
	],
	['main', 'demo', 'README.md', "Update the README's build steps"],
	[
		'fix/dns-cache-ttl',
		'demo',
		'dns net',
		'Forget a name when its record expires',
		'Try IPv4 when IPv6 does not answer',
	],
	[
		'fix/http2-flow',
		'maya',
		'http2',
		'Count padding against the flow-control window',
		'Refuse a frame larger than we allowed',
		'Send GOAWAY before a session closes',
	],
	[
		'add/tsconfig-paths',
		'aiko',
		'transpiler resolver',
		'Read paths from tsconfig.json',
		'Follow extends across packages',
	],
	['main', 'tomas', 'watcher', 'Watch folders that are created later (#)'],
	[
		'fix/encoding-utf16',
		'elena',
		'encoding buffer',
		'Decode UTF-16 that ends in half a pair',
		'Replace broken sequences as the standard says',
	],
	['main', 'demo', 'cli', 'Release 0.14.1'],
	[
		'speed/startup',
		'demo',
		'cli module_loader',
		'Load built-in modules when they are first imported\n\n`tolva -e 0` takes 9 ms instead of 21 ms.',
		'Read the script while the runtime starts',
		'Keep the compiled built-ins in the binary',
	],
	[
		'add/lockfile-text',
		'jonas',
		'lockfile toml',
		'Write the lockfile as text',
		'Read the lockfiles of earlier versions',
		'Sort the entries of the lockfile by name',
	],
	['main', 'aiko', 'test_runner', 'Escape test names in JUnit reports (#)'],
	[
		'fix/events-once',
		'sam',
		'events',
		'Remove a once listener before it runs',
		'Warn when an emitter gathers listeners',
	],
	[
		'fix/semver-prerelease',
		'tomas',
		'semver install',
		'Match a prerelease only when the range names one',
		'Compare numbered prereleases as numbers',
	],
	[
		'fix/dgram-multicast',
		'elena',
		'dgram os',
		'Join a multicast group on every interface',
		'Leave out interfaces that are down',
	],
];

/** Commits of a branch nobody merged, and how many of them the branch has here and on GitHub. */
interface OpenBranch {
	/** What they were made on: a commit by its message, or a merge by the name of its branch. */
	readonly after: string;
	readonly here: number;
	readonly pushed: number;
	readonly row: BranchRow;
}

const OPEN: readonly OpenBranch[] = [
	// Fixes that were made on `main` first.
	{
		after: 'Release 0.13.0',
		here: 1,
		pushed: 1,
		row: ['release/0.13', 'sam', 'tls', 'Choose a certificate by server name'],
	},
	{
		after: 'Choose a certificate by server name',
		here: 1,
		pushed: 1,
		row: ['release/0.13', 'maya', 'fetch', 'Free the response of an aborted request'],
	},
	{
		after: 'Free the response of an aborted request',
		here: 1,
		pushed: 1,
		row: ['release/0.13', 'jonas', 'cli', 'Release 0.13.1'],
	},
	{
		after: 'Release 0.13.1',
		here: 0,
		pushed: 1,
		row: ['release/0.13', 'maya', 'http2', 'Refuse a frame larger than we allowed'],
	},
	{
		after: 'Refuse a frame larger than we allowed',
		here: 0,
		pushed: 1,
		row: ['release/0.13', 'jonas', 'cli', 'Release 0.13.2'],
	},
	{
		after: 'fix/dns-cache-ttl',
		here: 4,
		pushed: 7,
		row: [
			'add/http3',
			'maya',
			'http net tls',
			'Open QUIC connections',
			'Read the headers of HTTP/3 requests',
			"Merge branch 'main' into add/http3",
			'Share the request parser with HTTP/1.1',
			'Answer HTTP/3 requests from node:http',
			'Offer HTTP/3 in Alt-Svc',
			'Send a lost handshake again',
		],
	},
	{
		after: 'fix/http2-flow',
		here: 0,
		pushed: 2,
		row: [
			'fix/sqlite-busy-timeout',
			'priya',
			'sqlite',
			'Wait for a locked database',
			'Let a query say how long it waits',
		],
	},
	{
		after: 'Release 0.14.1',
		here: 0,
		pushed: 3,
		row: [
			'add/css-nesting',
			'aiko',
			'css sourcemap',
			'Parse nested rules',
			'Unfold nested rules for older browsers',
			'Keep the source positions of nested rules',
		],
	},
	{
		after: 'speed/startup',
		here: 3,
		pushed: 0,
		row: [
			'speed/arena-parser',
			'demo',
			'js_parser',
			'Allocate syntax nodes from one arena',
			'Size the arena by the length of the source',
			'Empty the arena instead of freeing it',
		],
	},
	{
		// The same branch as GitHub has it: only the first commit is on both.
		after: 'Allocate syntax nodes from one arena',
		here: 0,
		pushed: 1,
		row: ['speed/arena-parser', 'demo', 'js_parser transpiler', 'Drop the pool of syntax nodes'],
	},
	{
		after: 'fix/events-once',
		here: 0,
		pushed: 1,
		row: ['fix/install-proxy', 'jonas', 'install', 'Read proxy settings from the environment'],
	},
	{
		after: 'fix/semver-prerelease',
		here: 3,
		pushed: 1,
		row: [
			'fix/watcher-rename',
			'demo',
			'watcher fs',
			'Follow a file that an editor replaces',
			'Join events that arrive together',
			'Report a rename as one event',
		],
	},
	{
		after: 'fix/dgram-multicast',
		here: 1,
		pushed: 0,
		row: ['try/shared-heap', 'demo', 'workers buffer', 'Share one heap between workers'],
	},
];
/** A branch that is still here though GitHub deleted it once it was merged, and its last commit. */
const LEFT = { branch: 'fix/dns-cache-ttl', message: 'Try IPv4 when IPv6 does not answer' };
/** The branches the person was on before `main`, the latest first. */
const VISITED = ['fix/watcher-rename', 'speed/arena-parser', 'add/http3', LEFT.branch];

/** What each commit of the checkout's own log is about; the newest added everything there is of Rust. */
const LOGGED: Readonly<Record<string, string>> = {
	'5a92d17': 'test_runner cli README.md',
	b18f6d9: 'resolver module_loader',
	e07a3c2: 'build.zig',
};
const STASHED = {
	about: 'http',
	after: 'b18f6d9',
	message: 'On main: Read request bodies in larger pieces',
};

const SECOND_MS = 1000;
const HOUR_MS = 60 * 60 * SECOND_MS;
const WORKING_HOURS = 10;
/** The hour people stop at. */
const EVENING = 19;
/** About how many working hours pass between two rows of `main`. */
const ROW_HOURS = 6;
/** The newest pull request on the evening before the story, which opens a later one. */
const LAST_PULL_REQUEST = 1868;
const PULL_REQUESTS_AN_HOUR = 5.3;

/** A commit, and how many working hours before the day of the story it was made. */
interface Place {
	readonly hours: number;
	readonly name: string;
}

function lineCount(text: string): number {
	return text.split('\n').length - 1;
}

const isMainMerge = (message: string): boolean => message.startsWith("Merge branch 'main'");

/** Makes commits of the rows above, the same each time. */
class TolvaHistory {
	readonly #commits: MemoryGitCommit[] = [];
	readonly #folder: string;
	/** The commits of `main`, the oldest first. */
	readonly #main: Place[] = [];
	readonly #now: number;
	/** The latest commit of each message, and the merge of each branch by its name. */
	readonly #places = new Map<string, Place>();
	readonly #pullRequests = new Set<number>();
	#seed = 1874;

	public constructor(folder: string, now: number) {
		this.#folder = folder;
		this.#now = now;
	}

	public write(): MemoryGitHistory {
		this.#writeMain();
		const here = new Map([[LEFT.branch, this.#place(LEFT.message).name]]);
		const pushed = new Map<string, string>();
		for (const open of OPEN) {
			const [branch] = open.row;
			const places = this.#writeBranch(open.row, this.#place(open.after), 0);
			const [last, lastPushed] = [places[open.here - 1], places[open.pushed - 1]];
			if (last !== undefined) here.set(branch, last.name);
			if (lastPushed !== undefined) pushed.set(branch, lastPushed.name);
		}
		const upstreamOf = (branch: string): string => `refs/remotes/origin/${branch}`;
		return {
			commits: this.#commits,
			refs: [
				...[...here].map(([branch, commit]) => ({
					commit,
					gone: branch === LEFT.branch,
					name: `refs/heads/${branch}`,
					upstream: pushed.has(branch) ? upstreamOf(branch) : undefined,
				})),
				...[...pushed].map(([branch, commit]) => ({ commit, name: upstreamOf(branch) })),
				...this.#commits.flatMap(({ message = '', name }) => {
					const version = /^Release (\S+)/u.exec(message)?.[1];
					if (version === undefined) return [];
					return [{ commit: name, message: `Tolva ${version}`, name: `refs/tags/v${version}` }];
				}),
			],
			remotes: [
				{
					fetchUrl: 'git@github.com:acme/tolva.git',
					head: upstreamOf('main'),
					name: 'origin',
					pushUrl: 'git@github.com:acme/tolva.git',
				},
			],
			stashes: [
				{
					authorEmail: 'demo@example.com',
					authorName: PEOPLE.demo,
					base: STASHED.after,
					changes: this.#changes(STASHED.about),
					commitTimeMs: this.#now - 3.5 * HOUR_MS,
					message: STASHED.message,
					name: STASHED.message,
				},
			],
			visited: ['main', ...VISITED].map((branch, index) => ({
				name: `refs/heads/${branch}`,
				timeMs: this.#now - (index * 7 + 4.5) * HOUR_MS,
			})),
		};
	}

	/** Writes `main` from its first commit to the newest of the checkout's log. */
	#writeMain(): void {
		let last = this.#commit('main', 'Release 0.12.0\n\nThe first version with its source open.', {
			by: 'demo',
			changes: this.#opened(),
			hours: (MAIN.length + 1) * ROW_HOURS,
			parents: [],
		});
		this.#main.push(last);
		for (const [index, row] of MAIN.entries()) {
			const [branch, by, about, message = ''] = row;
			const hours = (MAIN.length - index - this.#random() * 0.8) * ROW_HOURS;
			if (branch === 'main') {
				const changes = this.#changes(about);
				last = this.#commit(branch, message, { by, changes, hours, parents: [last.name] });
			} else {
				// One that merged `main` on its way has been open long enough for `main` to move on.
				const rows = row.some(isMainMerge) ? 5 : 1 + Math.floor(this.#random() * 5);
				const start = this.#main.at(-rows) ?? last;
				const tip = this.#writeBranch(row, start, hours).at(-1) ?? start;
				const number = this.#pullRequest((start.hours + hours) / 2);
				const [title = ''] = message.split('\n');
				last = this.#commit(
					branch,
					`Merge pull request #${number} from acme/${branch}\n\n${title}`,
					{
						by: MAINTAINERS[Math.floor(this.#random() * MAINTAINERS.length)] ?? 'demo',
						hours,
						parents: [last.name, tip.name],
					},
				);
				this.#places.set(branch, last);
			}
			this.#main.push(last);
		}
		// The log itself says who made these and when.
		let parent = last.name;
		for (const { hash, subject } of [...TOLVA.commits].reverse()) {
			const about = LOGGED[hash];
			const changes = about === undefined ? this.#ported() : this.#changes(about);
			this.#commits.push({ changes, message: subject, name: hash, parents: [parent] });
			parent = hash;
		}
	}

	/** Writes the commits of a branch that starts from `start`, the last of them before `end`. */
	#writeBranch(row: BranchRow, start: Place, end: number): Place[] {
		const [branch, by, about, ...messages] = row;
		const places: Place[] = [];
		for (const [index, message] of messages.entries()) {
			const share = (index + 0.6 + this.#random() * 0.3) / (messages.length + 0.9);
			const hours = start.hours - (start.hours - end) * share;
			const parents = [(places.at(-1) ?? start).name];
			if (isMainMerge(message)) {
				parents.push(this.#main.filter((place) => place.hours > hours).at(-1)?.name ?? '');
				places.push(this.#commit(branch, message, { by, hours, parents }));
			} else {
				const changes = this.#changes(about);
				places.push(this.#commit(branch, message, { by, changes, hours, parents }));
			}
		}
		return places;
	}

	#commit(
		branch: string,
		text: string,
		commit: {
			readonly by: Person;
			/** Absent, what the branches a merge joins changed. */
			readonly changes?: readonly GitComparedChange[];
			readonly hours: number;
			readonly parents: readonly string[];
		},
	): Place {
		const { by, changes, hours, parents } = commit;
		const message = text.endsWith('(#)')
			? text.replace('(#)', `(#${this.#pullRequest(hours)})`)
			: text;
		const place = { hours, name: `${message} on ${branch}` };
		this.#commits.push({
			authorEmail: `${by}@example.com`,
			authorName: PEOPLE[by],
			changes,
			commitTimeMs: this.#time(hours),
			message,
			name: place.name,
			parents,
		});
		this.#places.set(text, place);
		return place;
	}

	#place(text: string): Place {
		const place = this.#places.get(text);
		if (place === undefined) throw new Error(`Tolva has no commit for "${text}".`);
		return place;
	}

	/** What a commit about some modules or files changed: the first, and now and then the others. */
	#changes(about: string): GitComparedChange[] {
		return about
			.split(' ')
			.filter((_, index) => index === 0 || this.#random() < 0.6)
			.map((subject) => {
				const module = DEMO_PORT_MODULES.find(({ name }) => name === subject);
				const insertions = 3 + Math.floor(this.#random() ** 3 * 220);
				const deletions = Math.floor(insertions * this.#random());
				const path = module === undefined ? subject : demoPortZigPath(module);
				return this.#change('modified', path, insertions, deletions);
			});
	}

	/** Everything the first commit added: what there is but for the Rust. */
	#opened(): GitComparedChange[] {
		const lines = new Map(
			DEMO_PORT_MODULES.map((module) => [demoPortZigPath(module), module.zigLines]),
		);
		return [...TOLVA.files]
			.filter(([path]) => path.startsWith('src/') || TOP_FILES.includes(path))
			.map(([path, text]) => this.#change('added', path, lines.get(path) ?? lineCount(text), 0));
	}

	/** Everything the newest commit of the log added, and where it is told. */
	#ported(): GitComparedChange[] {
		return [
			...[...TOLVA.files]
				.filter(([path]) => !path.startsWith('src/') && !TOP_FILES.includes(path))
				.map(([path, text]) => this.#change('added', path, lineCount(text), 0)),
			this.#change('modified', '.gitignore', 1, 0),
			this.#change('modified', 'README.md', 4, 0),
		];
	}

	#change(
		type: GitComparedChange['type'],
		path: string,
		insertions: number,
		deletions: number,
	): GitComparedChange {
		return { deletions, insertions, original: null, path: `${this.#folder}/${path}`, type };
	}

	/** The number of a pull request opened that many working hours before. */
	#pullRequest(hours: number): number {
		let number = LAST_PULL_REQUEST - Math.ceil(hours * PULL_REQUESTS_AN_HOUR);
		while (this.#pullRequests.has(number)) number += 1;
		this.#pullRequests.add(number);
		return number;
	}

	/** The next of a run of numbers from 0 up to 1, which is always the same. */
	#random(): number {
		this.#seed = (Math.imul(this.#seed, 1_664_525) + 1_013_904_223) >>> 0;
		return this.#seed / 2 ** 32;
	}

	/** The time that many working hours before the day of the story, leaving out weekends. */
	#time(hours: number): number {
		const day = new Date(this.#now);
		day.setHours(EVENING, 0, 0, 0);
		for (let days = Math.floor(hours / WORKING_HOURS) + 1; days > 0;) {
			day.setDate(day.getDate() - 1);
			if (day.getDay() % 6 !== 0) days -= 1;
		}
		const time = day.getTime() - (hours % WORKING_HOURS) * HOUR_MS;
		return Math.floor(time / SECOND_MS) * SECOND_MS;
	}
}

/**
 * Tolva's history as a checkout in `folder` reads it: two months of pull requests and releases up to
 * the commits of its log, branches that are ahead of GitHub or behind it, and a stash.
 */
export function tolvaHistory(folder: string, now: number): MemoryGitHistory {
	return new TolvaHistory(folder, now).write();
}
