import type { DemoEdit, DemoRepositorySeed } from './demoCheckout';

/**
 * Tolva, a JavaScript runtime written in Zig that the story ports to Rust: its repository, its 48
 * modules, what each sub-Agent writes for one, and how its existing tests fare on each run. Tolva
 * and every number here are made up for the demo. Each file the sub-Agents write is kept as its start, which
 * is all the window ever shows of it; `rustLines` is the whole file's length.
 */

/** One module of the runtime, ported by one sub-Agent. */
export interface DemoPortModule {
	/** Its folder under `src`, and its crate's under `crates`. */
	readonly name: string;
	/** Which lead's part holds it. */
	readonly part: 'a' | 'b' | 'c';
	/** What it is, as its sources' first line says. */
	readonly title: string;
	/** The Zig file a sub-Agent reads first, in the module's folder. */
	readonly file: string;
	/** The type it defines, and the method its tests reach first. */
	readonly type: string;
	readonly verb: string;
	/** How long the Zig file is, and the Rust file a sub-Agent writes for it, in lines. */
	readonly zigLines: number;
	readonly rustLines: number;
	/** Its existing tests, and how many of them still fail on each run before the last. */
	readonly tests: number;
	readonly failing: readonly number[];
}

type ModuleRow = readonly [
	name: string,
	title: string,
	file: string,
	type: string,
	verb: string,
	zigLines: number,
	rustLines: number,
	tests: number,
	failing: readonly number[],
];

/** The module whose diff the review opens, written out in full. */
export const DEMO_FEATURED_MODULE = 'buffer';
/**
 * The module whose sub-Agent needs the shared allocator changed. It falls in the first part, whose
 * Panel stands first beside the Sidebar, so the Desktop window shows where the person approves it.
 */
export const DEMO_SHARED_MODULE = 'ffi';

const PART_A: readonly ModuleRow[] = [
	['http', 'The node:http server', 'server', 'Server', 'handle', 2914, 3102, 412, [37, 6]],
	['http2', 'HTTP/2 sessions', 'session', 'Session', 'frame', 2206, 2391, 268, [22]],
	['fetch', 'fetch() and its Request', 'fetch', 'Request', 'send', 1842, 1960, 356, [41, 9]],
	[
		'websocket',
		'WebSocket clients and servers',
		'socket',
		'WebSocket',
		'receive',
		1388,
		1477,
		194,
		[16],
	],
	['net', 'TCP sockets', 'socket', 'Socket', 'connect', 1697, 1812, 238, [19, 4]],
	['tls', 'TLS contexts', 'context', 'TlsContext', 'handshake', 1503, 1640, 176, [12]],
	['dns', 'Name lookups', 'resolver', 'Resolver', 'lookup', 812, 865, 98, [7]],
	['dgram', 'UDP sockets', 'socket', 'UdpSocket', 'send', 644, 690, 72, [5]],
	['url', 'The WHATWG URL parser', 'url', 'Url', 'parse', 1126, 1208, 486, [33, 8]],
	['crypto', 'Hashes and ciphers', 'hash', 'Hasher', 'update', 2318, 2476, 344, [26]],
	['zlib', 'Deflate and gzip', 'deflate', 'Deflate', 'write', 1264, 1331, 142, [11]],
	['brotli', 'Brotli compression', 'encoder', 'Encoder', 'write', 708, 742, 64, [4]],
	['ffi', 'Calls into native libraries', 'ffi', 'Library', 'call', 1402, 1531, 156, [14]],
	['streams', 'Web streams', 'readable', 'ReadableStream', 'pull', 2036, 2197, 318, [29, 7]],
	['buffer', 'node:buffer', 'buffer', 'Buffer', 'subarray', 1412, 1516, 402, [9]],
	['events', 'EventEmitter', 'emitter', 'EventEmitter', 'emit', 748, 802, 186, [8]],
];

