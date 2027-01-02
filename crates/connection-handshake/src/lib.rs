//! The permanent `OBHS` connection handshake: the strict frame and message codec, the acceptor's
//! ordered admission checks, the initiator's checks of the reply, and the Rust mirror of the
//! generation registry with this build's development fingerprints. The language-neutral authority
//! is `schemas/connection`. Transports, deadlines, peer credentials, slot counting, and the effects
//! of control requests stay with each endpoint.

mod admission;
mod codec;
mod error;
mod extensions;
mod generation;
mod identity;
mod message;
mod name;
mod process;
mod query;
mod registry;
mod strict_json;

pub use admission::{
    AcceptorLoad, AcceptorProfile, Decision, OfferFailure, RequestFailure, RequestReply,
    conclude_offer, conclude_request,
};
pub use codec::{
    CANDIDATE_DEADLINE, FRAME_HEADER_BYTES, FRAME_MAGIC, MAXIMUM_PAYLOAD_BYTES,
    decode_acceptor_frame, decode_initiator_frame, encode_acceptor_frame, encode_initiator_frame,
    read_acceptor_message, read_initiator_message,
};
pub use error::{DecodeError, EncodeError, InvalidValue, ReadError};
pub use extensions::Extensions;
pub use generation::{CapabilitySet, Generation, GenerationRange, MAXIMUM_CAPABILITIES};
pub use identity::{
    Build, BuildEnvironment, CohortIdentity, Fingerprint, HandoverTicket, ProductVersion,
    SourceCommit,
};
pub use message::{
    AcceptorMessage, Answer, ControlRequest, DrainResult, ExitResult, HandoverOutcome,
    HandoverRefusal, HandoverResult, HandoverStep, InitiatorMessage, Offer, RESTART_CLIENT,
    Rejection, RejectionReason, RequestKind, UnknownRequest, Unsupported,
};
pub use name::{CapabilityName, ContractName, EnvironmentName, RELEASE_ENVIRONMENT, RequestName};
pub use process::{ProcessRole, ProcessState};
pub use query::{
    ConnectionEntry, MAXIMUM_PROCESS_CONNECTIONS, MAXIMUM_QUERY_PROCESSES, ProcessEntry,
    QueryResult,
};
pub use registry::{
    AGENT_COMMAND_LIST, AGENT_COMPLETION_ACKNOWLEDGE, AGENT_CONFIRMATION,
    AGENT_CONVERSATION_MACHINES, AGENT_CONVERSATION_RECORD, AGENT_CONVERSATION_TITLE, AGENT_DRAFTS,
    AGENT_EARLIER_CONVERSATIONS, AGENT_EXIT_HINT, AGENT_INPUT_AREA, AGENT_INTERFACE,
    AGENT_NEW_CONVERSATION, AGENT_ORCHESTRATION, AGENT_PROVIDER_DOUBAO, AGENT_QUOTA_RESUME,
    AGENT_SCREEN_ROWS, AGENT_START_CHOICES, AGENT_START_MESSAGE, AGENT_STATE_SINCE,
    AGENT_TYPED_START, BACKGROUND_PROGRAMS, CAPACITY, CATALOG_PARTS, CHILD_TERMINAL_ACTIONS,
    CHILD_TERMINAL_LABEL, CLIENT_KIND, COMPATIBILITY_WINDOW, CONFIGURED_COMMAND_SOURCE_EXITED,
    CURRENT_DIRECTORY_HOME, ConnectionKind, Delivery, ENDED_BEFORE_RESTART, FILE_CONTENT_SPLIT,
    FILES, FILES_EDIT, FILES_GRAPH, FILES_HISTORY, FILES_LINE_COUNTS, FILES_SEARCH, FILES_TERMINAL,
    FOLLOW, FrameFormat, HANDOVER, INSTALL, JOURNAL, KEEPER, LAUNCH_FAILURE_CAUSE,
    MACHINE_DISCONNECTED, MACHINE_PLACEMENT, MACHINE_RELEASE, MANAGED_FISH, NAVIGATION_ICONS, NODE,
    PARENT, PASTE_EVENTS, PROGRAMS, PROJECT_IDENTITY, PROMPT_GATED_INPUT, PTY, RECONNECT, RECOVERY,
    REEXEC, REGION_GATED_SEND, RESUME_EVIDENCE, SCREEN_GATED_PROMPT, SCREEN_GATED_SEND, SESSIONS,
    SPAWN_FAILURE_REASON, SSH_OPTIONS, STREAM_OUTCOME_UNKNOWN, TCP, TERMINAL_FILE_TRANSFER,
    TERMINAL_FOCUS, TERMINAL_LIFECYCLE_READ, TERMINAL_LIMIT_REACHED, TERMINAL_PROCESSES,
    TERMINAL_RUNTIME, TERMINAL_RUNTIME_HUB_ELEVATED, TERMINAL_RUNTIME_MACHINE_UPDATES,
    TERMINAL_RUNTIME_MACHINES, TERMINAL_RUNTIME_STOPS, UNBOUNDED_CHILD_TERMINALS, UPDATE_AVAILABLE,
    UPDATE_CHECK, UPDATE_PHASES, WORKBENCH_AREAS, WORKBENCH_LOCAL_PAGES, WORKBENCH_PROCESSES,
    WORKBENCH_USAGE, WORKBENCH_WEB_PAGES, WORKSPACE_GIT_CHANGES, WORKSPACE_IDLE,
    WORKTREE_BRANCH_REMOVAL, WORKTREE_PROGRESS, WORKTREE_REPOSITORIES, WORKTREE_SETS,
    WORKTREES_PATH,
};
pub use strict_json::parse_strict_object;
