//! The codec and channel state machine of the two machine connections, `machine-link` from the
//! remote-machine hub to the remote helper and `machine-hub` from a client to the hub, after their
//! `OBHS` answer selects generation 1. The contract in `schemas/machine/README.md` is the
//! authority; this crate binds it: `OBMX` frames, the JSON payload rules, each connection's
//! records, the answer delivery record `OBMA`, and one end's channels, credit, request ledger, and
//! fair sender. It performs no I/O, starts no thread, and keeps no clock, so carriers, timers,
//! liveness, policy, and relaying stay with the endpoints that own them.

mod answer;
mod channel;
mod frame;
mod payload;
mod protocol;
mod record;
mod value;

pub use answer::{
    ANSWER_GENERATION, ANSWER_HEADER_BYTES, ANSWER_MAGIC, ANSWER_TAKEN, AnswerError,
    MAXIMUM_ANSWER_BYTES, admissible_answer, decode_answer_header, encode_answer, wipe,
};
pub use channel::{
    CREDIT_REGRANT_THRESHOLD, Connection, Delivery, INITIAL_CREDIT, MAXIMUM_OPEN_CHANNELS,
    MAXIMUM_UNANSWERED_REQUESTS, Receipt, SendError, Verdict, Violation,
};
pub use frame::{
    FRAME_HEADER_BYTES, FRAME_MAGIC, Frame, FrameDecoder, FrameError, FrameKind,
    MAXIMUM_DATA_PAYLOAD_BYTES, MAXIMUM_JSON_PAYLOAD_BYTES, decode_frame,
};
pub use orchbee_connection_handshake::Extensions;
pub use protocol::{Gates, MAXIMUM_ROUTE_REPLY_BYTES, MAXIMUM_ROUTE_REQUEST_BYTES, Protocol};
pub use record::{
    ByeReason, Close, EncodeError, MAXIMUM_CREDIT, Message, Open, Record, RecordError, Role,
    node::{Node, Relay},
    tcp::{LISTEN_PORT_BYTES, MAXIMUM_LISTEN_CHANNELS, MAXIMUM_TCP_CHANNELS, TcpDestination},
};
pub use value::{
    AnswerToken, CONNECTION_ID_BYTES, ConnectionId, Count, DisplayName, HostKey, Id,
    InstallationId, InvalidValue, KeyFingerprint, MAXIMUM_COUNT, MachineId, Name, PathText, Prompt,
    ResetReason, SessionId, SessionName, Target, TcpHost, Time, Token, WorkerId,
};

/// A machine's free capacity, shared by both connections' `capacity` replies.
pub mod capacity {
    pub use crate::record::capacity::{Bytes, Capacity, Cpu, Disk, Memory};
}

/// The records of `machine-link` generation 1.
pub mod link {
    pub use crate::record::link::{
        Channel, ChannelKind, Event, Facts, InstallFact, InstallOpen, InstallUnavailable, Link,
        MAXIMUM_INSTALL_BYTES, MAXIMUM_INSTALL_FILE_BYTES, MAXIMUM_INSTALL_FILES,
        MAXIMUM_INSTALL_MANIFEST_BYTES, MAXIMUM_INSTALL_PATH_BYTES,
        MAXIMUM_INSTALL_SIGNATURE_BYTES, MAXIMUM_INSTALL_STREAM_BYTES, Outcome, Reply, Request,
    };
}

/// The records of `machine-hub` generation 1.
pub mod hub {
    pub use crate::record::hub::{
        AnswerEndpoint, Attach, AttachOutcome, CapacityOutcome, Catalog, CatalogParts, Channel,
        ChannelKind, ClaimOutcome, Claimant, Connect, ConnectFailure, ConnectOutcome,
        ConnectResult, ConnectWaiting, DisconnectOutcome, DismissOutcome, Draft, Event,
        FollowOutcome, FollowPhase, Hub, HubState, InstallFailure, InstallMethod, InstallOffer,
        LoginEnd, LoginEvent, LoginFailedCause, LoginPhase, MAXIMUM_CATALOG_MACHINES,
        MAXIMUM_TRIED, MachineEvent, MachineFollow, MachineState, MachineStateName,
        NeedsLoginCause, NeedsUpdateCause, OfflineCause, Origin, Outcome, Question, QuestionKind,
        ReconnectCause, ReloadOutcome, Remote, Reply, Request, Stage, StopSessionOutcome, Transfer,
        Tried, Trigger, UnsupportedCause, WaitReason,
    };
}
