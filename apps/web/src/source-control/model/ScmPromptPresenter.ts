import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import type { GitPort, GitPrompt, GitPromptAnswer, GitRelayEvent } from '../../file-session';
import type {
	SourceControlPickEntry,
	SourceControlQuickInput,
} from '../types/source-control-ports';

/** Fails the asking program, as when the user cancels: it reads no answer at all. */
const DECLINED: GitPromptAnswer = { kind: 'cancelled' };
/** What VS Code's askpass answers when its field is dismissed. */
const EMPTY: GitPromptAnswer = { kind: 'value', value: '' };

/** A question of one session's Git. */
interface AskedPrompt {
	readonly git: GitPort;
	readonly prompt: GitPrompt;
}

/** The quick input showing one prompt, which its closing or its session's end aborts. */
interface ShownPrompt extends AskedPrompt {
	readonly abort: AbortController;
}

interface ScmPromptPresenterOptions {
	/** The window's current locale, read each time a prompt shows. */
	readonly intl: () => IntlShape;
	readonly quickInput: SourceControlQuickInput;
}

/** Git's credential question, `Username for 'https://host': `, as `credential.c` words it. */
const CREDENTIAL_QUESTION = /^(\S+) for '(.+)':\s*$/u;
/** The key file a passphrase question names, as ssh's `Enter passphrase for key '/path': `. */
const QUOTED_FILE = /(["'])(.+)\1/u;
/** The host and fingerprint ssh names when it asks whether to trust a host's key. */
const HOST_KEY_HOST = /\bhost '([^' ]+)/u;
const HOST_KEY_FINGERPRINT = /\bfingerprint is (\S+?)\.?(?:\s|$)/u;

/** Git's question on one line, as a pick shows it when it cannot name the host and fingerprint. */
function oneLine(text: string): string {
	return text.trim().replaceAll(/\s+/gu, ' ');
}

/**
 * Git's questions for this window, which the relay routes to it, asked in the window's quick input as
 * VS Code's askpass asks them. A username or password shows Git's word in the field and the remote
 * below it, a password masked; a key's passphrase is masked under its key file; a host key is a
 * yes-or-no pick under the host and fingerprint ssh named. A question that does not read as Git's or
 * ssh's usual one shows as Git wrote it. Questions show one at a time in the order they came,
 * whichever session's Git asks, and leaving the field or the window does not end one.
 *
 * Escape, or another request that replaces the field, answers a credential empty, as VS Code
 * does. A host key is declined instead: the backend also routes ssh's `SSH_ASKPASS_PROMPT=confirm`
 * questions here, and ssh reads an empty answer to those as yes. A question Git stops waiting for
 * closes unanswered, and so does every question still open when its session is no longer followed,
 * which the backend then routes to another window viewing the Workspace or answers empty. A message's
 * editor is a tab's, not asked here. An answer is sent and dropped, never kept.
 */
export class ScmPromptPresenter {
	readonly #followed = new Map<GitPort, () => void>();
	readonly #intl: () => IntlShape;
	readonly #queue: AskedPrompt[] = [];
	readonly #quickInput: SourceControlQuickInput;
	#shown: ShownPrompt | null = null;

	constructor({ intl, quickInput }: ScmPromptPresenterOptions) {
		this.#intl = intl;
		this.#quickInput = quickInput;
	}

	/** Asks a session's questions until the returned call. */
	follow(git: GitPort): () => void {
		this.#followed.set(
			git,
			git.subscribeRelay((event) => this.#onRelay(git, event)),
		);
		return () => {
			const unsubscribe = this.#followed.get(git);
			if (unsubscribe === undefined) return;
			this.#followed.delete(git);
			unsubscribe();
			this.#withdraw((asked) => asked.git === git);
		};
	}

	#onRelay(git: GitPort, event: GitRelayEvent): void {
		if (!this.#followed.has(git)) return;
		if (event.kind === 'closed') {
			this.#withdraw((asked) => asked.git === git && asked.prompt.id === event.id);
			return;
		}
		if (event.prompt.kind === 'editor') return;
		this.#queue.push({ git, prompt: event.prompt });
		this.#showNext();
	}

