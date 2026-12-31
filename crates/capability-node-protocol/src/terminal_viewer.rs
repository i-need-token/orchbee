//! Defines generation-fenced viewer controls, opaque record outcomes, and admissible response
//! classes for attachment-scoped reads and feedback. It neither decodes terminal presentation
//! nor owns attachment lifetime or live target admission.

use std::num::NonZeroU64;

use crate::{HostEpoch, HostTerminalId, OperationId, WorkerGeneration, WorkerId};

// Mirrors the owning Terminal Protocol OBTP header plus maximum OBTF payload.
pub const MAXIMUM_VIEWER_RECORD_BYTES: usize = 64 + 36 * 1024 * 1024;

/// `read-rows` bounds mirrored from the owning OBCS contract: the row count
/// and OBRW-payload byte budget the action admits.
pub const MAXIMUM_READ_ROWS: u16 = 4096;
pub const MINIMUM_READ_ROWS_BYTES: u32 = 112;
pub const MAXIMUM_READ_ROWS_BYTES: u32 = 8 * 1024 * 1024;

/// A `Sample` answers with at most this many steps, and their encoding with at most this many
/// bytes: room for two whole records and every smaller step beside them.
pub const MAXIMUM_VIEWER_SAMPLE_STEPS: usize = 32;
pub const MAXIMUM_VIEWER_SAMPLE_BYTES: usize = 2 * MAXIMUM_VIEWER_RECORD_BYTES + 1024 * 1024;

/// The waits after each empty Poll while a sampler reads a frame, which also bound its Polls. A
/// snapshot asked for a moment ago usually lands within a few milliseconds, so the first Polls
/// follow closely. A `Sample`'s Worker and a Server sampling step by step poll alike.
pub const VIEWER_FRAME_POLL_WAITS_MILLISECONDS: [u64; 8] = [1, 2, 4, 8, 16, 16, 16, 17];

/// What a `Sample` reads of the visible rows of its fresh frame.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerSampleRows {
    /// No rows: the sample ends with the frame.
    Skip,
    /// The rows as text, then the processes again.
    Text,
    /// The rows as text, then with their styles, then the processes again.
    Styled,
}

/// One step a Worker took for a `Sample`: the request ID it ran under, which a Host answer to it
/// carries as its correlation, the action, and the action's own outcome.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ViewerSampleStep {
    pub request_id: OperationId,
    pub action: TerminalViewerAction,
    pub outcome: TerminalViewerOutcome,
}

/// Text preserves original read action tags; render uses distinct action tags.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerRowDetail {
    Text,
    Render,
}

/// A Worker's unsolicited note that a viewer holds something to Poll. It moves no record and
/// grants nothing: Poll stays the only way to take one, so a lost or stale note costs only
/// latency. The Worker writes it between requests, never inside another record.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct TerminalViewerRecordReady {
    pub attachment_id: OperationId,
}

/// How a Worker tells the Server of a viewer's records, chosen when the viewer attaches.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerDelivery {
    /// A [`TerminalViewerRecordReady`] hint, then the Server's Poll takes the record.
    Hinted,
    /// The record itself, as [`TerminalViewerRecordPushed`]: one at a time beside the frames
    /// acknowledged ahead, each taken as a Poll would take it.
    Pushed,
}

/// The most frames of a pushed viewer outside its Worker that the Worker acknowledged to the Host
/// ahead of the Server's feedback. Once more than one is ahead, they hold at most
/// [`PUSHED_BYTES_AHEAD`] record bytes together; a frame that would pass that waits for feedback
/// unless none is ahead. Small frames, such as typed echoes, keep a long round trip full, while
/// large ones go ahead one at a time.
pub const PUSHED_FRAMES_AHEAD: usize = 16;
/// The record bytes that two or more frames acknowledged ahead may hold; see
/// [`PUSHED_FRAMES_AHEAD`].
pub const PUSHED_BYTES_AHEAD: usize = 32 * 1024;

/// A Worker's unsolicited record of a pushed viewer: exactly what that viewer's next Poll would
/// have answered, taken from it as that Poll would take it. Beside the frames acknowledged ahead, a
/// viewer has one record outside the Worker. After a push, the Worker pushes again only once that
/// record goes ahead, or the Server's Poll, its feedback on the pushed frame, or a pause that
/// abandons that frame shows it taken; a Poll that answers a record also leaves it outside. The
/// Worker writes it between requests, never inside another record, and a Server discards one for an
/// attachment it no longer routes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalViewerRecordPushed {
    pub attachment_id: OperationId,
    pub record: Vec<u8>,
}

