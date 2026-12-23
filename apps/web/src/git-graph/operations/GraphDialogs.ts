import type { GraphDialog, GraphDialogBlock, GraphDialogContent } from './types/graph-dialog';

/** What a dialog asks: what it says for some choices, and the choices it starts with. */
export interface GraphQuestion<Choices extends object, Other extends string = never> {
	readonly choices: Choices;
	/** What it says now; or, as text, why it no longer applies. */
	readonly describe: (
		choices: Choices,
		change: (changed: Partial<Choices>) => void,
	) => GraphDialogContent<Other> | string;
}

export interface GraphAnswer<Choices extends object, Other extends string = never> {
	readonly button: Other | 'primary';
	readonly choices: Choices;
}

interface OpenDialog {
	readonly cancel: () => void;
	readonly describe: () => void;
}

/** The first part of a dialog in the way of its answer. */
function unanswered(blocks: readonly GraphDialogBlock[]): string | null {
	const block = blocks.find((each) => {
		if (each.kind === 'text') return each.problem !== undefined || each.missing !== undefined;
		return each.kind === 'plan' && each.rows.some(({ problem }) => problem !== null);
	});
	return block?.id ?? null;
}

/**
 * The one dialog a graph shows at a time. It says what is so now: each choice made in it, and each
 * change of what it is about, has it described again.
 */
export class GraphDialogs {
	readonly #listeners = new Set<() => void>();
	#count = 0;
	#open: OpenDialog | null = null;
	#shown: GraphDialog | null = null;

	public readonly state = (): GraphDialog | null => this.#shown;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/** Opens a dialog in place of the one before, and gives its answer; null once it is cancelled. */
	public ask<Choices extends object, Other extends string = never>(
		{ choices: first, describe }: GraphQuestion<Choices, Other>,
		signal: AbortSignal,
	): Promise<GraphAnswer<Choices, Other> | null> {
		this.#open?.cancel();
		if (signal.aborted) return Promise.resolve(null);
		return new Promise((resolve) => {
			this.#count += 1;
			const id = this.#count;
			let choices = first;
			let last: GraphDialogContent<Other> | null = null;
			const finish = (answer: GraphAnswer<Choices, Other> | null): void => {
				if (this.#open !== open) return;
				signal.removeEventListener('abort', cancel);
				this.#open = null;
				this.#show(null);
				resolve(answer);
			};
			const cancel = (): void => finish(null);
			const answer = (button: Other | 'primary') => () => {
				finish({ button, choices });
				return null;
			};
			const change = (changed: Partial<Choices>): void => {
				choices = { ...choices, ...changed };
				open.describe();
			};
			const show = (content: GraphDialogContent<Other>, gone: string | null): void => {
				const { command, others = [], primary, summary, title } = content;
				const blocks: readonly GraphDialogBlock[] =
					gone === null
						? content.blocks
						: [...content.blocks, { id: 'gone', kind: 'note', text: gone, tone: 'warning' }];
				this.#show({
					blocks,
					cancel,
					command,
					id,
					others: others.map(({ destructive = false, disabled = false, id: button, label }) => ({
						destructive,
						disabled: disabled || gone !== null,
						id: button,
						label,
						run: answer(button),
					})),
					primary: {
						destructive: primary.destructive === true,
						disabled: primary.disabled === true || gone !== null,
						id: 'primary',
						label: primary.label,
						// Only this answer needs what the dialog's parts ask for.
						run: () => unanswered(blocks) ?? answer(primary.id ?? 'primary')(),
					},
					summary,
					title,
				});
			};
			const open: OpenDialog = {
				cancel,
				describe: () => {
					if (this.#open !== open) return;
					const content = describe(choices, change);
					if (typeof content !== 'string') {
						last = content;
						show(content, null);
					} else if (last === null) {
						cancel();
					} else {
						show(last, content);
					}
				},
			};
			this.#open = open;
			signal.addEventListener('abort', cancel);
			open.describe();
		});
	}

	/** Describes the open dialog again, once something it speaks of may have changed. */
	public update(): void {
		this.#open?.describe();
	}

	public dispose(): void {
		this.#open?.cancel();
		this.#listeners.clear();
	}

	#show(dialog: GraphDialog | null): void {
		this.#shown = dialog;
		for (const listener of this.#listeners) listener();
	}
}
