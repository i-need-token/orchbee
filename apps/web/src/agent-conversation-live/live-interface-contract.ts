import type {
	AgentConversationSource,
	AgentPage,
	AgentPageChoice,
	AgentScreen,
	AgentScreenRow,
} from '../agent-conversation-model';

/** One of Antigravity CLI's modes, which say how much it does without asking. */
export type LiveInterfaceMode = 'accept-edits' | 'auto' | 'default' | 'plan';

/**
 * What a confirmation on the Agent's screen asks to allow; `other` where the Session knows it only
 * by the Agent's words.
 */
type LiveInterfaceDialog =
	| 'command'
	| 'file-access'
	| 'file-edit'
	| 'file-write'
	| 'other'
	| 'tool';

/** What an option on the Agent's screen does, where the Session's reading of the screen knows. */
type LiveInterfaceMeaning =
	| 'allow'
	| 'allow-always'
	| 'allow-in-conversation'
	| 'deny'
	| 'deny-always'
	| 'deny-in-conversation'
	| 'exit'
	| 'trust'
	| 'write-in';

/** One option as the Agent draws it, in its order. */
export interface LiveInterfaceOption {
	/** The digit that chooses it; null where the Agent draws none. */
	readonly number: number | null;
	readonly label: string;
	/** What it does where the Session knows; null for one worded only by its label. */
	readonly meaning: LiveInterfaceMeaning | null;
	readonly writesSettings: boolean;
	/** Whether it is chosen, where several can be; null elsewhere. */
	readonly checked: boolean | null;
}

/** An option by its digit and its words. */
interface LiveInterfaceChoice {
	readonly option: number;
	readonly label: string;
}

/** What a subagent waits for the person to approve: its name, the tool, and the call. */
export interface LiveInterfaceSubagentRequest {
	readonly name: string;
	readonly tool: string;
	/** The call as the Agent draws it, with the call's own line breaks. */
	readonly call: string;
}

/**
 * What the person asks Orchbee to do on the Agent's screen in its terminal, as they decided it: each
 * carries what they saw, which the Agent's screen must still show for a key to go in. Text the
 * Agent's own input box holds makes room for whatever needs the box, and comes back with the answer.
 */
