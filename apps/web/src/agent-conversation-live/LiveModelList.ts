import type {
	ConversationControlList,
	ConversationControlOption,
} from '../agent-conversation-model';
import type {
	LiveActResult,
	LiveInterfaceAct,
	LiveInterfaceModels,
	LiveInterfaceReading,
	LiveInterfaceRefusal,
} from './agent-conversation-live-contract';
import { LiveWaits } from './LiveWaits';

/** How long the Session's reading may lag behind a list that opened. */
const OPENS_MS = 3_000;
/** How long the Session's reading may lag behind the list closing, or the model a choice ended on. */
const SETTLES_MS = 1_000;

const DONE: LiveActResult = { kind: 'done' };

/** What an option of the list is: a model, or an effort of the model the Agent answers with. */
const MODEL = 'model:';
const EFFORT = 'effort:';

/** A model of the list, at one of its efforts or at the one the list puts it at. */
interface Choice {
	readonly label: string;
	readonly effort: string | null;
}

function refused(reason: LiveInterfaceRefusal): LiveActResult {
	return { kind: 'refused', reason };
}

/** The list was to be closed again before it opened. */
const CALLED_OFF = refused('state-changed');

/** A model and its effort as Antigravity CLI's screen names the two together. */
function named(label: string, effort: string): string {
	return `${label} · ${effort}`;
}

function option(
	id: string,
	original: string,
	description: string | null,
): ConversationControlOption {
	return { danger: false, description, fromNextMessage: false, id, original, unavailable: null };
}

/**
 * Antigravity CLI's own list of its models, which the person chooses from in the conversation's menu:
 * the list opens in the terminal with the menu and closes with it. While it is open it takes every
 * key, so whatever else the person does on the Agent's screen goes through `act`, which closes it
 * first, wherever it was opened.
 */
export class LiveModelList {
	readonly #act: LiveInterfaceAct;
	readonly #changed: () => void;
	/** How many closings and choices the person asked for are under way or wait. */
	#closing = 0;
	#disposed = false;
	/** What the list's next keys wait for: those before them, its own and others'. */
	#last: Promise<unknown> = Promise.resolve();
	/** The model the Agent's screen names, with its effort where it has one. */
	#model: string | null = null;
	/** The list as last read; null while it is closed. */
	#models: LiveInterfaceModels | null = null;
	/** Whether the list is open, or about to be, for this conversation's menu. */
	#ours = false;
	readonly #waits = new LiveWaits();
	/** How many of the list's own intents are under way or wait. */
	#working = 0;

	constructor(act: LiveInterfaceAct, changed: () => void) {
		this.#act = act;
		this.#changed = changed;
	}

