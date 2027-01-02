//! The Rust mirror of the generation registry `schemas/connection/v1/connections.json`, checked
//! by the registry conformance test, and this build's development fingerprints, which `build.rs`
//! computes from the registry's input directories.

use crate::{CapabilityName, CapabilitySet, ContractName, Fingerprint, GenerationRange};

include!(concat!(env!("OUT_DIR"), "/fingerprints.rs"));

/// The capability both connections negotiate before a send may ask for a confirmed idle
/// prompt. A peer without it gets no gated send and no ungated fallback.
pub const PROMPT_GATED_INPUT: &str = "prompt-gated-input";

/// The `worker-host` capability of the first Hosts that served `ScreenGatedKeyInput`, sealed with
/// 0.1.0-beta.22. Such a Host counts the cleanup of every attachment that goes away as a person's
/// input, so a key sent from a send's own attachment is refused for good after one refusal. No
/// Worker offers this name or sends a gated key under it; it stays declared because `worker-host`
/// changes only by addition.
pub const SCREEN_GATED_INPUT: &str = "screen-gated-input";

/// The `worker-host` capability before a Worker may send a `ScreenGatedKeyInput`: the Host types
/// it only on the frame it names, and an attachment that goes away holding no key and no mouse
/// button leaves no person's input. A Host without it gets no gated key and no ungated fallback.
pub const SCREEN_GATED_SEND: &str = "screen-gated-send";

/// The `worker-host` capability before a Worker may ask a Host, beside a terminal's process sample,
/// for what those processes said with the Program Resume Protocol (OSC 7577). A Host without it
/// gives no terminal a token, so no program there says anything.
pub const RESUME_EVIDENCE: &str = "resume-evidence";

/// The `worker-host` capability for reading one terminal's current lifecycle in one exchange.
pub const TERMINAL_LIFECYCLE_READ: &str = "terminal-lifecycle-read";

/// The `worker-host` capability for reading the processes and listening ports of a Host's terminals
/// together and ending one of those processes. A terminal in a Host without it is listed without
/// them.
pub const TERMINAL_PROCESSES: &str = "terminal-processes";

/// The `worker-host` capability before a Host may add `reason` to a `spawn-failed` typed failure:
/// the terminal's working directory was missing, not a directory, or could not be opened. A Worker
/// without it reads the failure without a reason, as its own release did.
pub const SPAWN_FAILURE_REASON: &str = "spawn-failure-reason";

/// The `worker-host` and `client-server` capability of a peer that reads the launch kind
/// `managed-fish` in a terminal's process information. A Host, and the Server for a Client, names
/// that kind `other` to a peer without it, which reads the terminal as another program's, as its
/// own release did.
pub const MANAGED_FISH: &str = "managed-fish";

/// The `worker-host` capability before a Worker may mark a `PasteAutoInput` as a clipboard paste
/// or send a `PasteFileInput`: while the program has Kitty paste events (mode 5522) on, the Host
/// offers such a paste as a paste event and answers the program's read only from it.
pub const PASTE_EVENTS: &str = "paste-events";

/// The additional `worker-host` capability for a screen-gated prompt line.
pub const SCREEN_GATED_PROMPT: &str = "screen-gated-prompt";

/// The `worker-host` capability of the Hosts of 0.1.0-beta.35, whose `RegionGatedKeyInput` numbers
/// its keys otherwise: Enter there types a 1. No Worker offers this name and no later Host lists
/// it; it stays declared so that no other contract takes it.
pub const REGION_GATED_INPUT: &str = "region-gated-input";

/// The `worker-host` capability before a Worker may send a `RegionGatedKeyInput`: the Host types
/// one key of its fixed set, or one bracketed paste, only while the rows it names still read as
/// they did, on a frame drawn after the last gated key, for the same process, and with no person's
/// input since the request began. A Host without it gets no such key and no ungated fallback.
pub const REGION_GATED_SEND: &str = "region-gated-send";

/// The `client-server` capability before a Client may ask physical Explain to place the Agent's
/// input area. A Server without it never receives the flag.
pub const AGENT_INPUT_AREA: &str = "agent-input-area";

/// The `client-server` capability before a Client may work with the interface the Agent in a
/// Presentation's terminal shows. The `interface` Panel Agent stream carries it as a surface while
/// the Client shows that conversation, and the `interface-act` action carries out one intent of a
/// person on it, such as sending a message or answering a question, and answers how that ended. A
/// Client without it reads no surface and offers no such action.
pub const AGENT_INTERFACE: &str = "agent-interface";

/// The names under which the Servers of 0.1.0-beta.35 serve `interface-act` and the `interface`
/// stream in an earlier shape, which no window of that release used. No build lists them since;
/// they stay declared so that no other contract takes them.
pub const AGENT_INTERFACE_ACTIONS: &str = "agent-interface-actions";
pub const AGENT_INTERFACE_SURFACE: &str = "agent-interface-surface";

/// The `client-server` capability before a Client may send `agentChoices` beside an Agent start,
/// the model, mode and earlier conversation a person chose for that one run, and the
/// `start-options` `workbench.agent-lookup` that lists them. A Client without it starts the Agent
/// with its configured launch arguments alone.
pub const AGENT_START_CHOICES: &str = "agent-start-choices";

/// The `client-server` capability before a Client may send `agentMessage` beside an Agent start,
/// the person's first message, which the Server holds in memory and types once the Agent takes it;
/// under [`AGENT_INTERFACE`] the `interface` stream then tells how it stands in `start`, and the
/// `trust` intent answers a folder trust prompt. A Client without it sends the first message
/// itself. A message of more than 6,144 bytes goes only to a Server that lists [`AGENT_INTERFACE`]
/// too: the Servers of 0.1.0-beta.35 refuse it.
pub const AGENT_START_MESSAGE: &str = "agent-start-message";

