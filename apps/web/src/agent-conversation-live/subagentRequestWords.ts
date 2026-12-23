import type { LiveInterfaceSubagentRequest } from './live-interface-contract';

/**
 * What a subagent asks to use its tool on, as a command or the path of a file. Antigravity CLI draws a
 * call by the tool's name with what it takes in brackets, or, since 1.6, as the bare command and as
 * `Read: ` or `Write: ` before a file.
 */
export function subagentRequestWords({ call, tool }: LiveInterfaceSubagentRequest): {
	readonly command: string;
	readonly path: string;
} {
	const named = call.startsWith(`${tool}(`) && call.endsWith(')');
	const command = named ? call.slice(tool.length + 1, -1) : call;
	return { command, path: command.replace(/^(?:Read|Write): /u, '') };
}