/// One version of a terminal's screen: its content revision and the generation that revision
/// belongs to. The Host advances the revision with every committed change to the terminal's
/// content, its metadata, modes and colors included, so two fresh frames of one terminal with equal
/// versions show the same screen; only their routes and theme revisions can differ.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ViewerFrameVersion {
    pub generation: NonZeroU64,
    pub revision: u64,
}

/// Projection delivery the Server requests the Worker to set on a viewer
/// attachment. Binary `demand`: 1 `Active`, 2 `Paused`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerProjectionDemand {
    Active,
    Paused,
}

impl ViewerProjectionDemand {
    pub const fn from_tag(tag: u8) -> Result<Self, crate::ProtocolError> {
        match tag {
            1 => Ok(Self::Active),
            2 => Ok(Self::Paused),
            _ => Err(crate::ProtocolError::InvalidPayload),
        }
    }

    pub const fn tag(self) -> u8 {
        match self {
            Self::Active => 1,
            Self::Paused => 2,
        }
    }
}

/// Retained-history delivery the Server requests the Worker to set on a viewer
/// attachment. Binary `demand`: 1 `FollowingBottom`, 2 `ViewingHistory`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerHistoryDemand {
    FollowingBottom,
    ViewingHistory,
}

impl ViewerHistoryDemand {
    pub const fn from_tag(tag: u8) -> Result<Self, crate::ProtocolError> {
        match tag {
            1 => Ok(Self::FollowingBottom),
            2 => Ok(Self::ViewingHistory),
            _ => Err(crate::ProtocolError::InvalidPayload),
        }
    }

    pub const fn tag(self) -> u8 {
        match self {
            Self::FollowingBottom => 1,
            Self::ViewingHistory => 2,
        }
    }
}

/// The clock and time zone of the computer a Worker runs on, by which a program there prints a
/// time: its offset from UTC and the next change of it, so a time after a daylight saving change
/// converts as well as one before.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ViewerLocalTime {
    /// That computer's clock, in Unix milliseconds.
    pub now: u64,
    /// Seconds east of UTC, from two days before `now` until `change`.
    pub offset: i32,
    /// The Unix milliseconds of the change that starts within ten days after `now`, or started in
    /// the two before, and the seconds east of UTC from then on.
    pub change: Option<(u64, i32)>,
}

/// The row window origin a `read-viewport-rows` action resolves against the
/// Host's retained rows. Binary `origin` tag: 1 `Tail` then `u32`
/// `rows_before`, 2 `Committed` then `i32` `delta`, 3 `Absolute` then `u64`
/// `row`. Tail and committed reads take the Host's current view; an absolute
/// read holds only at the request's revision.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewportRowOrigin {
    Tail { rows_before: u32 },
    Committed { delta: i32 },
    Absolute { row: u64 },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerSnapshotReason {
    BaseMismatch,
    DecoderRejected,
    DimensionsMismatch,
    GenerationMismatch,
    IdentityMismatch,
    SequenceGap,
    StoreReset,
}

/// Viewport-relative terminal cell selected by a mouse gesture. Columns and
/// rows are validated against the Terminal Protocol's `0..=4095` bounds when
/// the private carrier is decoded.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ViewerSelectionViewportPoint {
    pub column: u16,
    pub row: u16,
}

/// Pointer position in the rendered terminal surface. Both axes are limited
/// to `-65535..=65535` at the carrier boundary.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ViewerSelectionGesturePosition {
    pub x: i32,
    pub y: i32,
}

/// Geometry needed by Host to resolve an update against its committed view.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ViewerSelectionGestureGeometry {
    pub cell_width: u16,
    pub columns: u16,
    pub padding_left: u16,
    pub screen_height: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerSelectionGestureAction {
    Start {
        click_count: u8,
        point: ViewerSelectionViewportPoint,
        position: ViewerSelectionGesturePosition,
        select_output: bool,
    },
    Update {
        geometry: ViewerSelectionGestureGeometry,
        point: ViewerSelectionViewportPoint,
        position: ViewerSelectionGesturePosition,
        rectangle: bool,
    },
    End {
        point: ViewerSelectionViewportPoint,
    },
    Cancel,
}

