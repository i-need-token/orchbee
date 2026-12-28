import type {
	ConversationControlList,
	ConversationControlOption,
} from '../agent-conversation-model';
import type { LiveActResult, LiveKnownModels } from './agent-conversation-live-contract';
import type {
	LiveInterfaceModels,
	LiveInterfaceReading,
	LiveInterfaceRefusal,
} from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import { LiveWaits } from './LiveWaits';
import { modelFamilies, type ModelFamily } from './modelFamilies';

/** How long the Session's reading may lag behind a list that opened. */
const OPENS_MS = 3_000;
/** How long the Session's reading may lag behind the list closing, or the model a choice ended on. */
const SETTLES_MS = 1_000;
/** How long after its menu went a list that was asked for is still closed once it opens. */
const LATE_MS = 15_000;

const DONE: LiveActResult = { kind: 'done' };

/** A model's efforts with the one it is at; null where it has none to choose from. */
type ModelEfforts = Exclude<ConversationControlList['efforts'], 'unread'>;

/**
 * What an option of the list is: a model, or an effort of the model the Agent answers with. An effort
 * that is a model of its own in the Agent's list goes by that.
 */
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
 * The option that stands for a family of models: the one the Agent answers with, or the one the
 * person gets by its name alone.
 */
function familyOption({ models, name }: ModelFamily): ConversationControlOption | null {
	const own =
		models.find(({ model }) => model.current) ??
		models.find(({ effort }) => effort === 'default') ??
		models.find(({ effort }) => effort === 'medium') ??
		models[0];
	return own === undefined ? null : option(MODEL + own.model.label, name, own.model.description);
}

/** The efforts of a family the Agent lists as a model each; null where there is no choice of them. */
function familyEfforts({ models }: ModelFamily): ModelEfforts {
	const current = models.find(({ model }) => model.current);
	return current === undefined || models.length < 2
		? null
		: {
				current: MODEL + current.model.label,
				options: models.map(({ effort, model }) => option(MODEL + model.label, effort, null)),
			};
}

/** Whether `model`, as the Agent's screen names it, is `label`, with an effort after it or without. */
function names(model: string, label: string): boolean {
	return model === label || model.startsWith(named(label, ''));
}

/**
 * Antigravity CLI's own list of its models, which the person chooses from in the conversation's menu:
 * the list opens on the Agent's screen with the menu and closes with it, or with whatever else the
 * person has Orchbee do there. The menu shows the list as the window last read it from the start, and
 * what is chosen there before the Agent's own is open waits for that.
 */
export class LiveModelList {
	readonly #changed: () => void;
	/** How many closings and choices the person asked for are under way or wait. */
	#closing = 0;
	#disposed = false;
	readonly #driver: LiveDriver;
	/** The list as the window last read it, here or in another conversation; null for never. */
	#known: LiveKnownModels | null;
	/** Until when a list that opens is one whose menu has gone; null while none is awaited so. */
	#lateUntil: number | null = null;
	/** What the list's next keys wait for: its own before them. */
	#last: Promise<unknown> = Promise.resolve();
	/** The model the Agent answers with, with its effort where it has one, as far as its screen told. */
	#model: string | null = null;
	/** The list as last read; null while it is closed. */
	#models: LiveInterfaceModels | null = null;
	/** Keeps the list as read last for every conversation of the window. */
	readonly #note: (known: LiveKnownModels) => void;
	/** Whether the list is open, or about to be, for this conversation's menu. */
	#ours = false;
	readonly #waits = new LiveWaits();
	/** How many of the list's own intents are under way or wait. */
	#working = 0;