/// The `client-server` capability before a Client may send the `commands` `workbench.agent-lookup`
/// and the `command` intent, which runs one of the Agent's `/` commands. A Client without it
/// offers no command list.
pub const AGENT_COMMAND_LIST: &str = "agent-command-list";

/// The `client-server` capability before a Client may send the `conversations`
/// `workbench.agent-lookup`, which lists the Agent's earlier conversations in a folder from the
/// Agent's own records: each by its id, its title and when it was last active, the newest first.
/// A Client without it offers no list of its own.
pub const AGENT_EARLIER_CONVERSATIONS: &str = "agent-earlier-conversations";

/// The `client-server` capability before a Client may create an Agent draft, a Tab or split whose
/// Presentation holds an Agent's start until a person starts it, and send
/// `panel.update-agent-draft` and `panel.start-agent-draft`. A Server lists it only beside
/// `agent-start-choices` and `agent-start-message`, and sends a Presentation's `agentDraft` and the
/// `rows` of a start that went back to its draft only to a Client that lists it; any other Client
/// sees a draft's Presentation as unbound.
pub const AGENT_DRAFTS: &str = "agent-drafts";

/// The `client-server` capability before a Server sends a Presentation's `conversationTitle`: the
/// title of the conversation the Agent in its terminal holds, which names the terminal while that
/// Agent runs there. Any other Client reads that Presentation without it and names it as before.
pub const AGENT_CONVERSATION_TITLE: &str = "agent-conversation-title";

/// The `client-server` capability before a Server sends a Presentation's `newConversation`: the
/// Agent a draft's start runs in its terminal, which names the Presentation after a new
/// conversation with it from that start until the Agent exits or the start fails. Any other Client
/// reads that Presentation without it and names it as any terminal.
pub const AGENT_NEW_CONVERSATION: &str = "agent-new-conversation";

/// The `client-server` capability before a Server sends a state checkpoint's `displayStateSince`:
/// when the Agent began to show its display state, by the Server's clock, in the rows a `states`
/// read answers. Any other Client reads each checkpoint without it and says no time for the state.
pub const AGENT_STATE_SINCE: &str = "agent-state-since";

/// The `client-server` capability before a Client may send the `typed-start` Panel Agent action,
/// which has the Server type an Agent's start, with the person's launch settings, at the idle
/// prompt of a terminal that already runs. A Client without it types that line itself through
/// `prompt-gated-input`, or offers no start in a running terminal.
pub const AGENT_TYPED_START: &str = "agent-typed-start";

/// The `client-server` capability before a Client may send `workbench.navigation-icons`: the
/// Session keeps the icon a person chose for a Project or a Workspace, its picture included, and
/// gives every such Client the choices as they change. A Client without it sends no such request
/// and draws automatic icons; a Client that meets a Server without it offers no chooser, because
/// nothing would keep the choice.
pub const NAVIGATION_ICONS: &str = "navigation-icons";

/// The `client-server` capability before a Server names Doubao CLI, which joined the startable
/// Agent catalog after a release sealed it: in a row or the Recent list of
/// `workbench.agent-catalog`, in a Presentation's Agent start failure, or in a
/// `workbench.panel-agent` identity, anchor or screen explanation. A Client without it reads each
/// as its own release did: no such row or failure, no Agent in a Doubao CLI process, and no
/// explanation of its screen. A CLI starts Doubao CLI only in a Session whose Server lists it,
/// since a Server without it does not know that provider.
pub const AGENT_PROVIDER_DOUBAO: &str = "agent-provider-doubao";

/// The `client-server` capability before a Server sends, in an `interface` outcome, the rows of the
/// person's own status line in the Agent's screen, and the rows of a screen it does not read with
/// the Agent's release. Any other Client reads each outcome without them, as before.
pub const AGENT_SCREEN_ROWS: &str = "agent-screen-rows";

/// The `client-server` capability before a Server says, in an `interface` outcome, that the next
/// Ctrl+C ends the Agent, and before a Client may send the `interface-act` intents `control-c`, the
/// person's key in a conversation view, and `disarm-exit`, which takes back what the last one did. A
/// Client without it reads each outcome as before; one whose Server lacks it hands no Ctrl+C on.
pub const AGENT_EXIT_HINT: &str = "agent-exit-hint";

/// The `client-server` capability that marks a Session of the first automatic-update release or
/// later, which keeps the compatibility window, so a newer Client may join it. Every build from
/// that release lists it in [`ConnectionKind::capabilities`], and the registry records that
/// release as its `addedIn`.
pub const COMPATIBILITY_WINDOW: &str = "compatibility-window";

/// The `client-server` capability before a Client may read `workbench.terminal-runtime`, the
/// Session's Serving, Reconnecting, or Given-up state while the Server replaces a lost Worker. A
/// Client whose Server lacks it never sends the read.
pub const TERMINAL_RUNTIME: &str = "terminal-runtime";
/// The `client-server` capability before a Server's `workbench.terminal-runtime` answers name each
/// machine whose remote node serves none of the Session's terminals there now, with why. A Client
/// without it reads the Session's state alone.
pub const TERMINAL_RUNTIME_MACHINES: &str = "terminal-runtime-machines";
/// The `client-server` capability before a Server's `workbench.terminal-runtime` answers name each
/// Presentation whose terminal a machine stopped for good, such as one whose remote node that
/// machine's person reclaimed. A Client without it reads the runtime without them.
pub const TERMINAL_RUNTIME_STOPS: &str = "terminal-runtime-stops";
/// The `client-server` capability before a Server's `workbench.terminal-runtime` answers name a
/// machine `updating` while Orchbee is installed there, `needs-update` while its Orchbee is older
/// and nothing installs it by itself, `local-needs-update` while it is newer than this computer's,
/// or `held-by-session`, with the version and Session that hold it, while another local Session
/// of an older version keeps this computer's machine hub. A Client without it reads
/// `reconnecting` for each, without a holder.
pub const TERMINAL_RUNTIME_MACHINE_UPDATES: &str = "terminal-runtime-machine-updates";
/// The `client-server` capability before a Server's `workbench.terminal-runtime` answers name a
/// machine `hub-elevated` while an Orchbee running as administrator on this computer keeps the
/// machine hub, which refuses the Server's standard process. A Client with
/// [`TERMINAL_RUNTIME_MACHINE_UPDATES`] but without it reads `reconnecting` for that machine.
pub const TERMINAL_RUNTIME_HUB_ELEVATED: &str = "terminal-runtime-hub-elevated";
/// The `client-server` capability before a Client may ask `workbench.update-check` with
/// `available` for the newer version a run that only checked found, and with `check` for the run
/// the schedule itself would make now. A Client whose Server lacks it learns of a newer version
/// only once it is downloaded.
pub const UPDATE_AVAILABLE: &str = "update-available";
/// The `client-server` capability before a Client may send `workbench.update-check`, which asks the
/// Session Server to run its automatic-update job now. A Client shows Check for updates as
/// unavailable on a Session without it.
pub const UPDATE_CHECK: &str = "update-check";