const PART_B: readonly ModuleRow[] = [
	['fs', 'Files and folders', 'fs', 'FileSystem', 'read', 2684, 2860, 538, [44, 11]],
	['path', 'Path joins and resolves', 'path', 'Path', 'resolve', 604, 640, 274, [6]],
	['glob', 'Glob matching', 'glob', 'Glob', 'walk', 718, 771, 126, [9]],
	['watcher', 'File watching', 'watcher', 'Watcher', 'poll', 1022, 1094, 84, [7]],
	['process', 'The process object', 'process', 'Process', 'env', 1346, 1421, 226, [17]],
	['child_process', 'Child processes', 'spawn', 'Child', 'spawn', 1588, 1703, 214, [21, 5]],
	['os', 'System facts', 'os', 'Os', 'cpus', 486, 512, 58, [3]],
	['timers', 'Timers and immediates', 'timers', 'Timers', 'schedule', 702, 749, 132, [10]],
	['workers', 'Worker threads', 'worker', 'Worker', 'post', 1190, 1278, 118, [12]],
	['napi', 'Node-API for native addons', 'napi', 'NapiEnv', 'call', 2264, 2430, 292, [27, 6]],
	['inspector', 'The inspector protocol', 'session', 'Inspector', 'dispatch', 1374, 1466, 88, [8]],
	['console', 'The console object', 'console', 'Console', 'log', 666, 708, 144, [9]],
	['encoding', 'TextEncoder and TextDecoder', 'text', 'TextDecoder', 'decode', 902, 958, 212, [18]],
	['repl', 'The REPL', 'repl', 'Repl', 'eval', 584, 621, 52, [4]],
	['readline', 'Line input', 'readline', 'Interface', 'prompt', 528, 566, 76, [5]],
	['cli', 'Command-line arguments', 'args', 'Args', 'parse', 1138, 1204, 168, [13]],
];

const PART_C: readonly ModuleRow[] = [
	['js_parser', 'The JavaScript parser', 'parser', 'Parser', 'parse', 3412, 3688, 742, [58, 12]],
	[
		'transpiler',
		'TypeScript and JSX transforms',
		'transpiler',
		'Transpiler',
		'transform',
		2486,
		2671,
		386,
		[31, 7],
	],
	['sourcemap', 'Source maps', 'sourcemap', 'SourceMap', 'map', 784, 831, 112, [8]],
	['resolver', 'Module resolution', 'resolver', 'ModuleResolver', 'resolve', 1622, 1744, 296, [24]],
	['module_loader', 'The module loader', 'loader', 'Loader', 'load', 1486, 1592, 204, [17, 4]],
	['bundler', 'The bundler', 'bundler', 'Bundler', 'bundle', 2794, 3006, 318, [28, 6]],
	['css', 'The CSS parser', 'parser', 'CssParser', 'parse', 1968, 2104, 264, [21]],
	['json', 'The JSON parser', 'json', 'JsonParser', 'parse', 642, 680, 188, [11]],
	['toml', 'The TOML parser', 'toml', 'TomlParser', 'parse', 586, 619, 96, [6]],
	['semver', 'Version ranges', 'semver', 'Version', 'satisfies', 512, 548, 164, [9]],
	['install', 'The package installer', 'install', 'Installer', 'install', 2348, 2519, 236, [22, 5]],
	['lockfile', 'The lockfile', 'lockfile', 'Lockfile', 'load', 1206, 1287, 128, [10]],
	['test_runner', 'The test runner', 'runner', 'Runner', 'run', 1632, 1752, 312, [25]],
	['sql', 'SQL clients', 'client', 'Client', 'query', 1474, 1580, 182, [15]],
	['sqlite', 'SQLite databases', 'database', 'Database', 'prepare', 1256, 1348, 246, [19, 4]],
	['shell', 'The shell', 'interpreter', 'Interpreter', 'run', 1844, 1972, 276, [23]],
];

function modules(part: DemoPortModule['part'], rows: readonly ModuleRow[]): DemoPortModule[] {
	return rows.map(([name, title, file, type, verb, zigLines, rustLines, tests, failing]) => ({
		failing,
		file,
		name,
		part,
		rustLines,
		tests,
		title,
		type,
		verb,
		zigLines,
	}));
}

/** The 48 modules, in the order the plan lists them: 16 to a part. */
export const DEMO_PORT_MODULES: readonly DemoPortModule[] = [
	...modules('a', PART_A),
	...modules('b', PART_B),
	...modules('c', PART_C),
];

/** The Zig the runtime holds, and the existing tests it passes, before and after the port. */
export const DEMO_PORT_ZIG_LINES = DEMO_PORT_MODULES.reduce(
	(total, module) => total + module.zigLines,
	0,
);
export const DEMO_PORT_TESTS = DEMO_PORT_MODULES.reduce((total, module) => total + module.tests, 0);

/** The name Cargo knows a module's crate by. */
export function demoPortCrate(module: DemoPortModule): string {
	return `tolva-${module.name.replaceAll('_', '-')}`;
}

export function demoPortRustPath(module: DemoPortModule): string {
	return `crates/${module.name}/src/lib.rs`;
}

