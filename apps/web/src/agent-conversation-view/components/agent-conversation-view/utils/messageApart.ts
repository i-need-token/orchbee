import { quotesApart, quotesAround } from '../../../../agent-conversation-model';
import { attachedAtEnd } from './message-files';

/** The pieces of a person's message as its bubble shows them, in the text's order. */
interface MessageApart {
	/** The texts it quotes before its words. */
	readonly before: readonly string[];
	readonly words: string;
	/** The texts it quotes after its words, as one that starts with a command of the Agent's does. */
	readonly after: readonly string[];
	/** The files it attached at its end, by the paths it names them by. */
	readonly files: readonly string[];
}

/**
 * A message's text taken apart as an input box puts one together: what it quotes at its start and at
 * its end, its words between, and the files its last paragraph names alone, `attached` being those
 * the Agent's record says it attached. `follows` is for a text without the name of the command it
 * stands behind, which quotes nothing before its words.
 */
export function messageApart(
	text: string,
	attached: readonly string[],
	follows = false,
): MessageApart {
	const { body, files } = attachedAtEnd(text, attached);
	if (!follows) return { files, ...quotesAround(body) };
	const { quotes, words } = quotesApart(body, true);
	return { after: quotes, before: [], files, words };
}
