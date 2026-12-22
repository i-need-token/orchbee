import type {
	AgentConversation,
	ConversationSeparator,
	ConversationSettingChange,
} from '../agent-conversation-model';

type Setting = ConversationSettingChange['category'];

/** A place in the conversation where the Agent's settings changed. */
interface SettingsLine {
	/** The entry of the conversation it comes after. */
	readonly after: string;
	/** What each setting that changed there was before. */
	readonly before: ReadonlyMap<Setting, string>;
	readonly separator: ConversationSeparator;
}

/**
 * The lines between turns where the Agent's settings changed while the conversation shows, which its
 * record says nothing of. Changes one after another at the same place leave one line, of what the
 * settings ended up as, and none where that is what they were.
 */
export class LiveSettingsLines {
	#lines: readonly SettingsLine[] = [];
	#serial = 0;

	/** Notes, after what the conversation holds now, that a setting changed from `before` to `value`. */
	changed(conversation: AgentConversation, category: Setting, before: string, value: string): void {
		const after = conversation.entries.at(-1)?.id;
		// What a conversation starts out with is no change of it.
		if (after === undefined) return;
		const last = this.#lines.at(-1);
		const here = last?.after === after ? last : undefined;
		const earlier = new Map(here?.before);
		if (!earlier.has(category)) earlier.set(category, before);
		const settings = [
			...(here?.separator.settings.filter((change) => change.category !== category) ?? []),
			{ category, value },
		].filter((change) => change.value !== earlier.get(change.category));
		const others = here === undefined ? this.#lines : this.#lines.slice(0, -1);
		if (settings.length === 0) {
			this.#lines = others;
			return;
		}
		this.#serial += 1;
		const separator: ConversationSeparator = {
			compaction: null,
			id: here?.separator.id ?? `settings-changed-${String(this.#serial)}`,
			kind: 'separator',
			origin: null,
			separator: 'settings',
			settings,
			time: Date.now(),
			turns: [],
		};
		this.#lines = [...others, { after, before: earlier, separator }];
	}

	/** `conversation` with the lines, the one after a turn still under way once that turn ends. */
	placed(conversation: AgentConversation): AgentConversation {
		if (this.#lines.length === 0) return conversation;
		const lines = new Map(this.#lines.map(({ after, separator }) => [after, separator]));
		const entries = conversation.entries.flatMap((entry) => {
			const line = lines.get(entry.id);
			const ended = entry.kind !== 'turn' || entry.ending !== null;
			return line === undefined || !ended ? [entry] : [entry, line];
		});
		return { ...conversation, entries };
	}
}