/// The `client-server` capability before a Client may ask `workbench.update-check` for `phases`:
/// the running run's download, with its bytes, and its install, and the phase a failed run ended
/// in. A Client whose Server lacks it reads only Checking and a failure without a phase.
pub const UPDATE_PHASES: &str = "update-phases";

/// The `client-server` capability before a Client may send `workbench.workspace-idle`, which reads
/// whether closing a Workspace would ask first. A Client whose Server lacks it says it could not
/// check what runs in the Workspace, and asks.
pub const WORKSPACE_IDLE: &str = "workspace-idle";

/// The `client-server` capability of a peer that reads the Worktree location rule: a Server sends
/// its configuration snapshot's `worktreesPath` and places a create without a path by that rule,
/// and a Client may edit `worktrees.path`. A peer without it, such as 0.1.0-beta.31, reads and
/// sends the sealed `worktreesDirectory` instead, where a Client joins a configured folder itself.
pub const WORKTREES_PATH: &str = "worktrees-path";

/// The `client-server` capability of a peer that reads each repository's Worktree settings: a
/// Server's settings snapshots carry `worktreeRepositories`, and a Client may edit
/// `worktrees.repositories`, whose entries then admit a `path` of their own. A Client without it
/// reads the snapshot without them, and one whose Server lacks it shows no repository settings.
pub const WORKTREE_REPOSITORIES: &str = "worktree-repositories";

/// The `client-server` capability before a Client may send `workbench.worktree-removal-facts`,
/// which reads what removing a Workspace's checkout would discard, and a removal's
/// `deleteBranch`, which also deletes its branch; the Server then answers a removal that deleted
/// its branch with the branch outcome. A Client whose Server lacks it removes the checkout alone
/// and keeps the branch.
pub const WORKTREE_BRANCH_REMOVAL: &str = "worktree-branch-removal";

/// The `client-server` capability before a Server counts the files a Worktree operation has
/// written or deleted in its progress, and names what keeps a checkout from being deleted with
/// `file-in-use`. A Client without it reads that progress without the counts and that failure as
/// Git's `io`, as its own release did.
pub const WORKTREE_PROGRESS: &str = "worktree-progress";

/// The `client-server` capability before a Client may send `workbench.repositories`, which reads
/// the repositories in reach with their checkouts and branches, a create that names its
/// `repositories`, or a removal that names its `members`; the Server then names the repository an
/// operation is at, every checkout a set ended with, and a set's repositories in a Workspace's Git
/// answer. A Client whose Server lacks it makes, opens and removes one worktree at a time.
pub const WORKTREE_SETS: &str = "worktree-sets";

/// The `client-server` capability before a Server's `workbench.workspace-git` answer adds
/// `changes`, the lines a Workspace's uncommitted changes add and remove. A Client without it
/// reads the answer without them, as its own release did.
pub const WORKSPACE_GIT_CHANGES: &str = "workspace-git-changes";

/// The `client-server` capability before a Server may close one request stream with the OBWP
/// `OutcomeUnknown` reason, for an intent that failed after it ran or whose result it could not
/// deliver, instead of ending the connection. A Client without it keeps the connection-ending
/// answer it understands.
pub const STREAM_OUTCOME_UNKNOWN: &str = "stream-outcome-unknown";

/// The `client-server` capability before a Server may refuse a configured command with
/// `source-exited`, when its source Panel's terminal has exited or failed. A Client without it
/// reads `unavailable` for that refusal, as its own release did.
pub const CONFIGURED_COMMAND_SOURCE_EXITED: &str = "configured-command-source-exited";

/// The `client-server` capability before a Client may send `content.file.open` with the `split`
/// destination, which opens a file content in a new Panel beside another. A Client whose Server
/// lacks it opens the content in a Tab of its own.
pub const FILE_CONTENT_SPLIT: &str = "file-content-split";

/// The `client-server` capability before a Client may open File Bar streams, whose OBFB records
/// carry the operations `schemas/files` states, and a Server may answer them. It requires
/// `stream-outcome-unknown`, with which a Server closes a File Bar mutation whose outcome it cannot
/// report, so an answer without that name never lists it.
pub const FILES: &str = "files";

/// The `client-server` capability before a Client may send the File Bar's editing operations,
/// which `schemas/files` states beside the `files` ones: writes, file operations, delete and undo,
/// clipboard sources, import, export and the Save As picker. It requires `files`, so an answer
/// without that name never lists it.
pub const FILES_EDIT: &str = "files-edit";

/// The `client-server` capability before a Client may send the File Bar's search operations, which
/// `schemas/files` states beside the `files` ones: text search, Quick Open's file lists, and the
/// typed paths and picked files of Quick Open. It requires `files`, so an answer without that name
/// never lists it.
pub const FILES_SEARCH: &str = "files-search";