export type LiveInterfaceIntent =
	/** Types the message into the Agent's input box and presses Enter. */
	| { readonly kind: 'send'; readonly text: string }
	/** Sends every message that waits in the Agent's queue into the turn under way. */
	| { readonly kind: 'send-now' }
	/** Takes every message out of the Agent's queue, which come back together. */
	| { readonly kind: 'take-back' }
	/** Stops the turn under way; the messages that wait in the Agent's queue come back. */
	| { readonly kind: 'stop' }
	/** Has the Agent compact what came before in its conversation. */
	| { readonly kind: 'compact' }
	/** Has an idle Agent start another conversation; this one stays among its earlier ones. */
	| { readonly kind: 'new-conversation' }
	/** Has an idle Agent go back to an earlier conversation, one the Session has named. */
	| { readonly kind: 'resume'; readonly conversationId: string }
	/** Has an idle Agent show the page of all its conversations, which the person then works in. */
	| { readonly kind: 'open-conversations' }
	/** Goes round the Agent's modes until its screen names this one. */
	| { readonly kind: 'mode'; readonly mode: LiveInterfaceMode }
	/** Opens the Agent's own list of its models, whose values the conversation then shows. */
	| { readonly kind: 'open-models' }
	/** Closes that list as it is. */
	| { readonly kind: 'close-models' }
	/** Chooses a model the open list shows, at one of its efforts; null for the effort the list puts it at. */
	| { readonly kind: 'choose-model'; readonly label: string; readonly effort: string | null }
	/** Chooses an option of the question the Agent asks, which answers it. */
	| ({ readonly kind: 'answer'; readonly question: string } & LiveInterfaceChoice)
	/** Answers a question that takes several options with just the chosen ones. */
	| {
			readonly kind: 'answer-many';
			readonly question: string;
			readonly chosen: readonly LiveInterfaceChoice[];
	  }
	/** Answers the question the Agent asks in the person's own words. */
	| { readonly kind: 'write-in'; readonly question: string; readonly text: string }
	/** Passes over the question the Agent asks, and over none of those after it. */
	| { readonly kind: 'skip'; readonly question: string }
	/** Chooses an option of the confirmation the Agent shows. */
	| ({
			readonly kind: 'choose';
			readonly dialog: LiveInterfaceDialog;
			readonly title: string;
			readonly subject: readonly string[];
	  } & LiveInterfaceChoice)
	/**
	 * Approves or refuses what a subagent waits for, or opens the page that shows it whole where the
	 * line above the Agent's input box names only the tool.
	 */
	| {
			readonly kind: 'approve' | 'deny' | 'open-request';
			readonly name: string;
			readonly call: string;
	  }
	/** Answers the Agent's question whether to trust its folder, shown with `subject`, by an option. */
	| { readonly kind: 'trust'; readonly subject: readonly string[]; readonly label: string }
	/** Runs one of the Agent's commands, by its name without the slash, with what follows the name. */
	| { readonly kind: 'command'; readonly name: string; readonly arguments: string | null }
	/** Puts text into the Agent's own input box in the place of what it holds, and sends nothing. */
	| { readonly kind: 'draft'; readonly text: string }
	/** Empties the Agent's own input box, whatever it holds. */
	| { readonly kind: 'clear-input' }
	/** Leaves every page the Agent shows in its input box's place. */
	| { readonly kind: 'close-page' }
	/** Does one of the open page's actions, on one of its choices or, for null, on the page itself. */
	| {
			readonly kind: 'press-key';
			readonly page: string;
			readonly key: string;
			readonly row: AgentPageChoice | null;
	  }
	/** Shows another view of the open page. */
	| { readonly kind: 'open-tab'; readonly page: string; readonly tab: string }
	/**
	 * Puts text in the field of the open page, or in this one of its form, in the place of what that
	 * holds.
	 */
	| {
			readonly kind: 'fill-field';
			readonly page: string;
			readonly field: AgentPageChoice | null;
			readonly text: string;
	  }
	/**
	 * Goes back to before one of the person's messages and leaves files as they are: by its text or,
	 * where not `whole`, the beginning of it, by how many messages come after it, and by how many of
	 * those say the same. The Agent puts its words into its input box.
	 */
	| {
			readonly kind: 'go-back';
			readonly message: string;
			readonly whole: boolean;
			readonly later: number;
			readonly same: number;
	  }
	/**
	 * Gives the person's decisions on files the Agent wrote for them to review, by the files' names,
	 * which the Agent takes together; it asks no more about any other that waits.
	 */
	| {
			readonly kind: 'review';
			readonly decisions: readonly { readonly name: string; readonly approve: boolean }[];
	  }
	/** Stops the background task that runs `command`, below `above` running ones that run the same. */
	| { readonly kind: 'stop-task'; readonly command: string; readonly above: number }
	/**
	 * Closes the question asked on the side that the Agent shows above its input box, which cancels
	 * one it still answers.
	 */
	| { readonly kind: 'close-side-question' }
	/**
	 * Types the person's Ctrl+C into the terminal of the Agent, any one, which does with it what it
	 * always does. Unless it comes `again`, right after their last one, what that one has it do there
	 * is taken back first, so that it never ends the Agent.
	 */
	| { readonly kind: 'control-c'; readonly again: boolean }
	/** Takes back that the next Ctrl+C ends the Agent, with a key that does nothing else. */
	| { readonly kind: 'disarm-exit' }
	/**
	 * Opens this Agent, which exited, again in the shell it ran in, as its last run there was started:
	 * in the conversation with this ID, or in a new one for null.
	 */
	| {
			readonly kind: 'reopen';
			readonly provider: AgentConversationSource;
			readonly conversationId: string | null;
	  };

/** One model in the Agent's list of them. */
interface LiveInterfaceModel {
	readonly label: string;
	/** The Agent's own words for it; null where it gives none. */
	readonly description: string | null;
	/** Whether the Agent answers with it now. */
	readonly current: boolean;
	/** Whether the list's marker is at it. */
	readonly marked: boolean;
}

/** The Agent's own list of its models while it is open, as its screen shows it. */
export interface LiveInterfaceModels {
	readonly choices: readonly LiveInterfaceModel[];
	/** Whether the Agent has more models than its window shows. */
	readonly more: boolean;
	/** The efforts the marked model can think with, in the Agent's order; empty where it has none. */
	readonly efforts: readonly string[];
	/** The one of them the list puts the marked model at; null where it has none. */
	readonly effort: string | null;
	/** Whether a choice is also saved to the Agent's settings. */
	readonly writesSettings: boolean;
}

/**
 * A question the person asked the Agent on the side, as `/btw` asks one, which the Agent answers
 * above its input box and outside the conversation: the question, cut short past the bounds of a
 * message, and the answer's Markdown as the Agent's own record holds it, which is null while the
 * Agent answers, and where the Session does not read it whole from that record.
 */
export interface LiveInterfaceSideQuestion {
	readonly question: string;
	readonly state: 'answered' | 'answering';
	readonly answer: string | null;
}

