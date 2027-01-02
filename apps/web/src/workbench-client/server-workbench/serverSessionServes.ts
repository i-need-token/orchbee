/**
 * The one table from a `client-server` capability to the window actions that need it, as the TUI's
 * `session_capabilities.rs` keeps its own. A Session whose handshake lacks a capability disables
 * only those actions, which show as unavailable with their reason and never send their request;
 * every other action and the connection stay.
 */

/** A window action that only a Session listing a certain capability can serve. */
type ServerSessionAction =
	| 'acknowledge-agent-completion'
	| 'change-machine'
	| 'check-for-updates'
	| 'check-worktree-removals'
	| 'choose-agent-start'
	| 'list-agent-commands'
	| 'list-earlier-conversations'
	| 'manage-child-terminals'
	| 'name-machine-home'
	| 'place-worktrees-by-rule'
	| 'follow-agent-confirmations'
	| 'follow-agent-conversations'
	| 'follow-agent-conversations-on-machines'
	| 'follow-available-updates'
	| 'follow-quota-resumes'
	| 'follow-terminal-runtime'
	| 'follow-update-phases'
	| 'hold-agent-drafts'
	| 'keep-navigation-icons'
	| 'open-file-sessions'
	| 'open-files-beside'
	| 'open-local-pages'
	| 'read-busy-terminals'
	| 'release-machines'
	| 'report-client-kind'
	| 'send-agent-first-message'
	| 'show-processes'
	| 'show-usage'
	| 'start-agents-in-terminals'
	| 'transfer-terminal-files'
	| 'type-control-c'
	| 'use-agent-interfaces'
	| 'use-web-pages'
	| 'work-in-several-repositories';