/// The `client-server` capability before a Client may send the File Bar's history operations,
/// which `schemas/files` states beside the `files` ones: Local History, and the Git history,
/// blame, branch, merge, rebase, cherry-pick, stash, tag and remote operations. It requires
/// `files`, so an answer without that name never lists it.
pub const FILES_HISTORY: &str = "files-history";

/// The `client-server` capability before a Client may ask how many lines each uncommitted change
/// adds and removes, which `schemas/files` states beside the `files` operations. It requires
/// `files`, so an answer without that name never lists it.
pub const FILES_LINE_COUNTS: &str = "files-line-counts";

/// The `client-server` capability before a Client may send the File Bar's graph operations, which
/// `schemas/files` states beside the `files` ones: a repository's whole history as one snapshot,
/// what a view of it reads of commits, tags and comparisons, and the resets, reverts, picks,
/// merges, rebases, rewrites and branch, push and stash writes it starts. It requires `files`, so
/// an answer without that name never lists it.
pub const FILES_GRAPH: &str = "files-graph";

/// The `client-server` capability before a Client may name one of the Session's terminals, by its
/// Presentation, where a File Bar request names a Workspace: the request then reaches the files of
/// the machine that runs that terminal, rooted at its working directory. It requires `files`, so
/// an answer without that name never lists it.
pub const FILES_TERMINAL: &str = "files-terminal";

/// The `client-server` capability before a Server may refuse a terminal create with
/// `terminal-limit-reached`, when the Session already retains its bound of terminals. A Client
/// without it reads `server-busy` for that refusal, as its own release did.
pub const TERMINAL_LIMIT_REACHED: &str = "terminal-limit-reached";

/// The `client-server` capability before a Server may refuse a terminal create with
/// `machine-disconnected`, when a person disconnected the machine whose remote node would run
/// it. A Client without it reads `no-compatible-worker` for that refusal, as its own release did.
pub const MACHINE_DISCONNECTED: &str = "machine-disconnected";

/// The `client-server` capability before a Server may add `cause`, and the `directory` it names, to
/// a Presentation's `terminal-create-failed` launch failure: the terminal's folder was missing, not
/// a folder, or could not be opened on the machine that runs it. A Client without it reads the
/// failure without them, as its own release did.
pub const LAUNCH_FAILURE_CAUSE: &str = "launch-failure-cause";

/// The `client-server` capability before a Client may ask a `workbench.current-directory` read
/// with `newWorkspace`, which places a new Workspace beside the one read: on another machine than
/// this computer the answer adds that machine's `home`, which also stands in for a folder that
/// machine no longer has. A Server without it refuses the field.
pub const CURRENT_DIRECTORY_HOME: &str = "current-directory-home";

/// The `client-server` capability before a Server may hold a restored Presentation whose terminal
/// had ended before the restart with launch failure `ended-before-restart`, naming how it ended. A
/// Client without it reads that Presentation without a launch failure, as one whose terminal has
/// not started.
pub const ENDED_BEFORE_RESTART: &str = "ended-before-restart";

/// The `client-server` capability before a Client may name the machine a new Tab, split or child
/// terminal runs on with launch option `machine`, `local` for this computer, or change the machine a
/// Workspace, Tab or terminal uses with `workspace.set-machine`, the `tabs.configure` operation
/// `set-machine`, or `panel.set-machine` and `panel.set-machine-if-idle`: a Server without it
/// refuses the option there, as a Workspace launch alone took it, and has no such actions.
pub const MACHINE_PLACEMENT: &str = "machine-placement";

/// The `client-server` capability before a Client may send `workbench.machine-release`, which asks
/// the Session to end its terminals on a saved machine and reach that machine no more before the
/// Client removes it. A Client whose Server lacks it removes the machine without asking.
pub const MACHINE_RELEASE: &str = "machine-release";

/// The `client-server` capability before a Client may read or change how a Server answers an
/// Agent's routine confirmations, with the `confirmations`, `confirmation-choose` and
/// `confirmation-decline` Panel Agent actions. A Client without it shows nothing about them.
pub const AGENT_CONFIRMATION: &str = "agent-confirmation";

/// The `client-server` capability before a Client may read whether an Agent goes on once its usage
/// limit has reset, and ask for that or decline it, with the `quota-resumes` and
/// `quota-resume-choose` Panel Agent actions. A Client without it shows nothing about them.
pub const AGENT_QUOTA_RESUME: &str = "agent-quota-resume";

/// The `client-server` capability before a Client may follow, while it shows an Agent's
/// conversation, the record that Agent keeps of it: the `conversation` Panel Agent read names the
/// record a Presentation's Agent writes now and the folder its parts sit in, and the File Bar's
/// `fs.follow` follows that record's growth on the machine that runs the terminal, where `fs.read`
/// then reads it. It requires `files-terminal`, so an answer without that name never lists it.
pub const AGENT_CONVERSATION_RECORD: &str = "agent-conversation-record";

/// The `client-server` capability of a Client that shows the conversation of an Agent whose terminal
/// runs on another machine of the Session as one of this computer's, and of a Server that reads it
/// there. Where one of the two lacks it, the `conversation` read of such a terminal answers
/// `other-machine`, so a Client shows the terminal there, as every one did before. Such a Server also
/// answers the Agent lookups about another machine and the Agent catalog of the `machine` a request
/// names, which a Client names only to a Server that lists it.
pub const AGENT_CONVERSATION_MACHINES: &str = "agent-conversation-machines";

/// The name under which the Servers of 0.1.0-beta.35 serve the same read in an earlier shape, which
/// does not tell whether the Agent still runs. No build lists it since; it stays declared so that
/// no other contract takes it.
pub const AGENT_CONVERSATION: &str = "agent-conversation";

/// The `client-server` capability before a Client may send the `completion-acknowledge` Panel
/// Agent action, which marks an Agent's finished turn as seen without typing into its terminal. A
/// Client without it leaves a finished turn to typed input.
pub const AGENT_COMPLETION_ACKNOWLEDGE: &str = "agent-completion-acknowledge";

