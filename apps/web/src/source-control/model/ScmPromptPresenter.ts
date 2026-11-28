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

/** The quick input showing one prompt, which its closing or the presenter's end aborts. */
interface ShownPrompt {
	readonly abort: AbortController;
	readonly prompt: GitPrompt;
}

interface ScmPromptPresenterOptions {
	readonly git: GitPort;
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
 * Git's questions for one Workspace, which the relay routes to this window, asked in the window's
 * quick input as VS Code's askpass asks them. A username or password shows Git's word in the field
 * and the remote below it, a password masked; a key's passphrase is masked under its key file; a
 * host key is a yes-or-no pick under the host and fingerprint ssh named. A question that does not
 * read as Git's or ssh's usual one shows as Git wrote it. Questions show one at a time in the order
 * they came, and leaving the field or the window does not end one.
 *
 * Escape, or another request that replaces the field, answers a credential empty, as VS Code
 * does. A host key is declined instead: the backend also routes ssh's `SSH_ASKPASS_PROMPT=confirm`
 * questions here, and ssh reads an empty answer to those as yes. A question Git stops waiting for
 * closes unanswered, and so does every question still open when the presenter ends with its
 * Workspace, which the backend then routes to another window viewing the Workspace or answers
 * empty. An editor prompt is declined at once until a tab can edit the message, so Git abandons the
 * message rather than waiting for hours. An answer is sent and dropped, never kept.
 */
export class ScmPromptPresenter {
	#disposed = false;
	readonly #git: GitPort;
	readonly #intl: () => IntlShape;
	readonly #queue: GitPrompt[] = [];
	readonly #quickInput: SourceControlQuickInput;
	#shown: ShownPrompt | null = null;
	readonly #unsubscribe: () => void;

	constructor({ git, intl, quickInput }: ScmPromptPresenterOptions) {
		this.#git = git;
		this.#intl = intl;
		this.#quickInput = quickInput;
		this.#unsubscribe = git.subscribeRelay((event) => this.#onRelay(event));
	}

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#unsubscribe();
		this.#queue.length = 0;
		const shown = this.#shown;
		this.#shown = null;
		shown?.abort.abort();
	}

	#onRelay(event: GitRelayEvent): void {
		if (this.#disposed) return;
		if (event.kind === 'closed') {
			this.#close(event.id);
			return;
		}
		const { prompt } = event;
		if (prompt.kind === 'editor') {
			this.#answer(prompt.id, DECLINED);
			return;
		}
		this.#queue.push(prompt);
		this.#showNext();
	}

	#close(id: string): void {
		const shown = this.#shown;
		if (shown?.prompt.id !== id) {
			const queued = this.#queue.findIndex((prompt) => prompt.id === id);
			if (queued !== -1) this.#queue.splice(queued, 1);
			return;
		}
		this.#shown = null;
		shown.abort.abort();
		this.#showNext();
	}

	#showNext(): void {
		if (this.#disposed || this.#shown !== null) return;
		const prompt = this.#queue.shift();
		if (prompt === undefined) return;
		const shown: ShownPrompt = { abort: new AbortController(), prompt };
		this.#shown = shown;
		void this.#ask(prompt, shown.abort.signal).then((answer) => {
			// A question that closed, or a presenter that ended, meanwhile has nothing to answer.
			if (this.#shown !== shown) return;
			this.#shown = null;
			this.#answer(prompt.id, answer);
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

	#answer(id: string, answer: GitPromptAnswer): void {
		// A refused answer needs nothing more: its question closed meanwhile, or the session ended.
		void this.#git.answer(id, answer, new AbortController().signal);
	}
}