/** Every capability this build's `client-server` offer lists, with the window actions that need it. */
const NEEDED_BY: readonly (readonly [string, readonly ServerSessionAction[]])[] = [
	// A double-click marks a finished Agent's turn as seen only where it is listed.
	['agent-completion-acknowledge', ['acknowledge-agent-completion']],
	// The window reads and changes how the Server answers Agent confirmations only where it is listed.
	['agent-confirmation', ['follow-agent-confirmations']],
	// A Panel whose Agent runs on another machine offers its conversation view only where it is listed;
	// elsewhere it shows the terminal alone.
	['agent-conversation-machines', ['follow-agent-conversations-on-machines']],
	// A Panel running an Agent offers its conversation view only where it is listed.
	['agent-conversation-record', ['follow-agent-conversations']],
	// Panels, their Tabs and the Agent lists name an Agent's terminal by its conversation's title only
	// where it is listed; elsewhere the Session sends no title, and they name it as before.
	['agent-conversation-title', []],
	// Start Agent opens a new conversation's page before its Agent starts, on a device that shows
	// conversations, only where it is listed; elsewhere the Agent starts at once, as in a terminal.
	['agent-drafts', ['hold-agent-drafts']],
	// A conversation's "/" menu lists the Agent's commands, which then go to the Agent as commands,
	// only where it is listed; elsewhere it lists only the commands the conversation does itself.
	['agent-command-list', ['list-agent-commands']],
	// A conversation lists the Agent's earlier conversations only where it is listed; elsewhere it
	// offers none, and never opens the Agent's own list.
	['agent-earlier-conversations', ['list-earlier-conversations']],
	// Ctrl+C in a conversation goes to its Agent only where it is listed; elsewhere the Session takes
	// none, nor tells when the next one ends the Agent.
	['agent-exit-hint', ['type-control-c']],
	// Only the CLI's recent Agent read asks for the input area.
	['agent-input-area', []],
	// A conversation shows what its Agent's screen asks of the person and the pages it opens, sends to
	// the Agent, answers it and works in its pages only where it is listed; elsewhere it is only read,
	// and shows what the Agent's record holds.
	['agent-interface', ['use-agent-interfaces']],
	// A Panel keeps its new conversation's name while the Agent its start ran goes on only where it
	// is listed; elsewhere the Session sends no such Agent, and the Panel follows its terminal's title.
	['agent-new-conversation', []],
	// Only the CLI tells the Session which Agent started which, and asks for the last answer of one
	// and for messages that came during a wait.
	['agent-orchestration', []],
	// A terminal whose Agent stopped at its usage limit says whether it goes on by itself, and lets a
	// person change that, only where it is listed; elsewhere it says nothing about it.
	['agent-quota-resume', ['follow-quota-resumes']],
	// A conversation shows the person's own status line, and what a screen it cannot read shows, only
	// where it is listed; elsewhere the Session sends no rows, and it shows neither.
	['agent-screen-rows', []],
	// A new conversation offers the Agent's models and modes before it starts only where it is listed;
	// elsewhere the Agent starts as its launch settings say.
	['agent-start-choices', ['choose-agent-start']],
	// A new conversation hands its first message to the Agent as it starts, and answers its folder
	// trust prompt, only where it is listed.
	['agent-start-message', ['send-agent-first-message']],
	// An Agent row says how long its state has lasted only where it is listed; elsewhere the Session
	// sends no time, and the row says none.
	['agent-state-since', []],
	// A terminal's menus start an Agent in the terminal they stand for only where it is listed;
	// elsewhere they have no such row.
	['agent-typed-start', ['start-agents-in-terminals']],
	['child-terminal-actions', ['manage-child-terminals']],
	// The window tells the Session it is a Desktop window, which the CLI then names, only where it is
	// listed.
	['client-kind', ['report-client-kind']],
	// Main's Update reads it itself, before a switch.
	['compatibility-window', []],
	// A new Workspace beside one on another machine learns that machine's home only where it is
	// listed; elsewhere it opens in that one's folder, and the folder field expands no `~` there.
	['current-directory-home', ['name-machine-home']],
	// Open Preview to the Side puts a new preview in a Panel beside the file only where it is listed;
	// elsewhere it opens in a Tab of its own.
	['file-content-split', ['open-files-beside']],
	// The File Bar opens file sessions only where it is listed.
	['files', ['open-file-sessions']],
	// Every level changes the machine it runs on only where it is listed.
	['machine-placement', ['change-machine']],
	// Removing a saved machine asks the Session to release it first only where it is listed;
	// elsewhere the record goes, and the Session's terminals there keep running.
	['machine-release', ['release-machines']],
	// A Project and a Workspace offer Change Icon…, and every place that names one shows the icon
	// chosen for it, only where it is listed; elsewhere each shows as it does without a choice.
	['navigation-icons', ['keep-navigation-icons']],
	// Only the TUI's start in the focused Panel needs it, which the window lacks.
	['prompt-gated-input', []],
	// A paste or drop of files into a terminal on another machine sends copies there only where it
	// is listed; elsewhere it types this computer's paths, and an image alone sends the image key.
	['terminal-file-transfer', ['transfer-terminal-files']],
	// The terminal surface follows the Session's terminal-runtime read only where it is listed.
	['terminal-runtime', ['follow-terminal-runtime']],
	// The window learns of a newer version nothing has downloaded, and Check for updates only checks
	// while automatic download is off, only where it is listed; elsewhere a check also downloads.
	['update-available', ['follow-available-updates']],
	['update-check', ['check-for-updates']],
	// Check for updates follows a run's download and install, and names a failure's phase, only
	// where it is listed; elsewhere a run shows Checking until it ends.
	['update-phases', ['follow-update-phases']],
	// The Area commands ask serverServesAreaCommands, which reads it itself.
	['workbench-areas', []],
	// A file opens as a web page only where it is listed; elsewhere nothing offers to, and each
	// Workspace shows without the pages that show one.
	['workbench-local-pages', ['open-local-pages']],
	// The page of ports and processes opens, and lists what runs, only where it is listed; elsewhere
	// each Workspace shows without it.
	['workbench-processes', ['show-processes']],
	// The usage page opens, and asks each machine what its Agents used, only where it is listed;
	// elsewhere each Workspace shows without it.
	['workbench-usage', ['show-usage']],
	// Without it, each Workspace shows without its web pages, closing what holds one is refused, and
	// Settings shows no page setting.
	['workbench-web-pages', ['use-web-pages']],
	// The question before a Workspace goes to another machine names the terminals that run something
	// and stay only where it is listed; elsewhere it says that such terminals stay.
	['workspace-idle', ['read-busy-terminals']],
	// A new worktree without a path goes where the Session's `worktrees.path` rule puts it only where
	// it is listed; elsewhere this window places it under the folder the Session's configuration
	// names, if any, and the location line and its setting stay hidden.
	['worktrees-path', ['place-worktrees-by-rule']],
	// Close and Remove Worktree… names the uncommitted files the removal would discard and offers to
	// delete the branch only where it is listed; elsewhere it asks as before and keeps the branch.
	['worktree-branch-removal', ['check-worktree-removals']],
	// The Session reads it itself: elsewhere a running operation counts no files, and a removal that
	// a program holds up names neither the file nor the program.
	['worktree-progress', []],
	// The rows that start work list every repository in reach with its branches, and make, open and
	// remove the worktrees of several at once, only where it is listed; elsewhere they know the
	// checkouts of the one repository the Workspace stands in.
	['worktree-sets', ['work-in-several-repositories']],
	// Settings and the worktree form read its entries from the settings snapshot, which carries
	// them only where it is listed; elsewhere Settings lists no repository.
	['worktree-repositories', []],
];

/**
 * Whether `action` is available under the capabilities the Session's handshake negotiated. Unlike
 * the TUI, which reads its own handshake, the window knows them only from Main's start answer, so
 * an unknown answer (null) serves nothing: a request a Session may not know is never sent.
 */
export function serverSessionServes(
	negotiated: readonly string[] | null,
	action: ServerSessionAction,
): boolean {
	if (negotiated === null) return false;
	return NEEDED_BY.every(
		([capability, actions]) => !actions.includes(action) || negotiated.includes(capability),
	);
}
