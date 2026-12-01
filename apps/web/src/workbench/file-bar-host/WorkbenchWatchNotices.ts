import { fileBarMessages, type IntlShape } from '@orchbee/i18n';

import type {
	FilePathRules,
	FileRecordStorage,
	FileRootEvent,
	FileWatchState,
	FileWorkspaceSession,
} from '../../file-session';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import { readWatchLimitIgnored, writeWatchLimitIgnored } from './watch-limits-storage';

/** What a person is told of: some files are not watched, or none is. */
type WorkbenchWatchLoss = Exclude<FileWatchState, 'full'>;

/** The loss each Workspace's person answered in the window's run, which outlives their sessions. */
export type WorkbenchWatchAnswers = Map<string, WorkbenchWatchLoss>;

interface WorkbenchWatchNoticesOptions {
	readonly answers: WorkbenchWatchAnswers;
	/** The window's current locale, read each time a notice shows. */
	readonly intl: () => IntlShape;
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	readonly session: FileWorkspaceSession;
	/** Where Don't Show Again is kept; without it the answer lasts for the run. */
	readonly storage: FileRecordStorage | undefined;
}

/**
 * Warns when one session's files are not all watched for changes, as VS Code's workspace watcher does:
 * that the limit on watches was reached, which Linux alone has, and that watching stopped. A Workspace
 * is warned once of each in the window's run, until Reload, which watches again, or until what stopped
 * watches again by itself. Don't Show Again ends the limit's warning for the Workspace on this device.
 * A warning goes once what it tells of ends, and with the session, whose next one warns again.
 */
export class WorkbenchWatchNotices {
	/** Ends the warning and the request once the notices end. */
	readonly #abort = new AbortController();
	readonly #answers: WorkbenchWatchAnswers;
	/** The warning that shows. */
	#card: { readonly loss: WorkbenchWatchLoss; readonly withdrawal: AbortController } | null = null;
	readonly #intl: () => IntlShape;
	readonly #notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	#os: FilePathRules['os'] | null = null;
	readonly #session: FileWorkspaceSession;
	readonly #storage: FileRecordStorage | undefined;
	readonly #unsubscribe: () => void;
	#watch: FileWatchState = 'full';

	constructor({ answers, intl, notifications, session, storage }: WorkbenchWatchNoticesOptions) {
		this.#answers = answers;
		this.#intl = intl;
		this.#notifications = notifications;
		this.#session = session;
		this.#storage = storage;
		this.#unsubscribe = session.subscribe((event) => this.#follow(event));
	}

	dispose(): void {
		if (this.#abort.signal.aborted) return;
		this.#abort.abort();
		this.#unsubscribe();
	}

	#follow(event: FileRootEvent): void {
		switch (event.kind) {
			case 'gap':
				// The snapshot that follows says how the files are watched.
				return;
			case 'snapshot':
				this.#os = event.rules.os;
				this.#watch = 'full';
				break;
			case 'update':
				if (event.watch === null) return;
				this.#watch = event.watch;
				break;
		}
		// A snapshot of files that are not all watched says so right after, so the two count as one.
		queueMicrotask(() => this.#review());
	}

	#review(): void {
		if (this.#abort.signal.aborted) return;
		const watch = this.#watch;
		if (this.#card?.loss === watch) return;
		this.#card?.withdrawal.abort();
		this.#card = null;
		const { workspaceId } = this.#session;
		const answered = this.#answers.get(workspaceId);
		if (watch === 'full') {
			if (answered === 'stopped') this.#answers.delete(workspaceId);
			return;
		}
		if (answered === watch) return;
		if (watch === 'degraded') {
			// Elsewhere no limit of the system leaves a folder out.
			if (this.#os !== 'linux' || readWatchLimitIgnored(this.#storage, workspaceId)) return;
		}
		void this.#warn(watch);
	}

	async #warn(loss: WorkbenchWatchLoss): Promise<void> {
		const { formatMessage } = this.#intl();
		const reload = formatMessage(fileBarMessages.watchReload);
		const withdrawal = new AbortController();
		const signal = AbortSignal.any([this.#abort.signal, withdrawal.signal]);
		this.#card = { loss, withdrawal };
		const outcome = await this.#notifications.notify({
			buttons:
				loss === 'degraded'
					? [reload, formatMessage(fileBarMessages.watchDontShowAgain)]
					: [reload],
			message: formatMessage(
				loss === 'degraded' ? fileBarMessages.watchDegraded : fileBarMessages.watchStopped,
			),
			severity: 'warning',
			signal,
		});
		if (signal.aborted) return;
		this.#card = null;
		const { workspaceId } = this.#session;
		this.#answers.set(workspaceId, loss);
		if (outcome.kind === 'dismissed') return;
		if (outcome.index === 0) await this.#reload();
		else writeWatchLimitIgnored(this.#storage, workspaceId);
	}

	async #reload(): Promise<void> {
		this.#answers.delete(this.#session.workspaceId);
		const result = await this.#session.tree.rewatch(this.#abort.signal);
		// Nothing watches again, so the warning offers it once more.
		if (result.kind === 'error') this.#review();
	}
}
