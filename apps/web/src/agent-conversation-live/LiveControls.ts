import type {
	ConversationControl,
	ConversationControlOption,
	ConversationOptionUnavailable,
	ConversationSettingChange,
} from '../agent-conversation-model';
import type {
	LiveControlResult,
	LiveInterfaceAct,
	LiveInterfaceMode,
	LiveInterfaceReading,
} from './agent-conversation-live-contract';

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

const DONE: LiveControlResult = { kind: 'done' };
const NOT_OFFERED: LiveControlResult = { kind: 'not-offered' };
const BUSY: LiveControlResult = { kind: 'refused', reason: 'busy' };
const STATE_CHANGED: LiveControlResult = { kind: 'refused', reason: 'state-changed' };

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
 * makes there with the Agent's own key: Antigravity CLI's mode, and its model, which only its terminal
 * changes. What shows is always what the screen names, so a switch that stopped partway shows the
 * mode it left the Agent in.
 */
export class LiveControls {
	readonly #act: LiveInterfaceAct;
	/** Whether the screen asks something of the person, so that its keys would answer that. */
	#asks = false;
	readonly #changed: () => void;
	#disposed = false;
	/** Whether the Agent turned out to have no `auto` mode, which it leaves out where it has no sandbox. */
	#lacksAuto = false;
	#mode: LiveInterfaceMode | null = null;
	#model: string | null = null;
	/** The value last told of each setting, which a switch changes only once it is over. */
	readonly #noted = new Map<Setting, string>();
	readonly #settingChanged: SettingChanged;
	/** What shows now, and what it was built from: the same array until that changes. */
	#shown: { readonly controls: readonly ConversationControl[]; readonly key: string } = {
		controls: [],
		key: '',
	};
	#switching = false;
	/** Looks whether the screen shows the mode a switch waits for; null while none waits. */
	#look: (() => void) | null = null;

	constructor(act: LiveInterfaceAct, changed: () => void, settingChanged: SettingChanged) {
		this.#act = act;
		this.#changed = changed;
		this.#settingChanged = settingChanged;
	}

	/** Takes what the Session reads of the Agent's screen now; a screen that names no setting changes none. */
	read(reading: LiveInterfaceReading): void {
		switch (reading.kind) {
			case 'none':
				this.#mode = null;
				this.#model = null;
				break;
			case 'read':
				if (reading.surface.kind === 'main') {
					this.#asks = reading.surface.subagent !== null;
					this.#mode = reading.surface.mode;
					this.#model = reading.surface.model;
				} else {
					this.#asks = true;
				}
				break;
			case 'pending':
			case 'unknown':
				return;
		}
		this.#look?.();
		this.#note();
	}

	/** The settings the screen names, with what can be chosen while a turn runs or not. */
	controls(turnRuns: boolean): readonly ConversationControl[] {
		const state = [this.#mode, this.#model, this.#asks, this.#lacksAuto, this.#switching, turnRuns];
		const key = JSON.stringify(state);
		if (key !== this.#shown.key) this.#shown = { controls: this.#build(turnRuns), key };
		return this.#shown.controls;
	}

	/** Switches the Agent's mode, done once its screen names the new one. */
	async choose(controlId: string, optionId: string): Promise<LiveControlResult> {
		const wanted = MODES.find((mode) => mode === optionId);
		const before = this.#mode;
		if (controlId !== 'mode' || wanted === undefined || before === null) return STATE_CHANGED;
		if (this.#switching) return BUSY;
		this.#switching = true;
		this.#changed();
		const outcome = await this.#act({ kind: 'mode', mode: wanted });
		const refusal = outcome.kind === 'refused' ? outcome.reason : null;
		// A turn under way refuses before the first key, so there is nothing to wait for.
		if (refusal !== 'turn-running' && !this.#disposed) await this.#shows(wanted);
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
		return { freer: FREEDOM[after] > FREEDOM[before], kind: 'stopped', optionId: after, reason };
	}

	dispose(): void {
		this.#disposed = true;
	}

	/** Waits until the screen shows `mode`, or for as long as its reading may lag behind it. */
	#shows(mode: LiveInterfaceMode): Promise<void> {
		return new Promise((resolve) => {
			const settle = (): void => {
				clearTimeout(timer);
				this.#look = null;
				resolve();
			};
			const timer = setTimeout(settle, READING_MS);
			this.#look = (): void => {
				if (this.#mode === mode) settle();
			};
			this.#look();
		});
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
		return turnRuns && this.#mode !== null && passesFreer(this.#mode, mode) ? 'after-turn' : null;
	}

	#build(turnRuns: boolean): readonly ConversationControl[] {
		const controls: ConversationControl[] = [];
		if (this.#model !== null) {
			controls.push({
				category: 'model',
				current: { kind: 'other', name: this.#model },
				groupLabel: null,
				id: 'model',
				lockedReason: null,
				// The Agent lists its models only in its terminal.
				options: null,
				state: 'ready',
			});
		}
		if (this.#mode !== null) {
			let state: ConversationControl['state'] = this.#asks ? 'locked' : 'ready';
			if (this.#switching) state = 'switching';
			controls.push({
				category: 'mode',
				current: { kind: 'option', optionId: this.#mode },
				groupLabel: null,
				id: 'mode',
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
				state,
			});
		}
		return controls;
	}
}