/// The `client-server` capability before a Client may send the Panel Agent actions of an Agent that
/// works with others: `started-by`, which records which Agent started another, `last-answer`, which
/// gives an Agent's last answer to the Agent that started it, and `message-arrived`, which tells the
/// wait an Agent runs of a message to that Agent. A CLI whose Server lacks it shows the end of the
/// screen, and its waits go on.
pub const AGENT_ORCHESTRATION: &str = "agent-orchestration";

/// The `client-server` capability that marks a Server giving every new Project a random identity,
/// unique across machines, and taking one a Client names in `project.create`'s `projectId`. A
/// Client sends `projectId` only to a Server that lists it, and joins Projects of different Sessions
/// only by a random identity, which no Server without it allocates.
pub const PROJECT_IDENTITY: &str = "project-identity";

/// A child creation may name its first Agent and a Panel close may name just one child.
pub const CHILD_TERMINAL_ACTIONS: &str = "child-terminal-actions";

/// The `client-server` capability of a Server that keeps the name a child terminal's creation
/// chose as that child's custom label, as `panel.rename` keeps a Panel's. A Server without it, such
/// as 0.1.0-beta.27, refuses that member, so a CLI names a new child terminal only to a Server
/// that lists it.
pub const CHILD_TERMINAL_LABEL: &str = "child-terminal-label";

/// The `client-server` capability of a peer that reads which kind of Client, a Desktop window or a
/// TUI, published a Client view. A Client names its kind only to a Server that lists it, and a
/// Server shows the kind only to a peer that lists it, since one without it, such as
/// 0.1.0-beta.27, refuses a record that names one.
pub const CLIENT_KIND: &str = "client-kind";

/// The `client-server` capability of a Client that reads a Panel holding any number of child
/// terminals. A Client without it, such as 0.1.0-beta.27, refuses a Panel that holds more than 16,
/// so a Server shows it only the first 16 of each Panel's child terminals.
pub const UNBOUNDED_CHILD_TERMINALS: &str = "unbounded-child-terminals";

/// The `client-server` capability of a Client that shows one exact terminal of a Panel when a
/// `terminal-focus` control asks: the Panel's main terminal, or a child terminal its drawer then
/// shows. A Client without it, such as 0.1.0-beta.27, refuses that control's kind, so its Server
/// refuses such a control as unsupported instead of delivering it; a CLI sends one only to a Server
/// that lists it.
pub const TERMINAL_FOCUS: &str = "terminal-focus";

/// The `client-server` capability before a Client may send `OBCF` file chunks for a terminal one of
/// its viewers shows, which the Worker that runs that terminal stores in its machine's temporary
/// folder and answers with the stored path. A Client whose Server lacks it pastes into a terminal
/// on another machine as its own release did.
pub const TERMINAL_FILE_TRANSFER: &str = "terminal-file-transfer";

/// The `client-server` capability of a Client that copes with its Server being replaced, by coming
/// back on its own or by ending with its lost-connection outcome. A Server restart waits while a
/// connected Client lacks it, and a held Server refuses such a Client's connection as stopping, so
/// the Client tries again and joins whichever Server serves next.
pub const RECONNECT: &str = "reconnect";

/// The `client-server` capability of a Client that reads a Workspace's Areas: its `layout`, of Areas
/// of Tabs, its File Bar and its floating Areas, and Panels that stack any contents, terminals and
/// files. A Server shows a Client without it, such as 0.1.0-beta.33, each Workspace's first Area of
/// Tabs alone and each Panel's first terminal, leaving out what holds none; it refuses that Client's
/// closes of what holds more than it shows, ignores the unsaved contents its view names and settles
/// a `content-focus` control for it as unsupported. A Client sends an Area command only to a Server
/// that lists it.
pub const WORKBENCH_AREAS: &str = "workbench-areas";

/// The `client-server` capability of a Client that reads a web page's `fileUrl`, the address of a
/// file on the page's machine in place of its `url`, and before a Client may open a page at one,
/// record one or navigate to one. A Server shows a Client without it each Workspace without such
/// pages, as it leaves out every web page for one without `workbench-web-pages`, and hands a page
/// host without it no navigation to one.
pub const WORKBENCH_LOCAL_PAGES: &str = "workbench-local-pages";

/// The `client-server` capability of a Client that reads the Ports & Processes page, a Panel's
/// `processes` content, and before a Client may read a Session's services and processes, end one,
/// or forward a machine's port. A Server leaves the page out of what a Client without it reads, as
/// it leaves out web pages.
pub const WORKBENCH_PROCESSES: &str = "workbench-processes";

/// The `client-server` capability of a Client that reads the usage page, a Panel's `usage` content,
/// and before a Client may ask what the Agents on a machine used. A Server leaves the page out of
/// what a Client without it reads, as it leaves out web pages.
pub const WORKBENCH_USAGE: &str = "workbench-usage";

/// The `client-server` capability of a Client that reads web pages: Panels' `web` contents and the
/// Session's browser profiles, with the commands over them, and the `checked-paste` semantic input
/// that carries a reference to a page's element. A Server shows a Client that lists
/// `workbench-areas` without it each Workspace without its pages, leaving out the Panels, Tabs and
/// Areas of Tabs only they filled, and refuses that Client's closes of what holds a page. Release
/// builds offer it only once `orchbee-local-runtime`'s `web_pages_live` says so, which
/// [`ConnectionKind::capabilities`] cannot, so it is declared but not offered there.
pub const WORKBENCH_WEB_PAGES: &str = "workbench-web-pages";

/// The `worker-host` capability before a Worker may ask a Host to attach a Keeper and hold its
/// terminals' handles there. No build offers it before the Worker uses the Keeper.
pub const KEEPER: &str = "keeper";

/// The `worker-host` capability before a Worker may ask a Host to quiesce, export, import, or
/// claim a terminal for a Host move. No build offers it before the Worker moves terminals.
pub const HANDOVER: &str = "handover";