	/** Does what else the person asks on the Agent's screen, its list of models closed first. */
	readonly act: LiveInterfaceAct = async (intent) => {
		if (this.#models !== null || this.#working > 0) {
			const closed = await this.close();
			if (closed.kind === 'refused') return closed;
		}
		const acting = this.#act(intent);
		this.#last = Promise.allSettled([this.#last, acting]);
		return acting;
	};

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		// A screen that cannot be read for a moment leaves the list as it was.
		if (reading.kind === 'pending' || reading.kind === 'unknown') return;
		const main =
			reading.kind === 'read' && reading.surface.kind === 'main' ? reading.surface : null;
		const models = main?.models ?? null;
		const before = this.#models;
		this.#models = models;
		if (main !== null && (main.model !== null || models === null)) this.#model = main.model;
		if (before !== null && models === null) this.#ours = false;
		this.#waits.look();
	}

	/**
	 * The list as the model's menu shows it: closed from the moment the person asked for that, so that a
	 * menu opened again meanwhile waits for a list of its own.
	 */
	shown(): ConversationControlList | 'closed' {
		const models = this.#models;
		if (models === null || this.#closing > 0) return 'closed';
		const current = models.choices.find((choice) => choice.current);
		return {
			current: current === undefined ? null : MODEL + current.label,
			efforts: this.#efforts(models),
			more: models.more,
			openedElsewhere: !this.#ours,
			options: models.choices.map(({ description, label }) =>
				option(MODEL + label, label, description),
			),
			writesAgentConfig: models.writesSettings,
		};
	}

	/** The model the open list says the Agent answers with; null where it shows none. */
	current(): string | null {
		return this.#models?.choices.find((choice) => choice.current)?.label ?? null;
	}

	/** Opens the list for this conversation's menu, done once a reading shows it. */
	open(): Promise<LiveActResult> {
		return this.#next(async () => {
			if (this.#closing > 0) return CALLED_OFF;
			this.#ours = true;
			if (this.#models !== null) {
				this.#changed();
				return DONE;
			}
			const outcome = await this.#act({ kind: 'open-models' });
			if (outcome.kind === 'refused') {
				this.#ours = this.#models !== null;
				return this.#ours ? DONE : outcome;
			}
			const shows = await this.#waits.until(() => this.#models !== null, OPENS_MS);
			if (!shows) return refused('unknown-screen');
			return this.#closing > 0 ? CALLED_OFF : DONE;
		});
	}

	/** Closes the list as it is, wherever it was opened; done at once where none is open. */
	close(): Promise<LiveActResult> {
		return this.#ending(() => this.#close());
	}

	/** Chooses an option of the list the person sees, done once the Agent's screen names it. */
	choose(optionId: string): Promise<LiveActResult> {
		const wanted = this.#wanted(optionId);
		if (wanted === null) return Promise.resolve(refused('state-changed'));
		return this.#ending(async () => {
			const outcome = await this.#act({ kind: 'choose-model', ...wanted });
			if (outcome.kind !== 'refused') {
				const shows = await this.#waits.until(() => this.#answersWith(wanted), SETTLES_MS);
				if (shows || outcome.kind === 'confirmed') return DONE;
			}
			// The menu went with the choice, so a list left open would show nowhere but the terminal.
			await this.#close();
			return outcome.kind === 'refused' ? outcome : refused('no-effect');
		});
	}

	/** Leaves the list to the person, who goes on choosing in it where the Agent draws it. */
	leave(): void {
		this.#ours = false;
	}

	/** Closes a list that only this conversation's menu showed, or was about to show. */
	dispose(): void {
		this.#waits.end();
		if (this.#ours || this.#working > 0) this.close().catch(() => undefined);
		this.#disposed = true;
	}

	/** Runs \`work\` once the keys before it are in. */
	#next(work: () => Promise<LiveActResult>): Promise<LiveActResult> {
		if (this.#disposed) return Promise.resolve(DONE);
		this.#working += 1;
		const result = this.#last.then(work).finally(() => {
			this.#working -= 1;
		});
		this.#last = result.catch(() => undefined);
		return result;
	}

	/** Runs `work`, which ends with the list closed, as it shows from now on. */
	#ending(work: () => Promise<LiveActResult>): Promise<LiveActResult> {
		this.#closing += 1;
		this.#changed();
		return this.#next(work).finally(() => {
			this.#closing -= 1;
			this.#changed();
		});
	}

	async #close(): Promise<LiveActResult> {
		if (this.#models === null && !this.#ours) return DONE;
		const outcome = await this.#act({ kind: 'close-models' });
		// Once the Agent's screen showed it closed, or none open, the next reading says the same.
		if (outcome.kind === 'confirmed') this.#models = null;
		else if (outcome.kind === 'refused' && outcome.reason === 'state-changed') this.#models = null;
		else if (outcome.kind === 'unknown') {
			await this.#waits.until(() => this.#models === null, SETTLES_MS);
		}
		this.#ours = false;
		if (this.#models === null) return DONE;
		return outcome.kind === 'refused' ? outcome : refused('no-effect');
	}

	/** The efforts of the model the Agent answers with, which the list tells only while it is marked. */
	#efforts({ choices, effort, efforts }: LiveInterfaceModels): ConversationControlList['efforts'] {
		const label = choices.find((choice) => choice.current && choice.marked)?.label;
		if (label === undefined || effort === null) return null;
		const at = efforts.find((one) => named(label, one) === this.#model) ?? effort;
		return {
			current: EFFORT + at,
			options: efforts.map((one) => option(EFFORT + one, one, null)),
		};
	}

	/** What the list the person sees calls the option; null where it no longer shows it. */
	#wanted(optionId: string): Choice | null {
		const models = this.#models;
		if (models === null) return null;
		const label = models.choices.find((choice) => MODEL + choice.label === optionId)?.label;
		if (label !== undefined) return { effort: null, label };
		const current = this.current();
		const effort = models.efforts.find((one) => EFFORT + one === optionId);
		return current === null || effort === undefined ? null : { effort, label: current };
	}

	/** Whether the Agent's screen, its list closed, names the model at the effort. */
	#answersWith({ effort, label }: Choice): boolean {
		const model = this.#model;
		if (this.#models !== null || model === null) return false;
		if (effort !== null) return model === named(label, effort);
		return model === label || model.startsWith(named(label, ''));
	}
}