export function demoPortZigPath(module: DemoPortModule): string {
	return `src/${module.name}/${module.file}.zig`;
}

const SCRATCH = '        let scratch = self.alloc.scratch(input.len())?;\n';
const FINISH = '        scratch.finish(input)\n';

function rustStart(module: DemoPortModule): string {
	return `//! ${module.title}, ported from ${demoPortZigPath(module)}.
use tolva_bridge::{Allocator, JsResult};
use tolva_core::{JsValue, Realm};

pub struct ${module.type} {
    alloc: Allocator,
    realm: Realm,
}

impl ${module.type} {
    pub fn new(realm: &Realm) -> Self {
        Self { alloc: realm.allocator(), realm: realm.clone() }
    }

    pub fn ${module.verb}(&mut self, input: &[u8]) -> JsResult<JsValue> {
${SCRATCH}${FINISH}    }
}
`;
}

const BUFFER_SUBARRAY = `    pub fn subarray(&self, range: Range<usize>) -> JsResult<&[u8]> {
        self.bytes
            .get(range.clone())
            .ok_or_else(|| JsError::range(format!("{}..{} is out of range", range.start, range.end)))
    }

    pub fn to_string(&self, encoding: Encoding, range: Range<usize>) -> JsResult<JsValue> {
        let bytes = self.subarray(range)?;
`;

const BUFFER = `//! node:buffer, ported from src/buffer/buffer.zig.
use std::cmp::Ordering;
use std::ops::Range;

use tolva_bridge::{Allocator, JsResult};
use tolva_core::{JsError, JsValue, Realm};

use crate::encoding::Encoding;

/// Bytes JavaScript sees as a Uint8Array, held by the allocator Rust and Zig share.
pub struct Buffer {
    alloc: Allocator,
    bytes: Box<[u8]>,
}

impl Buffer {
    pub fn alloc(realm: &Realm, len: usize, fill: u8) -> JsResult<Self> {
        let alloc = realm.allocator();
        let mut bytes = alloc.zeroed(len)?;
        if fill != 0 {
            bytes.fill(fill);
        }
        Ok(Self { alloc, bytes })
    }

    pub fn from_str(realm: &Realm, text: &str, encoding: Encoding) -> JsResult<Self> {
        let decoded = encoding.decode(text).map_err(JsError::type_error)?;
        let mut buffer = Self::alloc(realm, decoded.len(), 0)?;
        buffer.bytes.copy_from_slice(&decoded);
        Ok(buffer)
    }

    pub fn len(&self) -> usize {
        self.bytes.len()
    }

    pub fn is_empty(&self) -> bool {
        self.bytes.is_empty()
    }

${BUFFER_SUBARRAY}        Ok(JsValue::string(encoding.encode(bytes)?))
    }

    pub fn compare(&self, other: &Buffer) -> Ordering {
        self.bytes.cmp(&other.bytes)
    }

    pub fn equals(&self, other: &Buffer) -> bool {
        self.compare(other) == Ordering::Equal
    }

    pub fn fill(&mut self, value: u8, range: Range<usize>) {
        let end = range.end.min(self.bytes.len());
        self.bytes[range.start.min(end)..end].fill(value);
    }
}

impl Drop for Buffer {
    fn drop(&mut self) {
        self.alloc.release(std::mem::take(&mut self.bytes));
    }
}
`;

const FFI_ARGUMENTS = '        signature.write_args(&mut frame, args)?;\n';

const FFI = `//! Calls into native libraries, ported from src/ffi/ffi.zig.
use tolva_bridge::{Allocator, JsResult};
use tolva_core::{JsValue, Realm};

use crate::symbol::{Signature, Symbol};

pub struct Library {
    alloc: Allocator,
    handle: libloading::Library,
}

impl Library {
    pub fn call(&self, symbol: &Symbol, args: &[JsValue]) -> JsResult<JsValue> {
        let signature: &Signature = symbol.signature();
        // C keeps the arguments for the length of the call, aligned as their types need.
        let mut frame = self.alloc.zeroed_aligned(signature.frame_size(), signature.align())?;
${FFI_ARGUMENTS}        let returned = unsafe { symbol.invoke(&self.handle, &frame)? };
        signature.read_return(returned)
    }
}
`;

/** What a module's crate holds until it is ported: a forward to its Zig source. */
function zigForward(module: DemoPortModule): string {
	return `//! ${module.title}, forwarded to ${demoPortZigPath(module)} until it is ported.
tolva_bridge::zig_module!(${module.name});
`;
}