/// A selection endpoint in the Host's retained rows. The column is validated
/// against the Terminal Protocol's `0..=4095` bound when the carrier is decoded.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ViewerSelectionPoint {
    pub column: u16,
    pub row: u64,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerSelectionCommand {
    Clear,
    SelectAll,
    SetRange {
        end: ViewerSelectionPoint,
        rectangle: bool,
        start: ViewerSelectionPoint,
    },
    SelectOutput {
        point: ViewerSelectionPoint,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerSelectionExportFormat {
    Plain,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerSelectionExportCancelReason {
    ClipboardFailed,
    Disposed,
    Replaced,
    User,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TerminalViewerAction {
    Attach {
        host_epoch: HostEpoch,
        terminal_id: HostTerminalId,
        delivery: ViewerDelivery,
    },
    Poll,
    ReadProcessInfo,
    /// Read-only inventory of the exact Host member; never acquires Close ownership.
    ReadLifecycle {
        target: crate::HostTerminalIdentity,
    },
    /// The clock and time zone of the Worker's own computer, for which it asks no Host.
    ReadLocalTime,
    FrameApplied {
        sequence: NonZeroU64,
        generation: NonZeroU64,
        revision: u64,
    },
    NeedSnapshot {
        sequence: NonZeroU64,
        reason: ViewerSnapshotReason,
    },
    // The attachment lives on the request envelope; the action does not
    // repeat it. `maximum_bytes` bounds the OBRW payload, not the record.
    ReadRows {
        detail: ViewerRowDetail,
        start_row: u64,
        row_count: u16,
        revision: u64,
        generation: NonZeroU64,
        request_sequence: NonZeroU64,
        maximum_bytes: u32,
    },
    SetProjectionDemand {
        demand: ViewerProjectionDemand,
    },
    SetHistoryDemand {
        demand: ViewerHistoryDemand,
    },
    // Distinct from `ReadRows`: the served window's revision is Host-captured
    // viewport identity, never request equality. `maximum_bytes` still bounds
    // the OBRW payload, not the record.
    ReadViewportRows {
        detail: ViewerRowDetail,
        origin: ViewportRowOrigin,
        row_count: u16,
        revision: u64,
        generation: NonZeroU64,
        request_sequence: NonZeroU64,
        maximum_bytes: u32,
    },
    RowsApplied {
        request_sequence: NonZeroU64,
        generation: NonZeroU64,
        revision: u64,
    },
    HistoryObserved {
        sequence: NonZeroU64,
        generation: NonZeroU64,
        revision: u64,
    },
    SelectionGesture {
        generation: NonZeroU64,
        gesture: ViewerSelectionGestureAction,
    },
    SelectionCommand {
        generation: NonZeroU64,
        revision: u64,
        command: ViewerSelectionCommand,
    },
    SelectionExport {
        export_sequence: NonZeroU64,
        format: ViewerSelectionExportFormat,
    },
    SelectionExportChunkApplied {
        export_sequence: NonZeroU64,
        chunk_sequence: u32,
    },
    SelectionExportCancel {
        export_sequence: NonZeroU64,
        reason: ViewerSelectionExportCancelReason,
    },
    Detach,
    /// One observation of `target` in a single request: the Worker attaches the request's
    /// attachment, takes the steps a sampler would request one by one, and detaches it.
    Sample {
        target: crate::HostTerminalIdentity,
        rows: ViewerSampleRows,
        /// The version of the fresh frame the Server read last. A fresh frame of this version
        /// comes back as [`TerminalViewerOutcome::FrameUnchanged`], and its rows are not read.
        seen: Option<ViewerFrameVersion>,
    },
}

/// The closed reason vocabulary a `rows-rejected` result may carry; each
/// variant maps to exactly one Host row-window failure code.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerRowsRejectedReason {
    StaleRevision,
    StaleGeneration,
    HistoryEvicted,
    MissingResource,
    InvalidField,
    InvalidAcknowledgement,
    LimitExceeded,
    ResourceExhausted,
    InvalidPhase,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct TerminalViewerRequest {
    pub request_id: OperationId,
    pub worker_id: WorkerId,
    pub worker_generation: WorkerGeneration,
    pub attachment_id: OperationId,
    pub action: TerminalViewerAction,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ViewerRejection {
    WrongWorker,
    StaleWorkerGeneration,
    StaleHostEpoch,
    CapacityExceeded,
    AttachmentUnavailable,
    AttachmentAlreadyExists,
    FeedbackMismatch,
    HostRejected,
    /// The Worker had no room to start the request: nothing reached the Host and the viewer
    /// stays as it was, so the request may be sent again.
    HostBusy,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum TerminalViewerOutcome {
    Attached,
    Empty,
    Record(Vec<u8>),
    FeedbackAccepted,
    LifecycleObserved {
        target: crate::HostTerminalIdentity,
        revision: u64,
        settled: bool,
    },
    LocalTime(ViewerLocalTime),
    Detached,
    Rejected(ViewerRejection),
    RowsRejected(ViewerRowsRejectedReason),
    /// The steps a `Sample` took, in order.
    Sampled(Vec<ViewerSampleStep>),
    /// A `Sample`'s Poll that took the frame a later snapshot of the same sample replaced. Its
    /// bytes stay with the Worker; only a sample's step carries it.
    FrameSuperseded,
    /// A `Sample`'s Poll that took a fresh frame of the version the sample named as seen. Its
    /// bytes stay with the Worker; only a sample's step carries it.
    FrameUnchanged,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalViewerResult {
    pub request_id: OperationId,
    pub attachment_id: OperationId,
    pub outcome: TerminalViewerOutcome,
}

impl TerminalViewerAction {
    /// Admits this action's response class; consumers validate record payloads and target echoes.
    #[must_use]
    pub fn admits(&self, outcome: &TerminalViewerOutcome) -> bool {
        let failed = matches!(outcome, TerminalViewerOutcome::Rejected(_));
        match self {
            Self::Attach { .. } => matches!(outcome, TerminalViewerOutcome::Attached) || failed,
            Self::Poll => {
                matches!(
                    outcome,
                    TerminalViewerOutcome::Empty | TerminalViewerOutcome::Record(_)
                ) || failed
            }
            Self::ReadProcessInfo => matches!(outcome, TerminalViewerOutcome::Record(_)) || failed,
            Self::ReadLifecycle { .. } => {
                matches!(outcome, TerminalViewerOutcome::LifecycleObserved { .. }) || failed
            }
            // Empty where that computer's time zone cannot be read.
            Self::ReadLocalTime => {
                matches!(
                    outcome,
                    TerminalViewerOutcome::LocalTime(_) | TerminalViewerOutcome::Empty
                ) || failed
            }
            Self::FrameApplied { .. } => {
                matches!(outcome, TerminalViewerOutcome::FeedbackAccepted) || failed
            }
            Self::NeedSnapshot { .. } => {
                matches!(outcome, TerminalViewerOutcome::FeedbackAccepted) || failed
            }
            Self::SetProjectionDemand { .. } => {
                matches!(outcome, TerminalViewerOutcome::FeedbackAccepted) || failed
            }
            Self::SetHistoryDemand { .. } => {
                matches!(outcome, TerminalViewerOutcome::FeedbackAccepted) || failed
            }
            Self::RowsApplied { .. } => {
                matches!(outcome, TerminalViewerOutcome::FeedbackAccepted) || failed
            }
            Self::HistoryObserved { .. } => {
                matches!(outcome, TerminalViewerOutcome::FeedbackAccepted) || failed
            }
            Self::SelectionGesture { .. } => {
                matches!(outcome, TerminalViewerOutcome::Record(_)) || failed
            }
            Self::SelectionCommand { .. } => {
                matches!(outcome, TerminalViewerOutcome::Record(_)) || failed
            }
            Self::SelectionExport { .. } => {
                matches!(outcome, TerminalViewerOutcome::Record(_)) || failed
            }
            Self::SelectionExportCancel { .. } => {
                matches!(outcome, TerminalViewerOutcome::Record(_)) || failed
            }
            // A matching echo is feedback; the Host's correlated refusal returns as its record.
            Self::SelectionExportChunkApplied { .. } => {
                matches!(
                    outcome,
                    TerminalViewerOutcome::FeedbackAccepted | TerminalViewerOutcome::Record(_)
                ) || failed
            }
            Self::ReadRows { .. } => {
                matches!(
                    outcome,
                    TerminalViewerOutcome::Record(_) | TerminalViewerOutcome::RowsRejected(_)
                ) || failed
            }
            Self::ReadViewportRows { .. } => {
                matches!(
                    outcome,
                    TerminalViewerOutcome::Record(_) | TerminalViewerOutcome::RowsRejected(_)
                ) || failed
            }
            Self::Detach => matches!(outcome, TerminalViewerOutcome::Detached) || failed,
            Self::Sample { seen, .. } => {
                let TerminalViewerOutcome::Sampled(steps) = outcome else {
                    return failed;
                };
                steps.iter().all(|step| {
                    let omitted = step.action == Self::Poll
                        && match step.outcome {
                            TerminalViewerOutcome::FrameSuperseded => true,
                            TerminalViewerOutcome::FrameUnchanged => seen.is_some(),
                            _ => false,
                        };
                    !matches!(step.action, Self::Sample { .. })
                        && (omitted || step.action.admits(&step.outcome))
                })
            }
        }
    }
}