/// The `keeper` and `worker-host` capability before the Worker may ask the Keeper to `assign` an
/// orphaned holding to the Host that claims it, or to `discard` one, and that Host to recover it,
/// so a lost Host's terminals come back.
pub const RECOVERY: &str = "recovery";

/// The `machine-hub` and `machine-link` capability before a client may ask the hub, and the hub
/// may ask a remote machine's helper, what that machine has free with the `capacity` request. A
/// peer without it is never asked and reads every machine's capacity as unknown.
pub const CAPACITY: &str = "capacity";

/// The `machine-hub` capability before the hub sends a catalog of more than 64 Machines, as
/// consecutive `catalog` parts of at most 64 each, every one but the last marked `more`. A client
/// without it receives a catalog only whole, so never one that lists more than 64 Machines.
pub const CATALOG_PARTS: &str = "catalog-parts";

/// The `machine-hub` and `machine-link` capability before a client may open a `node` channel to a
/// Machine, and the hub a `node` channel to its helper, which carries the connection between a
/// Session's Server and the Worker of its remote node on that machine.
pub const NODE: &str = "node";

/// The `machine-hub` capability before a client names its local Session in `attach`, and the hub
/// gives the connection only that Session's catalog. A hub without it serves one catalog to every
/// client; a client without it belongs to `default`.
pub const SESSIONS: &str = "sessions";

/// The `machine-hub` and `machine-link` capability before the hub may install this computer's
/// release on a remote machine: a client consents with `connect` member `install` and reads the
/// `installing` state, the offer and the transfer, and the hub opens the link's `install` channel
/// to a helper that reports whether it can install. A peer without it never sees an offer.
pub const INSTALL: &str = "install";

/// The `machine-hub` capability before a Session's Server may name the product version it follows
/// with the `follow` request, and the hub reports each managed Machine's progress toward it in
/// the `machine` member `follow`. A hub without it installs only when a `connect` consents.
pub const FOLLOW: &str = "follow";

/// The `machine-hub` capability before a `connect`'s draft may name the `ssh` options a Machine is
/// reached with. A client never sends such a draft to a hub without it, which would otherwise
/// reach the target without them.
pub const SSH_OPTIONS: &str = "ssh-options";

/// The `machine-hub` and `machine-link` capability before a client may open a `tcp`, `listen` or
/// `inbound` channel to a Machine, and the hub one to its helper. A `tcp` one connects to a host and
/// port the helper resolves itself, so a web page of that machine reaches what the machine reaches;
/// the other two carry the connections programs there make to a port of the machine, at which they
/// reach a page's debug connection here. Release builds offer it only once
/// `orchbee-local-runtime`'s `web_pages_live` says so, which [`ConnectionKind::capabilities`]
/// cannot, so it is declared but not offered there.
pub const TCP: &str = "tcp";

/// The `worker-host` capability before a Worker may ask a Host to run a program without a terminal,
/// which outlives the Worker, and the Host reports its exit with `ProgramExited`.
pub const BACKGROUND_PROGRAMS: &str = "background-programs";

/// The `keeper` capability before a Host may hold a background program in the Keeper with
/// `hold-program`, and the Worker's `status` lists program holdings.
pub const PROGRAMS: &str = "programs";

/// The `keeper` capability before a Host may hold a terminal's PTY master in the Keeper with
/// `hold-pty`, and the Worker's `status` lists PTY holdings.
pub const PTY: &str = "pty";

/// The `keeper` capability before a Host may ask the Keeper to start and parent a terminal's leader
/// with `spawn` and reap it with `reap`, and the Keeper reports the leader's end with `exited`.
pub const PARENT: &str = "parent";

/// The `keeper` capability before the Worker may ask the Keeper to re-execute itself in place from
/// another Terminal Host program with `reexec`.
pub const REEXEC: &str = "reexec";

/// The `keeper` capability before a Host may give the Keeper a terminal's journal with
/// `keep-journal`, and the Worker's `status` tells which terminals have one.
pub const JOURNAL: &str = "journal";

/// A connection that starts with an `OBHS` offer.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum ConnectionKind {
    /// Client → Server's Client endpoint.
    ClientServer,
    /// A Terminal Host or the Worker → the Keeper's endpoint, before `OBKP` frames.
    Keeper,
    /// A TUI, a CLI command, or Desktop's bundled Client → the remote-machine hub.
    MachineHub,
    /// The remote-machine hub → `orchbee --machine-link` on a remote machine, through `ssh`.
    MachineLink,
    /// Worker → Terminal Host's broker endpoint.
    WorkerHost,
}

impl ConnectionKind {
    /// Every negotiated connection the registry declares.
    pub const ALL: [Self; 5] = [
        Self::ClientServer,
        Self::Keeper,
        Self::MachineHub,
        Self::MachineLink,
        Self::WorkerHost,
    ];

