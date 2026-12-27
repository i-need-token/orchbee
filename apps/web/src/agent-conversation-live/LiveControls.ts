import type {
	ConversationControl,
	ConversationControlOption,
	ConversationOptionUnavailable,
	ConversationSettingChange,
} from '../agent-conversation-model';
import type { LiveActResult, LiveControlResult } from './agent-conversation-live-contract';
import type {
	LiveInterfaceMode,
	LiveInterfaceReading,
	LiveInterfaceSurface,
} from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import type { LiveModelList } from './LiveModelList';
import { LiveWaits } from './LiveWaits';

/** A setting the Agent's screen names. */
type Setting = ConversationSettingChange['category'];

/** Told that the screen names another value of a setting than it last did. */
type SettingChanged = (setting: Setting, before: string, value: string) => void;

/** Antigravity CLI's modes in the order its mode key goes round them. */
const MODES: readonly LiveInterfaceMode[] = ['default', 'accept-edits', 'auto', 'plan'];
/** How much Antigravity CLI does in each mode without asking, from least to most. */
const FREEDOM: Readonly<Record<LiveInterfaceMode, number>> = {
	'accept-edits': 2,
	auto: 3,
	default: 1,
	plan: 0,
};
/** How long the Session's reading may lag behind the screen a switch ended on. */
const READING_MS = 1_000;

const UNTOLD: ConversationControl['current'] = { kind: 'untold' };

const DONE: LiveActResult = { kind: 'done' };
const NOT_OFFERED: LiveControlResult = { kind: 'not-offered' };
const BUSY: LiveActResult = { kind: 'refused', reason: 'busy' };
const STATE_CHANGED: LiveActResult = { kind: 'refused', reason: 'state-changed' };

/** The surfaces that ask something of the person, whose answer the Agent's keys would be. */
const ASKING: ReadonlySet<LiveInterfaceSurface['kind']> = new Set(['dialog', 'question', 'trust']);

/**
 * Whether the mode key, on its way between two modes, passes one in which the Agent asks less than in
 * both, which the Session never does while the Agent works.
 */
function passesFreer(from: LiveInterfaceMode, to: LiveInterfaceMode): boolean {
	const start = MODES.indexOf(from);
	const ahead = [...MODES.slice(start + 1), ...MODES.slice(0, start)];
	const most = Math.max(FREEDOM[from], FREEDOM[to]);
	return ahead.slice(0, ahead.indexOf(to)).some((mode) => FREEDOM[mode] > most);
}

/**
 * The settings of the Agent that its screen names, and the person's changes of them, which Orchbee
 * makes there with the Agent's own keys: Antigravity CLI's mode, and its model, from the Agent's own
 * list. What shows is always what the screen named last, so a switch that stopped partway shows the
 * mode it left the Agent in; where the screen has not told a value, the person can still change it.
 */