/** A message that waits in the Agent's queue, as the Agent draws it. */
export interface LiveInterfaceQueued {
	/** Its first line, as far as the screen shows it. */
	readonly text: string;
	/** Whether the message goes on past that. */
	readonly cut: boolean;
	/** Whether the Agent is taking it into the turn now. */
	readonly sending: boolean;
}

/** The input box, with what the screen shows around it. */
export interface LiveInterfaceMain {
	readonly kind: 'main';
	/** Whether a turn is under way, which what only the background still does is not. */
	readonly busy: boolean;
	/** What the input box holds; its text null where the box shows only a part. Null for an empty one. */
	readonly draft: { readonly text: string | null } | null;
	/** The messages that wait for the turn to end, in the order they go. */
	readonly queued: readonly LiveInterfaceQueued[];
	/** How many files the Agent wrote wait for the person to review them. */
	readonly reviews: number;
	/** What a subagent waits for the person to approve; null where none does. */
	readonly subagent: LiveInterfaceSubagentRequest | null;
	/** The mode the Agent works in; null where the screen names none, as a narrow one. */
	readonly mode: LiveInterfaceMode | null;
	/** The model the Agent answers with, as drawn; null where the screen names none. */
	readonly model: string | null;
	/** The Agent's list of its models while it is open; null while it is not. */
	readonly models: LiveInterfaceModels | null;
	/**
	 * At how many tokens of its model's context the Agent compacts the conversation by itself; null
	 * where nothing tells.
	 */
	readonly compactsAt: number | null;
	/**
	 * The question asked on the side that the Agent shows above its input box; null while it shows
	 * none, and while its list of models hides it.
	 */
	readonly sideQuestion: LiveInterfaceSideQuestion | null;
	/** How the last turn ended; null where it finished, and once something else shows there. */
	readonly ended: LiveInterfaceEnding | null;
	/** The try the Agent waits to make again, as the model's service failed; null for none. */
	readonly retry: LiveInterfaceRetry | null;
	/** What the Agent counts as going on in the background; null where the screen does not tell. */
	readonly atWork: LiveInterfaceAtWork | null;
	/** The commands in sight that the person ran in their own shell through the Agent, the last last. */
	readonly shells: readonly LiveInterfaceShell[];
	/** The answer the Agent writes now, by its own files; null while it writes none. */
	readonly reply: LiveInterfaceWrittenAnswer | null;
}

/** An answer that its Agent still writes, as far as it has come. */
export interface LiveInterfaceWrittenAnswer {
	/** Its step, as the Agent's record counts them, which holds the answer once it is whole. */
	readonly step: number;
	/** Its Markdown so far. */
	readonly text: string;
}

/**
 * A command that the person ran in their own shell through the Agent's input box, which the Agent's
 * record holds nothing of.
 */
export interface LiveInterfaceShell {
	/** The command, without the `!` it was typed after. */
	readonly command: string;
	/**
	 * It runs while what the person sends waits for its end, it runs beside the conversation, or it
	 * ended.
	 */
	readonly state: 'awaited' | 'ended' | 'running';
	/** What it printed, which the Agent shows once it ended; empty for nothing. */
	readonly output: string;
	/** How many lines are left out before those. */
	readonly hidden: number;
}

/**
 * How many subagents work on their own or wait for the person, and how many commands and repeating
 * schedules go on.
 */
interface LiveInterfaceAtWork {
	readonly subagents: number;
	readonly tasks: number;
}

/** How the Agent says above its input box that its last turn ended without finishing. */
export type LiveInterfaceEnding =
	/** The person stopped it. */
	| { readonly kind: 'interrupted' }
	/** An error ended it, at a step that the Agent's record leaves out; null where it names none. */
	| { readonly kind: 'failed'; readonly step: number | null; readonly text: string };

interface LiveInterfaceRetry {
	/** The try that failed last, from 1. */
	readonly attempt: number;
	/** After how many the Agent gives up. */
	readonly attempts: number;
	/** How long until the next, in whole seconds; null where the screen has no room for it. */
	readonly seconds: number | null;
}

