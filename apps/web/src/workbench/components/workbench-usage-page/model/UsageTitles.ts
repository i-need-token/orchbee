import type { WorkbenchPlacement } from '../../../types/workbench-usage';
import type { UsagePageSource } from '../../../types/workbench-usage-page';
import type { UsageMember } from './usage-table';

/** As many as one question may name. */
const MOST_IDS = 128;

/**
 * The titles of the conversations the page shows, by the key of their member. They are asked for once
 * a conversation is shown, again with every new report while it has none, and live no longer than the
 * page.
 */
export class UsageTitles {
	readonly #source: UsagePageSource;
	readonly #listeners = new Set<() => void>();
	readonly #asked = new Set<string>();
	#shown: readonly UsageMember[] = [];
	#titles: ReadonlyMap<string, string> = new Map();

	constructor(source: UsagePageSource) {
		this.#source = source;
	}

	readonly getSnapshot = (): ReadonlyMap<string, string> => this.#titles;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Asks for the titles of those of `conversations` that nobody asked for yet. */
	want(conversations: readonly UsageMember[]): void {
		this.#shown = conversations;
		const groups = new Map<string, UsageMember[]>();
		for (const member of conversations) {
			if (member.name === '' || this.#asked.has(member.key)) continue;
			this.#asked.add(member.key);
			const group = `${member.machine ?? ''} ${member.agent ?? ''}`;
			groups.set(group, [...(groups.get(group) ?? []), member]);
		}
		for (const [first, ...others] of groups.values()) {
			if (first?.machine === undefined || first.agent === undefined) continue;
			void this.#ask(first.machine, first.agent, [first, ...others].slice(0, MOST_IDS));
		}
	}

	/** Asks again for those that are shown without a title: their records may be read by now. */
	retry(): void {
		this.want(this.#shown);
	}

	async #ask(
		machine: WorkbenchPlacement,
		agent: string,
		members: readonly UsageMember[],
	): Promise<void> {
		const ids = members.map(({ name }) => name);
		const outcome = await this.#source
			.ask(machine, { agent, ids, kind: 'titles' }, new AbortController().signal)
			.catch(() => null);
		if (outcome?.kind !== 'answered' || outcome.answer.kind !== 'titles') {
			// The machine may answer when the conversations are shown again.
			for (const { key } of members) this.#asked.delete(key);
			return;
		}
		const titles = new Map(this.#titles);
		for (const [index, title] of outcome.answer.titles.entries()) {
			const member = members[index];
			if (member === undefined) continue;
			if (title === null) this.#asked.delete(member.key);
			else titles.set(member.key, title);
		}
		this.#titles = titles;
		for (const listener of this.#listeners) listener();
	}
}
