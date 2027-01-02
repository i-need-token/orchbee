//! The one table from a `client-server` capability to the TUI actions that need it. A Session whose
//! handshake answer lacks a capability disables only those actions, which show as unavailable with
//! their reason before invocation; every other action and the connection stay. The action's own
//! owner still checks the answer again at its effect boundary.

use orchbee_connection_handshake::{
    AGENT_COMMAND_LIST, AGENT_COMPLETION_ACKNOWLEDGE, AGENT_CONFIRMATION,
    AGENT_CONVERSATION_MACHINES, AGENT_CONVERSATION_RECORD, AGENT_CONVERSATION_TITLE, AGENT_DRAFTS,
    AGENT_EARLIER_CONVERSATIONS, AGENT_EXIT_HINT, AGENT_INPUT_AREA, AGENT_INTERFACE,
    AGENT_NEW_CONVERSATION, AGENT_ORCHESTRATION, AGENT_PROVIDER_DOUBAO, AGENT_QUOTA_RESUME,
    AGENT_SCREEN_ROWS, AGENT_START_CHOICES, AGENT_START_MESSAGE, AGENT_STATE_SINCE,
    AGENT_TYPED_START, CHILD_TERMINAL_ACTIONS, CHILD_TERMINAL_LABEL, CLIENT_KIND,
    COMPATIBILITY_WINDOW, CONFIGURED_COMMAND_SOURCE_EXITED, CURRENT_DIRECTORY_HOME, CapabilitySet,
    ENDED_BEFORE_RESTART, FILE_CONTENT_SPLIT, FILES, FILES_EDIT, FILES_GRAPH, FILES_HISTORY,
    FILES_LINE_COUNTS, FILES_SEARCH, FILES_TERMINAL, LAUNCH_FAILURE_CAUSE, MACHINE_DISCONNECTED,
    MACHINE_PLACEMENT, MACHINE_RELEASE, MANAGED_FISH, NAVIGATION_ICONS, PROJECT_IDENTITY,
    PROMPT_GATED_INPUT, RECONNECT, STREAM_OUTCOME_UNKNOWN, TERMINAL_FILE_TRANSFER, TERMINAL_FOCUS,
    TERMINAL_LIMIT_REACHED, TERMINAL_RUNTIME, TERMINAL_RUNTIME_HUB_ELEVATED,
    TERMINAL_RUNTIME_MACHINE_UPDATES, TERMINAL_RUNTIME_MACHINES, TERMINAL_RUNTIME_STOPS,
    UNBOUNDED_CHILD_TERMINALS, UPDATE_AVAILABLE, UPDATE_CHECK, UPDATE_PHASES, WORKBENCH_AREAS,
    WORKBENCH_LOCAL_PAGES, WORKBENCH_PROCESSES, WORKBENCH_USAGE, WORKBENCH_WEB_PAGES,
    WORKSPACE_GIT_CHANGES, WORKSPACE_IDLE, WORKTREE_BRANCH_REMOVAL, WORKTREE_PROGRESS,
    WORKTREE_REPOSITORIES, WORKTREE_SETS, WORKTREES_PATH,
};

/// A TUI action that only a Session listing a certain capability can serve.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SessionAction {
    /// The Start Agent picker's start in the focused Panel, which types the start line at a
    /// confirmed prompt. Its other places have the Server start the Agent in a new shell.
    StartInThisPanel,
    /// About's Check for updates, which asks the Session Server to run its update job now.
    CheckForUpdates,
    /// A double-click on a finished Agent's sidebar row, which tells the Session the person saw it
    /// finish, as typing into its terminal does.
    AcknowledgeAgentCompletion,
    /// Starting an Agent in a child shell and closing exactly one child.
    ChildTerminalActions,
    /// Change machine at every level of a Session where remote nodes run.
    ChangeMachine,
}

