import type { AgentConversationSource } from '../agent-conversation-model';

/**
 * What a picked file is to the reader: a conversation's transcript, whose Agent the path names or
 * its first line tells, or an index an Agent keeps of its conversations' titles and folders.
 */
export type TranscriptFileRole =
	| { readonly kind: 'antigravity-history' }
	| { readonly conversationId: string; readonly kind: 'antigravity-title' }
	| { readonly kind: 'codex-index' }
	| {
			readonly conversationId: string | null;
			readonly kind: 'transcript';
			/** Null where only the file's first line can tell. */
			readonly source: AgentConversationSource | null;
			/** Whether the path says that an Agent's subagent wrote it. */
			readonly subagent: boolean;
	  };

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/u;
const ANTIGRAVITY_LOGS = '/.system_generated/logs/';
const ANTIGRAVITY_FULL = 'transcript_full.jsonl';
const ANTIGRAVITY_SHORT = 'transcript.jsonl';
/** The suffix Codex adds to the name of a record it compressed. */
const COMPRESSED_SUFFIX = '.zst';

function segmentsOf(path: string): string[] {
	return path.split(/[\\/]/u).filter((segment) => segment !== '');
}

/** The folder of an Antigravity conversation's logs, where the path is one; null otherwise. */
function antigravityLogs(path: string): string | null {
	const index = path.lastIndexOf(ANTIGRAVITY_LOGS);
	return index < 0 ? null : path.slice(0, index);
}

function roleOf(path: string, fullLogs: ReadonlySet<string>): TranscriptFileRole | null {
	const segments = segmentsOf(path);
	const fileName = segments.at(-1) ?? '';
	const parent = segments.at(-2) ?? '';
	if (fileName === 'session_index.jsonl') return { kind: 'codex-index' };
	if (fileName === 'history.jsonl') {
		return parent === 'antigravity-cli' ? { kind: 'antigravity-history' } : null;
	}
	if (parent === 'annotations' && fileName.endsWith('.pbtxt')) {
		return { conversationId: fileName.slice(0, -'.pbtxt'.length), kind: 'antigravity-title' };
	}
	// A compressed record is what the name it has without the suffix says.
	const name = fileName.endsWith(COMPRESSED_SUFFIX)
		? fileName.slice(0, -COMPRESSED_SUFFIX.length)
		: fileName;
	if (!name.endsWith('.jsonl')) return null;
	const logs = antigravityLogs(path.replaceAll('\\', '/'));
	if (logs !== null) {
		if (segments.includes('chunks')) return null;
		if (name !== ANTIGRAVITY_FULL && name !== ANTIGRAVITY_SHORT) return null;
		if (name === ANTIGRAVITY_SHORT && fullLogs.has(logs)) return null;
		const conversationId = segmentsOf(logs).at(-1) ?? null;
		return { conversationId, kind: 'transcript', source: 'antigravity', subagent: false };
	}
	if (name === ANTIGRAVITY_FULL) {
		return { conversationId: null, kind: 'transcript', source: 'antigravity', subagent: false };
	}
	if (name.startsWith('rollout-')) {
		const conversationId = UUID.exec(name)?.[0] ?? null;
		return { conversationId, kind: 'transcript', source: 'codex', subagent: false };
	}
	if (parent === 'subagents' && name.startsWith('agent-')) {
		const conversationId = name.slice('agent-'.length, -'.jsonl'.length);
		return { conversationId, kind: 'transcript', source: 'claude-code', subagent: true };
	}
	const conversationId = UUID.exec(name)?.[0] ?? null;
	const projects = segments.at(-3) === 'projects';
	return {
		conversationId,
		kind: 'transcript',
		source: projects && conversationId !== null ? 'claude-code' : null,
		subagent: false,
	};
}

/**
 * What each picked file is, by its path in the folder the person picked: a transcript of Claude
 * Code, Codex or Antigravity, plain or as Codex compresses older ones, or one of their indexes; null
 * for a file the reader has no use for. Antigravity keeps a short transcript beside the full one,
 * which is read only where the full one is missing.
 */
export function transcriptFileRoles(paths: readonly string[]): (TranscriptFileRole | null)[] {
	const fullLogs = new Set<string>();
	for (const path of paths) {
		const normal = path.replaceAll('\\', '/');
		if (!normal.endsWith(`${ANTIGRAVITY_LOGS}${ANTIGRAVITY_FULL}`)) continue;
		const logs = antigravityLogs(normal);
		if (logs !== null) fullLogs.add(logs);
	}
	return paths.map((path) => roleOf(path, fullLogs));
}