/** What the Agent's screen shows, read whole. */
export type LiveInterfaceSurface =
	| LiveInterfaceMain
	| {
			readonly kind: 'dialog';
			readonly dialog: LiveInterfaceDialog;
			/** What the Agent calls it, such as the tool that asks. */
			readonly title: string;
			/** The command or the file's path, a row each as the Agent draws them. */
			readonly subject: readonly string[];
			/** The lines a file edit changes, a row each as the Agent draws them; empty for any other. */
			readonly detail: readonly string[];
			/** Why the Agent asks, in its own words or a hook's of the person's; null where it does not say. */
			readonly reason: string | null;
			readonly question: string;
			readonly options: readonly LiveInterfaceOption[];
	  }
	| {
			readonly kind: 'question';
			/** Which question of how many this is, both from 1. */
			readonly index: number;
			readonly total: number;
			readonly question: string;
			/** Whether several of its options can be chosen, the ones chosen `checked`. */
			readonly multiple: boolean;
			readonly options: readonly LiveInterfaceOption[];
			readonly skippable: boolean;
			/** What its open box for an answer of the person's own holds, likewise; null while it is closed. */
			readonly writing: { readonly text: string | null } | null;
			/** The question asked on the side that the Agent shows above this one, as above its input box. */
			readonly sideQuestion: LiveInterfaceSideQuestion | null;
	  }
	/** The Agent asks whether to trust its folder, a row each of it as the Agent draws it. */
	| {
			readonly kind: 'trust';
			readonly subject: readonly string[];
			readonly options: readonly LiveInterfaceOption[];
	  }
	/** A page of the Agent's own in its input box's place, which takes every key until it closes. */
	| { readonly kind: 'page'; readonly page: AgentPage }
	/** A subagent's own page likewise, with what it waits for the person to approve; null for nothing. */
	| {
			readonly kind: 'subagent';
			readonly name: string | null;
			readonly request: LiveInterfaceSubagentRequest | null;
	  };

/**
 * What the Session reads of the Agent's screen now: a surface; a screen it cannot read; no reading
 * yet; or none at all, where it reads none of this Agent's screens or cannot say.
 */
export type LiveInterfaceReading =
	| {
			readonly kind: 'read';
			readonly surface: LiveInterfaceSurface;
			/** The rows of the status line the person has the Agent draw under it; absent for none. */
			readonly statusLine?: readonly AgentScreenRow[] | undefined;
			/** Whether the next Ctrl+C there ends the Agent; absent where it does not, or nothing tells. */
			readonly exitArmed?: boolean | undefined;
	  }
	| { readonly kind: 'none' }
	| { readonly kind: 'pending' }
	/**
	 * `request` says that it shows a part of a subagent's request, which nothing here can answer, and
	 * `screen` is what it shows, absent where the Session does not tell.
	 */
	| {
			readonly kind: 'unknown';
			readonly request: boolean;
			readonly screen?: AgentScreen | undefined;
			readonly exitArmed?: boolean | undefined;
	  };

/**
 * Why Orchbee did not do it, or stopped partway: the Session's reasons, the terminal no longer the
 * one the person saw, the Session out of reach, or text the terminal does not take, which is too long
 * or holds a control character.
 */
export type LiveInterfaceRefusal =
	| 'agent-gone'
	| 'busy'
	| 'draft-present'
	| 'no-effect'
	| 'not-delivered'
	| 'person-typed'
	| 'state-changed'
	| 'terminal-changed'
	| 'terminal-too-old'
	| 'too-long'
	| 'turn-running'
	| 'unavailable'
	| 'unknown-command'
	| 'unknown-screen'
	| 'unsendable'
	| 'unsupported';

/** A refusal, before a key that mattered went. */
export interface LiveRefused {
	readonly kind: 'refused';
	readonly reason: LiveInterfaceRefusal;
}

/**
 * What came of an intent: the Agent's screen showed it done, with what the Agent printed to a
 * command that opens nothing, which no record of its holds; Orchbee refused; or the keys went and
 * their effect never showed, so it may or may not have happened.
 */
export type LiveInterfaceOutcome =
	| { readonly kind: 'confirmed'; readonly answer: string | null }
	| LiveRefused
	| { readonly kind: 'unknown' };

/** What came of an intent, with the texts it took out of the Agent's input box and queue, in order. */
export interface LiveInterfaceReply {
	readonly outcome: LiveInterfaceOutcome;
	readonly displaced: readonly string[];
}

/**
 * Carries out one intent on the screen of the Agent whose conversation this is; `known` are texts
 * the conversation holds itself that the Agent's input box or queue may hold too, by which one that
 * shows only in part is told.
 */
export type LiveInterfaceAct = (
	intent: LiveInterfaceIntent,
	known: readonly string[],
) => Promise<LiveInterfaceReply>;

/** The intents an act takes beyond those it always does. */
export interface LiveIntentsTaken {
	/** The Agent's commands, which a message that starts with one then runs. */
	readonly commands: boolean;
	/** The person's Ctrl+C, and its being taken back. */
	readonly controlC: boolean;
	/** An answer to the Agent's question whether to trust its folder, which a card then gives. */
	readonly trust: boolean;
}
