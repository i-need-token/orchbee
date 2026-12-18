import type { ConversationAttachment } from '../../../../../../../../agent-conversation-model';
import type { ConversationPickedFile } from '../../../../../../../agent-conversation-view-ports';

interface ComposerAttachmentBase {
	/** Unique among the files the input box held while it showed. */
	readonly key: string;
	readonly name: string;
	readonly kind: ConversationAttachment['kind'];
	/** What the person pasted or dropped; null for a file put back from a message that was not sent. */
	readonly file: File | null;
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

/** A line above the input box: what did not work, or what waits, until the person dismisses it. */
export interface ComposerNote {
	readonly id: number;
	readonly tone: 'error' | 'info';
	readonly text: string;
	/** The way on from what did not work; null where there is none. */
	readonly action: { readonly label: string; readonly run: () => void } | null;
}

/** A file the person picked on the Agent's computer, which the next message names by its path. */
export interface ComposerPicked extends ConversationPickedFile {
	/** Unique among the files picked while the box showed. */
	readonly key: number;
}

/** A long text the person pasted, which the box holds as one piece apart from what they typed. */
export interface ComposerPasted {
	/** Unique among the pieces the box held while it showed. */
	readonly key: number;
	/** What was pasted, as it goes to the Agent. */
	readonly text: string;
}