	/** Drops the questions nothing waits for now, shown or queued. */
	#withdraw(gone: (asked: AskedPrompt) => boolean): void {
		const queued = this.#queue.filter((asked) => !gone(asked));
		this.#queue.splice(0, this.#queue.length, ...queued);
		const shown = this.#shown;
		if (shown === null || !gone(shown)) return;
		this.#shown = null;
		shown.abort.abort();
		this.#showNext();
	}

	#showNext(): void {
		if (this.#shown !== null) return;
		const next = this.#queue.shift();
		if (next === undefined) return;
		const shown: ShownPrompt = { ...next, abort: new AbortController() };
		this.#shown = shown;
		void this.#ask(shown.prompt, shown.abort.signal).then((answer) => {
			// A question withdrawn meanwhile has nothing to answer.
			if (this.#shown !== shown) return;
			this.#shown = null;
			// A refused answer needs nothing more: its question closed meanwhile, or the session ended.
			void shown.git.answer(shown.prompt.id, answer, new AbortController().signal);
			this.#showNext();
		});
	}

	#ask(prompt: GitPrompt, signal: AbortSignal): Promise<GitPromptAnswer> {
		return prompt.kind === 'host-key'
			? this.#askHostKey(prompt.text, signal)
			: this.#askValue(prompt, signal);
	}

	/** VS Code's yes-or-no pick, its title shown above the answers since the pick shows no title. */
	async #askHostKey(text: string, signal: AbortSignal): Promise<GitPromptAnswer> {
		const intl = this.#intl();
		const host = HOST_KEY_HOST.exec(text)?.[1];
		const fingerprint = HOST_KEY_FINGERPRINT.exec(text)?.[1];
		const named = host !== undefined && fingerprint !== undefined;
		const question = named
			? intl.formatMessage(sourceControlMessages.promptHostKeyTitle, { fingerprint, host })
			: oneLine(text);
		const answers: SourceControlPickEntry<'no' | 'yes'>[] = [
			{ kind: 'separator', label: question },
			{
				id: 'yes',
				kind: 'item',
				label: intl.formatMessage(sourceControlMessages.promptYes),
				value: 'yes',
			},
			{
				id: 'no',
				kind: 'item',
				label: intl.formatMessage(sourceControlMessages.promptNo),
				value: 'no',
			},
		];
		const outcome = await this.#quickInput.pick({
			entries: answers,
			ignoreFocusOut: true,
			placeholder: named
				? intl.formatMessage(sourceControlMessages.promptHostKeyQuestion)
				: undefined,
			signal,
			title: question,
		});
		return outcome.kind === 'accepted' ? { kind: 'value', value: outcome.value } : DECLINED;
	}

	async #askValue(prompt: GitPrompt, signal: AbortSignal): Promise<GitPromptAnswer> {
		const intl = this.#intl();
		let placeholder: string;
		let below: string | undefined;
		if (prompt.kind === 'passphrase') {
			const file = QUOTED_FILE.exec(prompt.text)?.[2];
			placeholder = intl.formatMessage(sourceControlMessages.promptPassphrase);
			below =
				file === undefined
					? undefined
					: intl.formatMessage(sourceControlMessages.promptSshKey, { file });
		} else {
			const question = CREDENTIAL_QUESTION.exec(prompt.text.trim());
			const [, word, remote] = question ?? [];
			placeholder = word ?? oneLine(prompt.text);
			below =
				remote === undefined
					? undefined
					: intl.formatMessage(sourceControlMessages.promptRemote, { remote });
		}
		const outcome = await this.#quickInput.input({
			ignoreFocusOut: true,
			password: prompt.kind !== 'username',
			placeholder,
			prompt: below,
			signal,
		});
		return outcome.kind === 'accepted' ? { kind: 'value', value: outcome.value } : EMPTY;
	}
}