/**
 * The port of `module`: its crate's forward to Zig becomes the Rust a sub-Agent writes, of which
 * the demo keeps the start.
 */
export function demoPortWrite(module: DemoPortModule): DemoEdit {
	let replace = rustStart(module);
	if (module.name === DEMO_FEATURED_MODULE) replace = BUFFER;
	else if (module.name === DEMO_SHARED_MODULE) replace = FFI;
	return {
		find: zigForward(module),
		lines: module.rustLines,
		path: demoPortRustPath(module),
		replace,
	};
}

/** The fix a sub-Agent makes after each run that still fails, in order. */
export function demoPortFixes(module: DemoPortModule): readonly DemoEdit[] {
	const path = demoPortRustPath(module);
	if (module.name === DEMO_FEATURED_MODULE) {
		return [
			{
				find: BUFFER_SUBARRAY,
				path,
				replace: `    /// As in Node, a range past the end stops at the end instead of throwing.
    pub fn subarray(&self, range: Range<usize>) -> &[u8] {
        let end = range.end.min(self.bytes.len());
        &self.bytes[range.start.min(end)..end]
    }

    pub fn to_string(&self, encoding: Encoding, range: Range<usize>) -> JsResult<JsValue> {
        let bytes = self.subarray(range);
`,
			},
		];
	}
	if (module.name === DEMO_SHARED_MODULE) {
		return [
			{
				find: FFI_ARGUMENTS,
				path,
				replace: `        signature.check_arity(args.len())?;\n${FFI_ARGUMENTS}`,
			},
		];
	}
	const fixes: DemoEdit[] = [
		{
			find: SCRATCH,
			path,
			replace: `        if input.is_empty() {\n            return Ok(JsValue::undefined());\n        }\n${SCRATCH}`,
		},
		{
			find: FINISH,
			path,
			replace: `        scratch.finish(input).map_err(|error| error.in_module("${module.name}"))\n`,
		},
	];
	return fixes.slice(0, module.failing.length);
}

function zigSource(module: DemoPortModule): string {
	return `//! ${module.title}.
const std = @import("std");
const bridge = @import("../bridge.zig");

pub const ${module.type} = struct {
    allocator: std.mem.Allocator,
    realm: *bridge.Realm,

    pub fn ${module.verb}(self: *${module.type}, input: []const u8) !bridge.JsValue {
        var scratch = try bridge.Scratch.init(self.allocator, input.len);
        defer scratch.deinit();
        return scratch.finish(self.realm, input);
    }
};
`;
}

function crateManifest(module: DemoPortModule): string {
	return `[package]
name = "${demoPortCrate(module)}"
version = "0.1.0"
edition = "2024"

[dependencies]
tolva-bridge = { path = "../bridge" }
tolva-core = { path = "../core" }
`;
}

/** Each module's Zig source, and the crate that forwards to it until the port. */
const PORT_FILES: Readonly<Record<string, string>> = Object.fromEntries(
	DEMO_PORT_MODULES.flatMap((module) => [
		[demoPortZigPath(module), zigSource(module)],
		[`crates/${module.name}/Cargo.toml`, crateManifest(module)],
		[demoPortRustPath(module), zigForward(module)],
	]),
);

/** The plan file a part's lead reads, one module to a line. */
export function demoPortPlan(part: DemoPortModule['part']): string {
	return `${DEMO_PORT_MODULES.filter((module) => module.part === part)
		.map((module) => module.name)
		.join('\n')}\n`;
}

const ALLOCATOR_ZEROED = `    pub fn zeroed(&self, len: usize) -> JsResult<Box<[u8]>> {
        let layout = Layout::array::<u8>(len).map_err(|_| JsError::out_of_memory())?;
`;

const ALLOCATOR = `//! The allocator Rust and Zig share while the runtime is ported: memory either side may free.
use std::alloc::Layout;

use crate::scratch::Scratch;
use crate::zig::ZigAllocator;
use crate::{JsError, JsResult};

#[derive(Clone)]
pub struct Allocator {
    zig: ZigAllocator,
}

impl Allocator {
${ALLOCATOR_ZEROED}        self.zig.alloc_zeroed(layout).ok_or_else(JsError::out_of_memory)
    }

    pub fn scratch(&self, len: usize) -> JsResult<Scratch> {
        Scratch::new(self.zeroed(len)?)
    }

    pub fn release(&self, bytes: Box<[u8]>) {
        self.zig.free(bytes);
    }
}
`;

