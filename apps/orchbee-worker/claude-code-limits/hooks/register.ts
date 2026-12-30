import type { Register } from 'claude-code';

/** How long an answer waits for the file at most, in milliseconds. */
const PATIENCE = 1000;

/**
 * Names the file of one configuration folder and one model, so that two folders never write the same
 * one, and neither do two conversations with different models.
 */
async function fileName(home = '', model = ''): Promise<string> {
	const named = new TextEncoder().encode(`${home}\n${model}`);
	const digest = await crypto.subtle.digest('SHA-256', named);
	const bytes = new Uint8Array(digest, 0, 8);
	const name = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
	return `claude-code-${name}.json`;
}

/**
 * Hands over what Claude Code was told of the plan's limits with its last answer: the numbers, when
 * that was, the configuration folder and the conversation, which say whose they are, and the model in
 * use, which may have a limit of its own that no answer tells. The file lies in the folder `told`
 * beside this plugin, on this machine, for Orchbee to read.
 */
export const register: Register = (on) => {
	on('session.measure', async ($, e, next) => {
		const handOver = async () => {
			// Without a new answer these are the numbers of an earlier one.
			const isNew = e.changed.includes('rateLimits') || e.changed.includes('cost');
			if (!isNew || e.rateLimits.length === 0) return;
			const home = await $.env.get('CLAUDE_CONFIG_DIR');
			let model: string | undefined;
			try {
				model = await $.session.model();
			} catch {
				// The numbers count without it.
			}
			const told = {
				at: await $.clock.now(),
				home,
				model,
				session: await $.session.id(),
				limits: e.rateLimits.map(({ kind, percentUsed, resetsAt }) => ({
					kind,
					percentUsed,
					resetsAt,
				})),
			};
			const folder = $.plugin.root.replace(/[\\/][^\\/]*[\\/]?$/, '');
			await $.fs.write(`${folder}/told/${await fileName(home, model)}`, JSON.stringify(told));
		};
		// The session goes on as it would without this, whatever happens to the file.
		const ended = new AbortController();
		const patience = $.clock.sleep(PATIENCE, { signal: ended.signal });
		await Promise.race([handOver(), patience]).catch(() => undefined);
		ended.abort();
		return next(e);
	});
};
