import { createHash } from 'node:crypto';
import { chmod, lstat, mkdir, open, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';

/** How long a claim stays: far longer than any two Clients take to raise one Agent state. */
const KEPT_MILLISECONDS = 24 * 60 * 60 * 1000;
/** How often Main removes the claims older than {@link KEPT_MILLISECONDS}. */
const PRUNE_EVERY_MILLISECONDS = 60 * 60 * 1000;

/**
 * `internal/notified/`, where every Client of the data root claims an Agent state before it raises
 * a notification about it, so that one Client of this computer raises each state: the one whose
 * claim creates the state's file. A claim is named by the first 32 lowercase hexadecimal digits of
 * the SHA-256 of the state's name, as `claim_notification` in `orchbee-local-runtime` names the
 * TUI's, so a window and a TUI claim one state under one name. A claim that cannot be made counts
 * as won, since a second notification costs less than a missing one.
 */
export class DesktopNotificationClaims {
	readonly #directory: string;
	readonly #now: () => number;
	#prunedAt: number | undefined;

	constructor(directory: string, now: () => number = Date.now) {
		this.#directory = path.resolve(directory);
		this.#now = now;
	}

	/** Whether the window raises the notification about `event`: false only when another Client claimed it first. */
	async claim(event: string): Promise<boolean> {
		const name = createHash('sha256').update(event, 'utf8').digest('hex').slice(0, 32);
		let won = true;
		try {
			const created = await mkdir(this.#directory, { mode: 0o700, recursive: true });
			if (created !== undefined && process.platform !== 'win32') {
				await chmod(this.#directory, 0o700);
			}
			const claim = await open(path.join(this.#directory, name), 'wx', 0o600);
			await claim.close();
		} catch (error: unknown) {
			won = !(error instanceof Error && 'code' in error && error.code === 'EEXIST');
		}
		void this.#prune();
		return won;
	}

	/** Removes the claims older than a day, at most once an hour; one that cannot go stays. */
	async #prune(): Promise<void> {
		const now = this.#now();
		if (this.#prunedAt !== undefined && now - this.#prunedAt < PRUNE_EVERY_MILLISECONDS) return;
		this.#prunedAt = now;
		let names: string[];
		try {
			names = await readdir(this.#directory);
		} catch {
			return;
		}
		await Promise.all(
			names.map(async (name) => {
				const claim = path.join(this.#directory, name);
				try {
					const status = await lstat(claim);
					if (status.isFile() && now - status.mtimeMs > KEPT_MILLISECONDS) await unlink(claim);
				} catch {
					// A claim another process removed or holds stays for a later pass.
				}
			}),
		);
	}
}
