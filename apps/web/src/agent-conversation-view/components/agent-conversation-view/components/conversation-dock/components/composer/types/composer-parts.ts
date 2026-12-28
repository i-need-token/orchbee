import type { ConversationAttachment } from '../../../../../../../../agent-conversation-model';
import type { ConversationHindrance } from '../../../../../../../agent-conversation-view-ports';

interface ComposerAttachmentBase {
	/** Unique among the files the input box held while it showed. */
	readonly key: string;
	readonly name: string;
	readonly kind: ConversationAttachment['kind'];
	/**
	 * What the person pasted or dropped; null for a file picked on the Agent's computer, or put back
	 * from a message that was not sent.
	 */
	readonly file: File | null;
	/** A small square picture of an image, as a `data:` URL, that came with the file; null for none. */
	readonly picture: string | null;
}

/** A file for the next message: being read, read, or one that could not be read and can be tried again. */
export type ComposerAttachmentItem =
	| (ComposerAttachmentBase & { readonly state: 'reading'; readonly share: number })
	| (ComposerAttachmentBase & {
			readonly state: 'ready';
			readonly attachment: ConversationAttachment;
	  })
	| (ComposerAttachmentBase & {
			readonly state: 'failed';
			readonly file: File;
			readonly reason: string | null;
	  });

/**
 * What a note says stands in the way: what the Agent's screen or work holds, a file in the box that
 * could not be read, or a way to another conversation, held for the reason the note gives.
 */
export type ComposerNoteCause =
	| ConversationHindrance
	| 'earlier-held'
	| 'file'
	| 'fork-held'
	| 'fresh-held';

/**
 * A line above the input box: what did not work, or what waits, until the person dismisses it. One
 * that says what stands in the way leaves by itself once that is over, and hides while the box says
 * the same.
 */
export interface ComposerNote {
	readonly id: number;
	readonly tone: 'error' | 'info';
	readonly text: string;
	/** The way on from what did not work; null where there is none. */
	readonly action: { readonly label: string; readonly run: () => void } | null;
	/** What it says stands in the way; null for what happened once, which stays until the person acts. */
	readonly cause: ComposerNoteCause | null;
	/**
	 * Whether the box saw that stand, which it may only after the note came: the Agent can refuse for
	 * what this window has yet to read. The note leaves only once seen.
	 */
	readonly seen: boolean;
}

/**
 * Where files the person pasted or dropped are on the Agent's computer, in their order, null for one
 * that is not there; null where it cannot be told.
 */
export type FilePlaces = Promise<readonly (string | null)[] | null>;

/** A text of the conversation the next message quotes, which the box shows above what they type. */
export interface ComposerQuote {
	/** Unique among the quotes the box held while it showed. */
	readonly key: number;
	/** What is quoted, as it goes to the Agent but for the marks of a quote. */
	readonly text: string;
}

/** A long text the person pasted, which the box holds as one piece apart from what they typed. */
export interface ComposerPasted {
	/** Unique among the pieces the box held while it showed. */
	readonly key: number;
	/** What was pasted, as it goes to the Agent. */
	readonly text: string;
}