    /// The registry and wire name.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::ClientServer => "client-server",
            Self::Keeper => "keeper",
            Self::MachineHub => "machine-hub",
            Self::MachineLink => "machine-link",
            Self::WorkerHost => "worker-host",
        }
    }

    /// The kind `name` denotes, if known.
    #[must_use]
    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.name() == name)
    }

    /// The name as an offer's `connection` value.
    #[must_use]
    pub fn contract_name(self) -> ContractName {
        ContractName::new(self.name()).expect("connection kind names follow the name grammar")
    }

    /// The generations this build supports.
    #[must_use]
    pub const fn supported_generations(self) -> GenerationRange {
        match self {
            Self::ClientServer => const { GenerationRange::declared(1, 1) },
            Self::Keeper => const { GenerationRange::declared(1, 1) },
            Self::MachineHub => const { GenerationRange::declared(1, 1) },
            Self::MachineLink => const { GenerationRange::declared(1, 1) },
            Self::WorkerHost => const { GenerationRange::declared(1, 1) },
        }
    }

    /// The capability names this build implements and offers, each one the registry declares.
    #[must_use]
    pub fn capabilities(self) -> CapabilitySet {
        let names: &[&str] = match self {
            Self::ClientServer => &[
                AGENT_COMMAND_LIST,
                AGENT_COMPLETION_ACKNOWLEDGE,
                AGENT_CONFIRMATION,
                AGENT_CONVERSATION_MACHINES,
                AGENT_CONVERSATION_RECORD,
                AGENT_CONVERSATION_TITLE,
                AGENT_DRAFTS,
                AGENT_EARLIER_CONVERSATIONS,
                AGENT_EXIT_HINT,
                AGENT_INPUT_AREA,
                AGENT_INTERFACE,
                AGENT_NEW_CONVERSATION,
                AGENT_ORCHESTRATION,
                AGENT_PROVIDER_DOUBAO,
                AGENT_QUOTA_RESUME,
                AGENT_SCREEN_ROWS,
                AGENT_START_CHOICES,
                AGENT_START_MESSAGE,
                AGENT_STATE_SINCE,
                AGENT_TYPED_START,
                CHILD_TERMINAL_ACTIONS,
                CHILD_TERMINAL_LABEL,
                CLIENT_KIND,
                COMPATIBILITY_WINDOW,
                CONFIGURED_COMMAND_SOURCE_EXITED,
                CURRENT_DIRECTORY_HOME,
                ENDED_BEFORE_RESTART,
                FILE_CONTENT_SPLIT,
                FILES,
                FILES_EDIT,
                FILES_GRAPH,
                FILES_HISTORY,
                FILES_LINE_COUNTS,
                FILES_SEARCH,
                FILES_TERMINAL,
                LAUNCH_FAILURE_CAUSE,
                MACHINE_DISCONNECTED,
                MACHINE_PLACEMENT,
                MACHINE_RELEASE,
                MANAGED_FISH,
                NAVIGATION_ICONS,
                PROJECT_IDENTITY,
                PROMPT_GATED_INPUT,
                RECONNECT,
                STREAM_OUTCOME_UNKNOWN,
                TERMINAL_FILE_TRANSFER,
                TERMINAL_FOCUS,
                TERMINAL_LIMIT_REACHED,
                TERMINAL_RUNTIME,
                TERMINAL_RUNTIME_HUB_ELEVATED,
                TERMINAL_RUNTIME_MACHINE_UPDATES,
                TERMINAL_RUNTIME_MACHINES,
                TERMINAL_RUNTIME_STOPS,
                UNBOUNDED_CHILD_TERMINALS,
                UPDATE_AVAILABLE,
                UPDATE_CHECK,
                UPDATE_PHASES,
                WORKBENCH_AREAS,
                WORKBENCH_LOCAL_PAGES,
                WORKBENCH_PROCESSES,
                WORKBENCH_USAGE,
                WORKSPACE_GIT_CHANGES,
                WORKSPACE_IDLE,
                WORKTREE_BRANCH_REMOVAL,
                WORKTREE_PROGRESS,
                WORKTREE_REPOSITORIES,
                WORKTREE_SETS,
                WORKTREES_PATH,
            ],
            Self::WorkerHost => &[
                MANAGED_FISH,
                PASTE_EVENTS,
                PROMPT_GATED_INPUT,
                REGION_GATED_SEND,
                RESUME_EVIDENCE,
                SCREEN_GATED_PROMPT,
                SCREEN_GATED_SEND,
                SPAWN_FAILURE_REASON,
                TERMINAL_LIFECYCLE_READ,
                TERMINAL_PROCESSES,
            ],
            Self::MachineHub => &[
                CAPACITY,
                CATALOG_PARTS,
                FOLLOW,
                INSTALL,
                NODE,
                SESSIONS,
                SSH_OPTIONS,
            ],
            Self::MachineLink => &[CAPACITY, INSTALL, NODE],
            // The Worker reads the holdings its platform's Hosts make: program holdings everywhere,
            // and PTY holdings beside them elsewhere than Windows, where it updates the Keeper by
            // re-execution.
            #[cfg(windows)]
            Self::Keeper => &[JOURNAL, PROGRAMS, RECOVERY],
            #[cfg(not(windows))]
            Self::Keeper => &[JOURNAL, PROGRAMS, PTY, RECOVERY, REEXEC],
        };
        capability_set(names)
    }

    /// Every capability name the registry declares for this connection, including names this
    /// build does not offer yet.
    #[must_use]
    pub fn declared_capabilities(self) -> CapabilitySet {
        match self {
            Self::ClientServer => capability_set(&[
                AGENT_COMMAND_LIST,
                AGENT_COMPLETION_ACKNOWLEDGE,
                AGENT_CONFIRMATION,
                AGENT_CONVERSATION,
                AGENT_CONVERSATION_MACHINES,
                AGENT_CONVERSATION_RECORD,
                AGENT_CONVERSATION_TITLE,
                AGENT_DRAFTS,
                AGENT_EARLIER_CONVERSATIONS,
                AGENT_EXIT_HINT,
                AGENT_INPUT_AREA,
                AGENT_INTERFACE,
                AGENT_INTERFACE_ACTIONS,
                AGENT_INTERFACE_SURFACE,
                AGENT_NEW_CONVERSATION,
                AGENT_ORCHESTRATION,
                AGENT_PROVIDER_DOUBAO,
                AGENT_QUOTA_RESUME,
                AGENT_SCREEN_ROWS,
                AGENT_START_CHOICES,
                AGENT_START_MESSAGE,
                AGENT_STATE_SINCE,
                AGENT_TYPED_START,
                CHILD_TERMINAL_ACTIONS,
                CHILD_TERMINAL_LABEL,
                CLIENT_KIND,
                COMPATIBILITY_WINDOW,
                CONFIGURED_COMMAND_SOURCE_EXITED,
                CURRENT_DIRECTORY_HOME,
                ENDED_BEFORE_RESTART,
                FILE_CONTENT_SPLIT,
                FILES,
                FILES_EDIT,
                FILES_GRAPH,
                FILES_HISTORY,
                FILES_LINE_COUNTS,
                FILES_SEARCH,
                FILES_TERMINAL,
                LAUNCH_FAILURE_CAUSE,
                MACHINE_DISCONNECTED,
                MACHINE_PLACEMENT,
                MACHINE_RELEASE,
                MANAGED_FISH,
                NAVIGATION_ICONS,
                PROJECT_IDENTITY,
                PROMPT_GATED_INPUT,
                RECONNECT,
                STREAM_OUTCOME_UNKNOWN,
                TERMINAL_FILE_TRANSFER,
                TERMINAL_FOCUS,
                TERMINAL_LIMIT_REACHED,
                TERMINAL_RUNTIME,
                TERMINAL_RUNTIME_HUB_ELEVATED,
                TERMINAL_RUNTIME_MACHINE_UPDATES,
                TERMINAL_RUNTIME_MACHINES,
                TERMINAL_RUNTIME_STOPS,
                UNBOUNDED_CHILD_TERMINALS,
                UPDATE_AVAILABLE,
                UPDATE_CHECK,
                UPDATE_PHASES,
                WORKBENCH_AREAS,
                WORKBENCH_LOCAL_PAGES,
                WORKBENCH_PROCESSES,
                WORKBENCH_USAGE,
                WORKBENCH_WEB_PAGES,
                WORKSPACE_GIT_CHANGES,
                WORKSPACE_IDLE,
                WORKTREE_BRANCH_REMOVAL,
                WORKTREE_PROGRESS,
                WORKTREE_REPOSITORIES,
                WORKTREE_SETS,
                WORKTREES_PATH,
            ]),
            Self::WorkerHost => capability_set(&[
                BACKGROUND_PROGRAMS,
                HANDOVER,
                KEEPER,
                MANAGED_FISH,
                PASTE_EVENTS,
                PROMPT_GATED_INPUT,
                RECOVERY,
                REGION_GATED_INPUT,
                REGION_GATED_SEND,
                RESUME_EVIDENCE,
                SCREEN_GATED_INPUT,
                SCREEN_GATED_PROMPT,
                SCREEN_GATED_SEND,
                SPAWN_FAILURE_REASON,
                TERMINAL_LIFECYCLE_READ,
                TERMINAL_PROCESSES,
            ]),
            Self::Keeper => capability_set(&[JOURNAL, PARENT, PROGRAMS, PTY, RECOVERY, REEXEC]),
            Self::MachineHub => capability_set(&[
                CAPACITY,
                CATALOG_PARTS,
                FOLLOW,
                INSTALL,
                NODE,
                SESSIONS,
                SSH_OPTIONS,
                TCP,
            ]),
            Self::MachineLink => capability_set(&[CAPACITY, INSTALL, NODE, TCP]),
        }
    }

    /// This build's development protocol fingerprint, which `build.rs` computed from the
    /// registry's input directories for this connection.
    #[must_use]
    pub const fn development_fingerprint(self) -> Fingerprint {
        Fingerprint::from_bytes(match self {
            Self::ClientServer => CLIENT_SERVER_FINGERPRINT,
            Self::Keeper => KEEPER_FINGERPRINT,
            Self::MachineHub => MACHINE_HUB_FINGERPRINT,
            Self::MachineLink => MACHINE_LINK_FINGERPRINT,
            Self::WorkerHost => WORKER_HOST_FINGERPRINT,
        })
    }
}