/**
 * The change to the shared allocator the FFI module's sub-Agent asks for: memory aligned as a C
 * signature needs.
 */
export const ALIGNED_ALLOCATOR: DemoEdit = {
	find: ALLOCATOR_ZEROED,
	path: 'crates/bridge/src/alloc.rs',
	replace: `    pub fn zeroed(&self, len: usize) -> JsResult<Box<[u8]>> {
        self.zeroed_aligned(len, 1)
    }

    /// Memory C code may hold while a call runs, aligned as the caller asks.
    pub fn zeroed_aligned(&self, len: usize, align: usize) -> JsResult<Box<[u8]>> {
        let layout = Layout::from_size_align(len, align).map_err(|_| JsError::out_of_memory())?;
`,
};

/** Tolva, the made-up JavaScript runtime in Zig the story ports to Rust. */
export const TOLVA: DemoRepositorySeed = {
	commits: [
		{ hash: 'c8e41b0', subject: 'Add a Rust workspace with a bridge to Zig' },
		{ hash: '5a92d17', subject: 'Run the JS test suite against any build' },
		{ hash: 'e07a3c2', subject: 'Release 0.14.2' },
		{ hash: 'b18f6d9', subject: 'Cache resolved module paths' },
	],
	files: new Map(
		Object.entries({
			...PORT_FILES,
			'.gitignore': 'zig-out\n.zig-cache\ntarget\n',
			'README.md': `# tolva

A JavaScript runtime written in Zig: Node-compatible APIs, a bundler, a package installer and a
test runner in one binary.

## Build and test

\`\`\`sh
zig build -Doptimize=ReleaseFast
./zig-out/bin/tolva test test/js
\`\`\`

The Rust workspace builds beside the Zig one: \`crates/bridge\` lets a module in either language
call the other while modules move to Rust, and each module's crate forwards to its Zig source until
it is ported.
`,
			'build.zig': `const std = @import("std");

pub fn build(b: *std.Build) void {
    const target = b.standardTargetOptions(.{});
    const optimize = b.standardOptimizeOption(.{});
    const exe = b.addExecutable(.{
        .name = "tolva",
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/main.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    b.installArtifact(exe);
}
`,
			'Cargo.toml': `[package]
name = "tolva"
version = "0.14.2"
edition = "2024"

[workspace]
members = ["crates/*"]

[dependencies]
tolva-bridge = { path = "crates/bridge" }
tolva-core = { path = "crates/core" }
`,
			'crates/bridge/Cargo.toml': `[package]
name = "tolva-bridge"
version = "0.1.0"
edition = "2024"

[dependencies]
tolva-core = { path = "../core" }
`,
			'crates/bridge/src/alloc.rs': ALLOCATOR,
			'crates/bridge/src/lib.rs': `//! Calls between the Rust and Zig halves of the runtime while it is ported.
mod alloc;
mod scratch;
mod zig;

pub use alloc::Allocator;
pub use tolva_core::{JsError, JsResult};
`,
			'crates/core/Cargo.toml': `[package]
name = "tolva-core"
version = "0.1.0"
edition = "2024"
`,
			'crates/core/src/lib.rs': `//! Values, errors and realms every module of the runtime shares.
mod error;
mod realm;
mod value;

pub use error::{JsError, JsResult};
pub use realm::Realm;
pub use value::JsValue;
`,
			'bacon.toml': `# \`bacon release\` builds on every change; \`bacon suite\` and \`bacon bench\` run
# the JS suite and the benchmarks on every release binary it makes.

[jobs.release]
command = ["cargo", "build", "--release"]
need_stdout = false

[jobs.suite]
command = ["sh", "-c", "./target/release/tolva test test/js"]
need_stdout = true
default_watch = false
watch = ["target/release/tolva"]
apply_gitignore = false

[jobs.bench]
command = ["./bench/compare.sh"]
need_stdout = true
default_watch = false
watch = ["target/release/tolva"]
apply_gitignore = false
`,
			'bench/compare.sh': `#!/bin/sh
# Times each benchmark on the Zig build and on the Rust build, and prints them side by side.
set -eu
`,
			'scripts/modules.sh': `#!/bin/sh
# Lists the runtime's modules with their lines of Zig; --split n --out dir writes them in n parts.
set -eu
`,
			'src/main.zig': `const std = @import("std");
const cli = @import("cli/args.zig");

pub fn main() !void {
    var gpa: std.heap.DebugAllocator(.{}) = .init;
    defer _ = gpa.deinit();
    try cli.run(gpa.allocator());
}
`,
		}),
	),
};
