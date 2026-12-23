import { gitGraphOperationsMessages, type IntlShape } from '@orchbee/i18n';

import type { GitMutation } from '../../file-session';
import type { SourceControlNotifications } from '../../source-control';
import type { ReadHistory } from '../model/shown-history';

/** How a change is taken back. */
export type GraphUndoStep =
	| {
			/** The stash with the uncommitted changes, which did not all fit on what the change left. */
			readonly aside: string | null;
			/** The full name of the branch that was changed. */
			readonly branch: string;
			readonly from: string;
			readonly kind: 'head';
			/** What becomes of the files: they stay where the change itself left them alone. */
			readonly mode: 'keep' | 'mixed' | 'soft';
			/** Where the change left the branch, which has to be there still. */
			readonly to: string;
	  }
	| { readonly kind: 'runs'; readonly mutations: readonly GitMutation[] };

interface OfferedUndo {
	readonly card: AbortController;
	/** Whether the graph has shown the branch where the change left it. */
	seen: boolean;
	readonly step: GraphUndoStep;
	readonly timer: ReturnType<typeof setTimeout>;
}

/** How long a change can be undone from its card, and how many such cards stay at a time. */
const CARD_MS = 60_000;
const CARDS = 3;

/**
 * The changes that can still be undone, each on a card that says what was done. A card goes when it
 * was not used for a while, when later ones take its place, and once the branch has moved on.
 */
export class GraphUndo {
	readonly #intl: () => IntlShape;
	readonly #notifications: SourceControlNotifications;
	readonly #offered = new Map<number, OfferedUndo>();
	readonly #undo: (change: number) => void;
	#count = 0;

	public constructor(
		intl: () => IntlShape,
		notifications: SourceControlNotifications,
		undo: (change: number) => void,
	) {
		this.#intl = intl;
		this.#notifications = notifications;
		this.#undo = undo;
	}

	/** Says what was done, with a button that takes it back and one for what else can be done now. */
	public offer(
		message: string,
		step: GraphUndoStep,
		other?: { readonly label: string; readonly run: () => void },
	): void {
		this.#count += 1;
		const change = this.#count;
		const card = new AbortController();
		const timer = setTimeout(() => this.#withdraw(change), CARD_MS);
		this.#offered.set(change, { card, seen: false, step, timer });
		const [oldest] = this.#offered.keys();
		if (this.#offered.size > CARDS && oldest !== undefined) this.#withdraw(oldest);
		void this.#notifications
			.notify({
				buttons: [
					this.#intl().formatMessage(gitGraphOperationsMessages.undoSubmit),
					...(other === undefined ? [] : [other.label]),
				],
				message,
				severity: other === undefined ? 'info' : 'warning',
				signal: card.signal,
			})
			.then((answer) => {
				if (answer.kind === 'chosen' && answer.index === 0) {
					this.#undo(change);
					return;
				}
				this.#withdraw(change);
				if (answer.kind === 'chosen') other?.run();
			});
	}

	/** How a change is undone, once; null for one that can no longer be. */
	public take(change: number): GraphUndoStep | null {
		const offered = this.#offered.get(change);
		this.#withdraw(change);
		return offered?.step ?? null;
	}

	/** Withdraws the cards of changes that something else followed, as the graph shows it now. */
	public watch({ graph }: ReadHistory): void {
		for (const [change, offered] of this.#offered) {
			const { step } = offered;
			if (step.kind !== 'head') continue;
			const there = graph.head.commit === step.to && graph.head.branch === step.branch;
			if (there) offered.seen = true;
			else if (offered.seen) this.#withdraw(change);
		}
	}

	public dispose(): void {
		for (const change of this.#offered.keys()) this.#withdraw(change);
	}

	#withdraw(change: number): void {
		const offered = this.#offered.get(change);
		if (offered === undefined) return;
		this.#offered.delete(change);
		clearTimeout(offered.timer);
		offered.card.abort();
	}
}