fn capability_set(names: &[&str]) -> CapabilitySet {
    CapabilitySet::new(names.iter().map(|name| {
        CapabilityName::new(*name).expect("registry capability names follow the name grammar")
    }))
    .expect("the registry lists at most 256 capability names")
}

/// A frame format, which carries its generation in its header.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum FrameFormat {
    /// Terminal frame, `OBTF`.
    Obtf,
    /// Projection buffer, `OBPB`.
    Obpb,
    /// Row window, `OBRW`.
    Obrw,
    /// Kitty graphics, `OBKG`.
    Obkg,
    /// A Windows terminal's handover record, `OBHR`, which a Terminal Host writes and imports.
    Obhr,
    /// A terminal's journal, `OBTJ`, which a Terminal Host keeps and a recovery Host reads.
    Obtj,
}

impl FrameFormat {
    /// Every frame format the registry declares.
    pub const ALL: [Self; 6] = [
        Self::Obtf,
        Self::Obpb,
        Self::Obrw,
        Self::Obkg,
        Self::Obhr,
        Self::Obtj,
    ];

    /// The formats of terminal streams, which every Session process carries.
    pub const STREAMED: [Self; 4] = [Self::Obtf, Self::Obpb, Self::Obrw, Self::Obkg];

    /// The registry name.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Obtf => "obtf",
            Self::Obpb => "obpb",
            Self::Obrw => "obrw",
            Self::Obkg => "obkg",
            Self::Obhr => "obhr",
            Self::Obtj => "obtj",
        }
    }

    /// The generations this build supports.
    #[must_use]
    pub const fn supported_generations(self) -> GenerationRange {
        match self {
            Self::Obtf | Self::Obpb | Self::Obrw | Self::Obkg | Self::Obhr | Self::Obtj => {
                const { GenerationRange::declared(1, 1) }
            }
        }
    }
}

/// A delivery whose receiver cannot first announce what it understands.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Delivery {
    /// Agent hook observation to Server.
    AgentHook,
    /// Routed saved-machine command packet and its reply.
    MachineRoute,
}

impl Delivery {
    /// Every delivery the registry declares.
    pub const ALL: [Self; 2] = [Self::AgentHook, Self::MachineRoute];

    /// The registry name.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::AgentHook => "agent-hook",
            Self::MachineRoute => "machine-route",
        }
    }

    /// The generations this build accepts.
    #[must_use]
    pub const fn supported_generations(self) -> GenerationRange {
        match self {
            Self::AgentHook | Self::MachineRoute => const { GenerationRange::declared(1, 1) },
        }
    }
}