	constructor(
		driver: LiveDriver,
		changed: () => void,
		{
			known,
			note,
		}: {
			readonly known: LiveKnownModels | null;
			readonly note: (known: LiveKnownModels) => void;
		},
	) {
		this.#changed = changed;
		this.#driver = driver;
		this.#known = known;
		this.#note = note;
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		// A screen that cannot be read for a moment leaves the list as it was.
		if (reading.kind === 'pending' || reading.kind === 'unknown') return;
		const main =
			reading.kind === 'read' && reading.surface.kind === 'main' ? reading.surface : null;
		const models = main?.models ?? null;
		const before = this.#models;
		this.#models = models;
		if (main !== null) this.#model = main.model;
		if (models !== null) this.#keep(models);
		if (before !== null && models === null) this.#ours = false;
		this.#waits.look();
		if (models === null || this.#lateUntil === null) return;
		if (Date.now() < this.#lateUntil) this.close().catch(() => undefined);
		this.#lateUntil = null;
	}

	/**
	 * The list as the model's menu shows it: the Agent's own while it is open, and as the window last
	 * read it while it is not, which it counts as from the moment the person asked for that, so that a
	 * menu opened again meanwhile waits for a list of its own. `closed` where no list was ever read.
	 */
	shown(): ConversationControlList | 'closed' {
		const open = this.#models !== null && this.#closing === 0;
		const models = this.#listing();
		if (models === null) return 'closed';
		const current = models.choices.find((choice) => choice.current);
		const families = modelFamilies(models.choices);
		const family = families.find((one) => one.models.some(({ model }) => model.current));
		const efforts = this.#efforts(models) ?? (family === undefined ? null : familyEfforts(family));
		// Beside a model's name the Agent's screen shows only an effort, which the list told none of.
		const unread =
			!open && efforts === null && current !== undefined && current.label !== this.#model;
		return {
			current: current === undefined ? null : MODEL + current.label,
			efforts: unread ? 'unread' : efforts,
			more: models.more,
			open,
			options: families.map(familyOption).filter((one) => one !== null),
			writesAgentConfig: models.writesSettings,
		};
	}

	/** Opens the list for this conversation's menu, done once a reading shows it. */
	open(): Promise<LiveActResult> {
		return this.#next(async () => {
			if (this.#closing > 0) return CALLED_OFF;
			this.#lateUntil = null;
			this.#ours = true;
			if (this.#models !== null) {
				this.#changed();
				return DONE;
			}
			const outcome = await this.#driver.act({ kind: 'open-models' });
			if (outcome.kind === 'refused') {
				this.#ours = this.#models !== null;
				return this.#ours ? DONE : outcome;
			}
			const shows = await this.#waits.until(() => this.#models !== null, OPENS_MS);
			if (!shows) return refused('unknown-screen');
			return this.#closing > 0 ? CALLED_OFF : DONE;
		});
	}

	/** Closes the list as it is; done at once where none is open. */
	close(): Promise<LiveActResult> {
		return this.#ending(() => this.#close());
	}

	/** Settles once the list closed, while that is under way; null while it is not. */
	closing(): Promise<unknown> | null {
		return this.#closing > 0 ? this.#last : null;
	}

	/**
	 * Chooses an option of the list the person sees, done once the Agent's screen names it. Where the
	 * Agent's own list is not open yet it opens first.
	 */
	choose(optionId: string): Promise<LiveActResult> {
		const wanted = this.#wanted(optionId);
		if (wanted === null) return Promise.resolve(refused('state-changed'));
		return this.#ending(async () => {
			const refusal = await this.#reach(wanted);
			if (refusal !== null) return refusal;
			const outcome = await this.#driver.act({ kind: 'choose-model', ...wanted });
			if (outcome.kind !== 'refused') {
				const shows = await this.#waits.until(() => this.#answersWith(wanted), SETTLES_MS);
				if (shows || outcome.kind === 'confirmed') return DONE;
			}
			// The menu went with the choice, so a list left open would show nowhere.
			await this.#close();
			return outcome.kind === 'refused' ? outcome : refused('no-effect');
		});
	}

	/** Closes a list that only this conversation's menu showed, or was about to show. */
	dispose(): void {
		this.#waits.end();
		if (this.#ours || this.#working > 0) this.close().catch(() => undefined);
		this.#disposed = true;
	}

	/** Runs `work` once the keys before it are in. */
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

	/** Has the Agent's own list open with `wanted` in it; null once it is, else why it cannot be. */
	async #reach({ label }: Choice): Promise<LiveActResult | null> {
		if (this.#models === null) {
			this.#lateUntil = null;
			this.#ours = true;
			const outcome = await this.#driver.act({ kind: 'open-models' });
			if (outcome.kind === 'refused' && this.#models === null) {
				this.#ours = false;
				return outcome;
			}
			const shows = await this.#waits.until(() => this.#models !== null, OPENS_MS);
			if (!shows) {
				await this.#close();
				return refused('unknown-screen');
			}
		}
		if (this.#models?.choices.some((choice) => choice.label === label) === true) return null;
		await this.#close();
		return refused('state-changed');
	}

	async #close(): Promise<LiveActResult> {
		if (this.#models === null && !this.#ours) return DONE;
		const awaited = this.#models === null;
		const outcome = await this.#driver.act({ kind: 'close-models' });
		// Once the Agent's screen showed it closed, or none open, the next reading says the same.
		if (outcome.kind === 'confirmed') this.#models = null;
		else if (outcome.kind === 'refused' && outcome.reason === 'state-changed') {
			this.#models = null;
			// An Agent that is slow to take the command still opens it.
			if (awaited) this.#lateUntil = Date.now() + LATE_MS;
		} else if (outcome.kind === 'unknown') {
			await this.#waits.until(() => this.#models === null, SETTLES_MS);
		}
		this.#ours = false;
		if (this.#models === null) return DONE;
		return outcome.kind === 'refused' ? outcome : refused('no-effect');
	}

	/** Keeps `models` for the next menu, with the efforts of the model the list marks. */
	#keep(models: LiveInterfaceModels): void {
		const { choices, efforts, more, writesSettings } = models;
		const marked = choices.find((choice) => choice.marked)?.label;
		const known = new Map(this.#known?.efforts);
		if (marked !== undefined) known.set(marked, efforts);
		this.#known = { choices, efforts: known, more, writesSettings };
		this.#note(this.#known);
	}

	/**
	 * The Agent's own list while it is open and stays so, and otherwise as the window last read it,
	 * with the model the Agent answers with now as its current one; null where it never read one.
	 */
	#listing(): LiveInterfaceModels | null {
		if (this.#models !== null && this.#closing === 0) return this.#models;
		const known = this.#known;
		if (known === null) return null;
		const model = this.#model;
		// Of several the name fits, the longest is the whole of a name.
		const current =
			model === null
				? undefined
				: known.choices
						.filter(({ label }) => names(model, label))
						.sort((one, other) => other.label.length - one.label.length)[0]?.label;
		const efforts = (current === undefined ? undefined : known.efforts.get(current)) ?? [];
		return {
			choices: known.choices.map((choice) => ({
				...choice,
				current: choice.label === current,
				marked: choice.label === current,
			})),
			effort: efforts.find((one) => current !== undefined && named(current, one) === model) ?? null,
			efforts,
			more: known.more,
			writesSettings: known.writesSettings,
		};
	}

	/** The efforts of the model the Agent answers with, which the list tells only while it is marked. */
	#efforts({ choices, effort, efforts }: LiveInterfaceModels): ModelEfforts {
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
		const models = this.#listing();
		if (models === null) return null;
		const label = models.choices.find((choice) => MODEL + choice.label === optionId)?.label;
		if (label !== undefined) return { effort: null, label };
		const current = models.choices.find((choice) => choice.current)?.label;
		const effort = models.efforts.find((one) => EFFORT + one === optionId);
		return current === undefined || effort === undefined ? null : { effort, label: current };
	}

	/** Whether the Agent's screen, its list closed, names the model at the effort. */
	#answersWith({ effort, label }: Choice): boolean {
		const model = this.#model;
		if (this.#models !== null || model === null) return false;
		return effort === null ? names(model, label) : model === named(label, effort);
	}
}