/// Every capability this build's `client-server` offer lists, with the TUI actions that need it,
/// those a release switch withholds included.
const NEEDED_BY: &[(&str, &[SessionAction])] = &[
    // The TUI shows an Agent's terminal itself, where a person types its `/` commands directly.
    (AGENT_COMMAND_LIST, &[]),
    // Without it, a double-click on a finished Agent's row only opens the Agent; typing into its
    // terminal still acknowledges it.
    (
        AGENT_COMPLETION_ACKNOWLEDGE,
        &[SessionAction::AcknowledgeAgentCompletion],
    ),
    // The confirmations follower reads it itself: without it, the TUI asks for no confirmation
    // rows and shows no offer, menu entry or reason for them.
    (AGENT_CONFIRMATION, &[]),
    // The TUI shows an Agent's terminal itself, on whichever machine it runs.
    (AGENT_CONVERSATION_MACHINES, &[]),
    // The TUI shows an Agent's terminal itself and has no conversation view to follow a record.
    (AGENT_CONVERSATION_RECORD, &[]),
    // The Server reads it itself: without it, a terminal whose Agent's conversation has a title is
    // named as before, by its terminal.
    (AGENT_CONVERSATION_TITLE, &[]),
    // The Server reads it itself: without it, a Panel that holds an Agent's start shows as one
    // without a terminal. With it, the TUI names the held start and offers Close; only Desktop's
    // conversation view starts it.
    (AGENT_DRAFTS, &[]),
    // Only Desktop's conversation view lists an Agent's earlier conversations; the TUI shows the
    // Agent's own list in its terminal.
    (AGENT_EARLIER_CONVERSATIONS, &[]),
    // The TUI shows an Agent's terminal itself, where a person's Ctrl+C goes to the Agent directly
    // and the Agent says what the next one does.
    (AGENT_EXIT_HINT, &[]),
    // Only the CLI's recent Agent read asks for the input area, and it reads without one.
    (AGENT_INPUT_AREA, &[]),
    // The TUI shows an Agent's terminal itself, where a person types into the Agent directly.
    (AGENT_INTERFACE, &[]),
    // The Server reads it itself: without it, a Tab a draft's start opened is named by its terminal
    // while the Agent runs, as any terminal is, rather than by its new conversation.
    (AGENT_NEW_CONVERSATION, &[]),
    // Only the CLI tells the Session which Agent started which, and asks for the last answer of one
    // and for messages that came during a wait.
    (AGENT_ORCHESTRATION, &[]),
    // The Server reads it itself: without it, the Agent catalog lists no Doubao CLI, so the Start
    // Agent picker offers none.
    (AGENT_PROVIDER_DOUBAO, &[]),
    // The quota resumes follower reads it itself: without it, the TUI asks for no rows and says
    // nothing about an Agent that stopped at its usage limit.
    (AGENT_QUOTA_RESUME, &[]),
    // The TUI shows an Agent's terminal itself, where the person's status line and every screen of
    // the Agent's stand as the Agent draws them.
    (AGENT_SCREEN_ROWS, &[]),
    // The TUI starts an Agent with its configured launch arguments and sends no first message;
    // a person types into the Agent's terminal directly.
    (AGENT_START_CHOICES, &[]),
    (AGENT_START_MESSAGE, &[]),
    // The TUI's Agent rows say no time for a state: it reads the time a checkpoint carries and
    // shows none, where the desktop window's rows say how long the state has lasted.
    (AGENT_STATE_SINCE, &[]),
    // Only the desktop window asks the Session to type an Agent's start into a running terminal;
    // the Start Agent picker's this Panel types that line itself, which `prompt-gated-input` admits.
    (AGENT_TYPED_START, &[]),
    (
        CHILD_TERMINAL_ACTIONS,
        &[SessionAction::ChildTerminalActions],
    ),
    // Only the command line names a new child terminal; the TUI's children are named
    // automatically, with or without it.
    (CHILD_TERMINAL_LABEL, &[]),
    // The control lane reads it itself: it names this view a TUI only where it is listed.
    (CLIENT_KIND, &[]),
    // Update reads it itself: without it, a press waits instead of leaving for the new version.
    (COMPATIBILITY_WINDOW, &[]),
    // The Server reads it itself: without it, a command from an exited Panel is refused as
    // unavailable instead of naming the exited terminal.
    (CONFIGURED_COMMAND_SOURCE_EXITED, &[]),
    // New Workspace reads it itself: without it, a Workspace beside one on another machine starts
    // in that one's folder even where the machine no longer has it, and the directory box expands
    // no `~` there.
    (CURRENT_DIRECTORY_HOME, &[]),
    // The Server reads it itself: without it, a terminal that had ended before a restart shows
    // as one that has not started, with nothing to reopen it.
    (ENDED_BEFORE_RESTART, &[]),
    // The TUI has no file viewer and opens no file content, beside a Panel or anywhere else.
    (FILE_CONTENT_SPLIT, &[]),
    // The TUI has no File Bar and opens no File Bar stream, with or without them.
    (FILES, &[]),
    (FILES_EDIT, &[]),
    (FILES_GRAPH, &[]),
    (FILES_HISTORY, &[]),
    (FILES_LINE_COUNTS, &[]),
    (FILES_SEARCH, &[]),
    (FILES_TERMINAL, &[]),
    // The Server reads it itself: without it, a terminal whose folder kept it from starting
    // fails without naming that folder or why.
    (LAUNCH_FAILURE_CAUSE, &[]),
    // The Server reads it itself: without it, a terminal created on a machine a person
    // disconnected is refused as no-compatible-worker instead of saying how to connect it.
    (MACHINE_DISCONNECTED, &[]),
    // The TUI names no machine for a new Tab, split or child terminal, which then takes its
    // parent's machine, with or without it.
    (MACHINE_PLACEMENT, &[SessionAction::ChangeMachine]),
    // Removing a machine reads it itself: without it, the machine's record goes without the
    // Session's release, and the Session's terminals there keep running.
    (MACHINE_RELEASE, &[]),
    // The Server reads it itself: without it, a fish given Orchbee's managed startup reads as
    // another program, in which the TUI starts no Agent.
    (MANAGED_FISH, &[]),
    // The TUI draws no icon for a Project or a Workspace and offers no chooser, so it sends no
    // `workbench.navigation-icons` request.
    (NAVIGATION_ICONS, &[]),
    // Only a random Project identity joins Projects of different Sessions, and a Session without
    // it allocates none; the TUI names no Project identity of its own.
    (PROJECT_IDENTITY, &[]),
    (PROMPT_GATED_INPUT, &[SessionAction::StartInThisPanel]),
    // The Server reads it itself: without it, a restart refuses while this Client is connected.
    (RECONNECT, &[]),
    // The connection reads it itself: without it, an intent that fails after it ran ends the
    // connection instead of closing its own stream as unknown.
    (STREAM_OUTCOME_UNKNOWN, &[]),
    // The image paste reads it itself: without it, an image pasted alone sends the Agent's image
    // key, as it does into a terminal on this computer.
    (TERMINAL_FILE_TRANSFER, &[]),
    // The Server reads it itself: without it, a command line's focus on one exact terminal is
    // refused as unsupported instead of reaching this TUI.
    (TERMINAL_FOCUS, &[]),
    // The Server reads it itself: without it, a create past the terminal limit is refused as
    // server-busy instead of asking to close some terminals.
    (TERMINAL_LIMIT_REACHED, &[]),
    // The terminal-runtime follower reads it itself: without it, the TUI keeps its own recovery.
    (TERMINAL_RUNTIME, &[]),
    // The Server reads it itself: without it, a machine whose hub an Orchbee running as
    // administrator keeps reads reconnecting, and the status line names no such Orchbee.
    (TERMINAL_RUNTIME_HUB_ELEVATED, &[]),
    // The Server reads it itself: without it, a machine being updated or needing an update reads
    // reconnecting, and the status line names no update.
    (TERMINAL_RUNTIME_MACHINE_UPDATES, &[]),
    // The Server reads it itself: without it, the terminal runtime names no machine whose remote
    // node serves none of its terminals.
    (TERMINAL_RUNTIME_MACHINES, &[]),
    // The Server reads it itself: without it, the terminal runtime names no Presentation whose
    // terminal a machine stopped.
    (TERMINAL_RUNTIME_STOPS, &[]),
    // The Server reads it itself: without it, each Panel shows only its first 16 child terminals.
    // A Session without it holds no more, refusing a child terminal past them as not applied.
    (UNBOUNDED_CHILD_TERMINALS, &[]),
    // About's check asks for no version that is not downloaded: its press runs the whole job, as
    // it does without this capability.
    (UPDATE_AVAILABLE, &[]),
    (UPDATE_CHECK, &[SessionAction::CheckForUpdates]),
    // About's check reads it itself: without it, a run shows Checking until it ends and a failure
    // names no phase.
    (UPDATE_PHASES, &[]),
    // Every Area command asks `serves_area_commands`, which reads it itself: without it, the TUI
    // offers none of them, and the Server shows it each Workspace's first Area of Tabs alone and
    // each Panel's first terminal.
    (WORKBENCH_AREAS, &[]),
    // The Server reads it itself: without it, each Workspace shows without the pages that show a
    // file, which the TUI shows as a card like any other page.
    (WORKBENCH_LOCAL_PAGES, &[]),
    // The Ports & Processes page reads it itself through `serves_processes`: without it, no menu
    // offers the page, and the Server shows each Workspace without one.
    (WORKBENCH_PROCESSES, &[]),
    // The usage page reads it itself through `serves_usage`: without it, no menu offers the page,
    // and the Server shows each Workspace without one.
    (WORKBENCH_USAGE, &[]),
    // The Server reads it itself: without it, each Workspace shows without its web pages, and
    // closing what holds one is refused. The TUI shows a page as a card, as it shows a file, and
    // reads it through `serves_web_pages` before a clicked web address goes anywhere but the
    // system browser.
    (WORKBENCH_WEB_PAGES, &[]),
    // The Server reads it itself: without it, a Workspace's Git answer carries no line counts,
    // and its sidebar row shows none.
    (WORKSPACE_GIT_CHANGES, &[]),
    // The command line reads it for a Workspace's close or move: without it, the move says it
    // could not check what runs in the Workspace and asks. The TUI reads it itself before a
    // Workspace's change of machine: without it, its question says which terminals go along by their
    // rule instead of by name.
    (WORKSPACE_IDLE, &[]),
    // The Worktree removal decision reads it itself: without it, the decision names no
    // uncommitted files, offers no branch to delete and keeps the branch, as it always did.
    (WORKTREE_BRANCH_REMOVAL, &[]),
    // The Server reads it itself: without it, a running operation shows no count of files, and a
    // removal that a program holds up names neither the file nor the program.
    (WORKTREE_PROGRESS, &[]),
    // The Server reads it itself: without it, its settings name no repository's own values, and the
    // New Worktree form shows those for every repository.
    (WORKTREE_REPOSITORIES, &[]),
    // What starts and removes worktrees reads it itself through `serves_worktree_sets`: without it,
    // the TUI knows one repository at a time, lists the checkouts on disk as the branches to open,
    // and offers no second repository.
    (WORKTREE_SETS, &[]),
    // The Server reads it itself: without it, its configuration names the sealed folder, if any,
    // under which the New Worktree form places a checkout itself; the form shows no location and
    // Settings no Worktree location row.
    (WORKTREES_PATH, &[]),
];