export class LiveControls {
	/** Whether the screen asks something of the person, so that its keys would answer that. */
	#asks = false;
	readonly #changed: () => void;
	#disposed = false;
	readonly #driver: LiveDriver;
	/** Whether the Agent turned out to have no `auto` mode, which it leaves out where it has no sandbox. */
	#lacksAuto = false;
	/** The mode the Agent works in, as far as its screen told. */
	#mode: LiveInterfaceMode | null = null;
	/** The model it answers with, as far as its screen told. */
	#model: string | null = null;
	readonly #models: LiveModelList;
	/** The value last told of each setting, which a switch changes only once it is over. */
	readonly #noted = new Map<Setting, string>();
	/** Whether the Agent's own screen was read, without which there is nothing to change. */
	#seen = false;
	readonly #settingChanged: SettingChanged;
	/** What shows now, and what it was built from: the same array until that changes. */
	#shown: { readonly controls: readonly ConversationControl[]; readonly key: string } = {
		controls: [],
		key: '',
	};
	#switching = false;
	/** What waits to see the screen name the mode a switch ended on. */
	readonly #waits = new LiveWaits();

	constructor(
		driver: LiveDriver,
		models: LiveModelList,
		changed: () => void,
		settingChanged: SettingChanged,
	) {
		this.#changed = changed;
		this.#driver = driver;
		this.#models = models;
		this.#settingChanged = settingChanged;
	}

	/** Takes what the Session reads of the Agent's screen now; a screen that names no setting changes none. */
	read(reading: LiveInterfaceReading): void {
		switch (reading.kind) {
			case 'none':
				this.#seen = false;
				this.#mode = null;
				this.#model = null;
				break;
			case 'read':
				this.#asks = ASKING.has(reading.surface.kind);
				if (reading.surface.kind === 'main') {
					this.#seen = true;
					this.#mode = reading.surface.mode;
					this.#model = reading.surface.model;
				}
				break;
			case 'pending':
			case 'unknown':
				return;
		}
		this.#waits.look();
		this.#note();
	}

	/** The settings the screen names, with what can be chosen while a turn runs or not. */
	controls(turnRuns: boolean): readonly ConversationControl[] {
		const key = JSON.stringify([
			this.#seen,
			this.#mode,
			this.#model,
			this.#models.shown(),
			this.#asks,
			this.#lacksAuto,
			this.#switching,
			turnRuns,
		]);
		if (key !== this.#shown.key) this.#shown = { controls: this.#build(turnRuns), key };
		return this.#shown.controls;
	}

	/** Changes the Agent's model or its mode, done once its screen names the new one. */
	async choose(controlId: string, optionId: string): Promise<LiveControlResult> {
		if (controlId === 'model') return this.#models.choose(optionId);
		const wanted = MODES.find((mode) => mode === optionId);
		const before = this.#mode;
		if (controlId !== 'mode' || wanted === undefined) return STATE_CHANGED;
		if (this.#switching) return BUSY;
		this.#switching = true;
		this.#changed();
		const outcome = await this.#driver.act({ kind: 'mode', mode: wanted });
		const refusal = outcome.kind === 'refused' ? outcome.reason : null;
		// A turn under way refuses before the first key, so there is nothing to wait for.
		if (refusal !== 'turn-running') {
			await this.#waits.until(() => this.#mode === wanted, READING_MS);
		}
		if (this.#disposed) return refusal === null ? DONE : { kind: 'refused', reason: refusal };
		const after = this.#mode;
		const missing = wanted === 'auto' && refusal === 'unsupported' && after !== wanted;
		this.#lacksAuto ||= missing;
		this.#switching = false;
		this.#note();
		this.#changed();
		if (outcome.kind === 'confirmed' || after === wanted) return DONE;
		if (missing) return NOT_OFFERED;
		// A switch whose answer says nothing went no further than the screen shows.
		const reason = refusal ?? 'no-effect';
		if (after === null || after === before) return { kind: 'refused', reason };
		const freer = before !== null && FREEDOM[after] > FREEDOM[before];
		return { freer, kind: 'stopped', optionId: after, reason };
	}

	/** Opens the Agent's own list of a setting's values, which its model has. */
	openList(controlId: string): Promise<LiveActResult> {
		return controlId === 'model' ? this.#models.open() : Promise.resolve(STATE_CHANGED);
	}

	closeList(controlId: string): Promise<LiveActResult> {
		return controlId === 'model' ? this.#models.close() : Promise.resolve(STATE_CHANGED);
	}

	dispose(): void {
		this.#disposed = true;
		this.#waits.end();
	}

	/** Tells of each setting that changed since it was last told, but not of the modes a switch passes. */
	#note(): void {
		if (this.#switching) return;
		const named = [
			['model', this.#model],
			['mode', this.#mode],
		] as const;
		for (const [setting, value] of named) {
			const before = this.#noted.get(setting);
			if (value === null || value === before) continue;
			this.#noted.set(setting, value);
			if (before !== undefined) this.#settingChanged(setting, before, value);
		}
	}

	#unavailable(mode: LiveInterfaceMode, turnRuns: boolean): ConversationOptionUnavailable | null {
		if (mode === this.#mode) return null;
		if (mode === 'auto' && this.#lacksAuto) return 'not-offered';
		if (!turnRuns) return null;
		// The way from a mode the screen has not told may start anywhere, and pass every other one.
		const passes = this.#mode === null ? mode !== 'auto' : passesFreer(this.#mode, mode);
		return passes ? 'after-turn' : null;
	}

	#build(turnRuns: boolean): readonly ConversationControl[] {
		if (!this.#seen) return [];
		const list = this.#models.shown();
		const state = this.#asks ? 'waiting' : 'ready';
		return [
			{
				category: 'model',
				current: this.#model === null ? UNTOLD : { kind: 'other', name: this.#model },
				groupLabel: null,
				id: 'model',
				list,
				lockedReason: null,
				options: null,
				state: list !== 'closed' && list.open ? 'ready' : state,
			},
			{
				category: 'mode',
				current: this.#mode === null ? UNTOLD : { kind: 'option', optionId: this.#mode },
				groupLabel: null,
				id: 'mode',
				list: null,
				lockedReason: null,
				options: MODES.map(
					(mode): ConversationControlOption => ({
						danger: false,
						description: null,
						// Antigravity CLI finishes a turn as it began it, whatever it switches to plan meanwhile.
						fromNextMessage: mode === 'plan' && turnRuns && mode !== this.#mode,
						id: mode,
						original: mode,
						unavailable: this.#unavailable(mode, turnRuns),
					}),
				),
				state: this.#switching ? 'switching' : state,
			},
		];
	}
}