/// Whether `action` is available under the Session's handshake answer. Without an answer, as
/// before the first connection is promoted, nothing is known to be missing.
pub fn serves(answer: Option<&CapabilitySet>, action: SessionAction) -> bool {
    answer.is_none_or(|answer| {
        NEEDED_BY
            .iter()
            .filter(|(_, actions)| actions.contains(&action))
            .all(|(capability, _)| answer.contains(capability))
    })
}

/// Whether the Session serves the Area commands: moving and closing a Panel's contents, floating a
/// Panel, and merging or closing a floating window. Every Area command this TUI sends asks here
/// first. Only an answer that lists `workbench-areas` serves them: without an answer, as before the
/// first connection is promoted, the Server's projection is not known yet, so none is offered.
pub fn serves_area_commands(answer: Option<&CapabilitySet>) -> bool {
    answer.is_some_and(|answer| answer.contains(WORKBENCH_AREAS))
}

/// Whether the Session serves web pages: opening one beside a terminal, in a floating window or in
/// a new Tab, and the settings that steer them. Only an answer that lists `workbench-web-pages`
/// serves them; until then a clicked web address opens in the system browser, as it always did.
pub fn serves_web_pages(answer: Option<&CapabilitySet>) -> bool {
    answer.is_some_and(|answer| answer.contains(WORKBENCH_WEB_PAGES))
}

/// Whether the Session serves the Ports & Processes page and what acts on its rows. Only an answer
/// that lists `workbench-processes` does.
pub fn serves_processes(answer: Option<&CapabilitySet>) -> bool {
    answer.is_some_and(|answer| answer.contains(WORKBENCH_PROCESSES))
}

/// Whether the Session serves the usage page and answers what its machines' Agents used. Only an
/// answer that lists `workbench-usage` does.
pub fn serves_usage(answer: Option<&CapabilitySet>) -> bool {
    answer.is_some_and(|answer| answer.contains(WORKBENCH_USAGE))
}

/// Whether the Session surveys the repositories in reach, and makes, opens and removes the
/// worktrees of several as one. Only an answer that lists `worktree-sets` does.
pub fn serves_worktree_sets(answer: Option<&CapabilitySet>) -> bool {
    answer.is_some_and(|answer| answer.contains(WORKTREE_SETS))
}

#[cfg(test)]
mod tests;
