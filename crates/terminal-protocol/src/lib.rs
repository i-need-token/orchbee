//! Rust bindings and bounded codecs for Terminal Host envelopes, controls and text projections.
//! The Terminal Host contract owns wire semantics; this binding neither opens connections nor
//! owns handshake state, terminal execution or platform effects.

mod attachment;
mod background_program;
mod cell_color;
mod control;
mod creation;
mod envelope;
mod error;
mod frame_route;
mod geometry;
mod graphics_decode;
mod handover;
pub use graphics_decode::{
    GRAPHICS_DECODE_REQUEST_HEADER_BYTES, GRAPHICS_DECODE_RESULT_HEADER_BYTES,
    GraphicsDecodeRequest, GraphicsDecodeResult, MAXIMUM_GRAPHICS_PNG_BYTES,
    MAXIMUM_GRAPHICS_RGBA_BYTES, decode_graphics_decode_request, decode_graphics_decode_result,
    encode_graphics_decode_request, encode_graphics_decode_result,
};
mod history;
mod identity;
mod input;
mod input_authority;
mod inventory;
mod lifecycle;
mod limits;
mod message;
mod output_staging;
pub use output_staging::{
    MAXIMUM_STAGED_OUTPUT_BYTES, OUTPUT_STAGING_HEADER_BYTES, OutputStaged,
    decode_terminal_output_staged, encode_stage_terminal_output, encode_terminal_output_staged,
};
mod process_info;
mod process_table;
mod projection_buffer;
mod projection_demand;
mod projection_feedback;
mod resize;
mod row_access;
mod row_window;
mod screen_control;
mod selection;
mod selection_export;
mod selection_export_chunk;
mod semantic_input;
mod terminal_configuration;
mod terminal_effect;
mod terminal_fact;
mod terminal_graphics;
mod theme_control;
mod version;
mod wire_constants;

pub use attachment::{
    AttachTerminal, AttachmentCapabilities, AttachmentCapabilityState, AttachmentControl,
    AttachmentTarget, EncodedAttachmentControl, ResizeLeaseChanged,
    UpdateAttachmentInputCapability, decode_attachment_control, encode_attachment_control,
};
pub use background_program::{
    CANCEL_PROGRAM_KIND, DISPOSE_PROGRAM_KIND, EncodedProgramRequest, LIST_PROGRAMS_KIND,
    MAXIMUM_PROGRAM_LABEL_BYTES, MAXIMUM_PROGRAM_OUTPUT_CHUNK_BYTES, MAXIMUM_PROGRAM_PAGE,
    PROGRAM_EXITED_KIND, ProgramAnswer, ProgramExit, ProgramExited, ProgramId, ProgramRequest,
    ProgramStream, ProgramStreamFacts, ProgramSummary, READ_PROGRAM_OUTPUT_KIND,
    RECOVER_PROGRAM_KIND, START_PROGRAM_KIND, StartProgram, decode_program_answer,
    decode_program_exited, encode_program_request,
};
pub use cell_color::{
    COLOR_DEFAULT, COLOR_NONE, COLOR_PALETTE, COLOR_RGB_MASK, terminal_palette_index,
};
pub use control::{
    ConnectionControl, EncodedConnectionControl, Hello, HelloAccepted,
    PROMPT_UNCONFIRMED_FAILURE_CODE, PromptUnconfirmedReason, ProtocolRejected,
    ProtocolRejectionReason, SPAWN_FAILED_FAILURE_CODE, SpawnFailureReason, TypedFailure,
    TypedFailureReason, decode_connection_control, encode_connection_control,
};
pub use creation::{
    CreateTerminal, CursorShape, DeviceAttributes, EncodedTerminalCreationControl,
    EnvironmentOverlayEntry, LaunchEnvironmentEntry, LaunchStartMode, TerminalCreationControl,
    TerminalLaunch, TerminalProfile, decode_terminal_creation_control,
    encode_terminal_creation_control,
};
pub use envelope::{
    DecodedEnvelope, Envelope, decode_transport_envelope, encode_transport_envelope,
};
pub use error::{ProtocolError, ProtocolErrorCode};
pub use frame_route::{
    TERMINAL_FRAME_HEADER_BYTES, TerminalFrameRoute, inspect_terminal_frame_route,
};
pub use geometry::TerminalPixelGeometry;
pub use handover::{
    AttachKeeper, DiscardOutcome, DiscardTarget, EncodedHandoverControl, HandoverControl,
    HandoverProcess, HandoverRecordChunk, HandoverRecordWritten, HandoverRefusal, ImportTerminal,
    MAXIMUM_HANDOVER_RECORD_SIZE, QuiesceTerminal, ReadHandoverRecord, RecoverTerminal,
    ResumeOutcome, TerminalQuiesced, TerminalResumed, decode_handover_control,
    decode_handover_refusal, decode_keeper_event, encode_handover_control,
};
pub use history::{
    EncodedHistoryControl, HistoryAnchorStatus, HistoryChanged, HistoryControl, HistoryDemand,
    HistoryDemandAccepted, HistoryObserved, SetHistoryDemand, decode_history_control,
    encode_history_control,
};
pub use identity::{
    AttachmentId, ClientId, CorrelationId, CreationId, HostEpoch, IdentityError, TerminalId,
    TerminalThemeOperationId,
};
pub use input::{
    EncodedInputMessage, FOCUS_INPUT_KIND, InputAccepted, InputMessage, KEY_INPUT_KIND,
    MAXIMUM_WRITE_INPUT_PAYLOAD_BYTES, MOUSE_INPUT_KIND, PASTE_FILE_INPUT_KIND, PASTE_INPUT_KIND,
    PROMPT_LINE_INPUT_KIND, REGION_GATED_KEY_INPUT_KIND, SCREEN_GATED_KEY_INPUT_KIND,
    TEXT_INPUT_KIND, WRITE_INPUT_HEADER_BYTES, WriteInput, decode_input_message,
    encode_input_message,
};
pub use inventory::{
    ColorScheme, EncodedInventoryControl, FailureContainment, HandoverState, InventoryControl,
    ListTerminals, TerminalGeometry, TerminalInventoryCursor, TerminalList, TerminalSummary,
    TerminalSummaryCore, TerminalTheme, TerminalThemeState, decode_inventory_control,
    encode_inventory_control,
};
pub use lifecycle::{
    EncodedLifecycleControl, LifecycleControl, ReadTerminalLifecycle, StartTerminal,
    StartTransition, TerminalExited, TerminalFailed, TerminalLifecycleSnapshot,
    TerminalLifecycleState, TerminalStartAccepted, TerminalTarget, decode_lifecycle_control,
    encode_lifecycle_control,
};
pub use limits::{
    MAXIMUM_CELL_PIXEL_DIMENSION, MAXIMUM_CLIPBOARD_TEXT_BYTES, MAXIMUM_CONTROL_JSON_BYTES,
    MAXIMUM_ENVIRONMENT_NAME_BYTES, MAXIMUM_ENVIRONMENT_OVERLAY_ENTRIES,
    MAXIMUM_ENVIRONMENT_OVERLAY_VALUE_BYTES, MAXIMUM_FRAME_CELLS, MAXIMUM_FRAME_COLUMNS,
    MAXIMUM_FRAME_ROWS, MAXIMUM_HANDOVER_RECORD_BYTES, MAXIMUM_HANDOVER_RECORD_CHUNK_BYTES,
    MAXIMUM_INPUT_BYTES, MAXIMUM_INVENTORY_PAGE_TERMINALS, MAXIMUM_KEY_TEXT_BYTES,
    MAXIMUM_LAUNCH_ARGUMENTS, MAXIMUM_LAUNCH_ENVIRONMENT_ENTRIES,
    MAXIMUM_OPTIONAL_FEATURE_NAME_BYTES, MAXIMUM_OPTIONAL_FEATURES, MAXIMUM_PASTE_AUTO_INPUT_BYTES,
    MAXIMUM_PASTE_AUTO_INPUT_PAYLOAD_BYTES, MAXIMUM_RAW_PAYLOAD_BYTES, MAXIMUM_RGB_VALUE,
    MAXIMUM_ROW_WINDOW_BYTES, MAXIMUM_ROW_WINDOW_ROWS, MAXIMUM_SCROLLBACK_BYTES,
    MAXIMUM_SELECTION_EXPORT_BYTES, MAXIMUM_SELECTION_EXPORT_CHUNK_BYTES,
    MAXIMUM_SELECTION_PREVIEW_BYTES, MAXIMUM_SEMANTIC_INPUT_PAYLOAD_BYTES,
    MAXIMUM_TERMINAL_APPLICATION_SIGNAL_BYTES, MAXIMUM_TERMINAL_FRAME_BYTES,
    MAXIMUM_TERMINAL_METADATA_TEXT_BYTES, MAXIMUM_TERMINAL_PIXEL_EXTENT,
    MAXIMUM_TERMINAL_PROFILE_FEATURES, MAXIMUM_TERMINAL_RESPONSE_BYTES, MAXIMUM_TEXT_CELL_BYTES,
    MAXIMUM_TRANSPORT_RECORD_BYTES, MAXIMUM_TYPED_FAILURE_CODE_BYTES,
    MAXIMUM_TYPED_FAILURE_MESSAGE_BYTES, PROMPT_LINE_QUIET_MILLISECONDS,
    SCREEN_GATE_QUIET_MILLISECONDS, TERMINAL_THEME_PALETTE_ENTRIES,
    TRANSPORT_ENVELOPE_HEADER_BYTES,
};
pub use message::{
    MESSAGE_CONTRACTS, MessageContract, MessageRole, PayloadEncoding, RequestMessageContract,
    message_contract,
};
pub use process_info::{
    EncodedProcessInfoControl, MAXIMUM_ENTER_TIMES, MAXIMUM_PROCESS_SAMPLE_ROWS,
    MAXIMUM_PROCESS_TEXT_UTF16_UNITS, MAXIMUM_RESUME_COMMAND_WORDS, MAXIMUM_RESUME_REPORTS,
    ProcessInfoControl, READ_PROCESS_INFO_KIND, ReadProcessInfo, TerminalHostSystem,
    TerminalLaunchKind, TerminalProcess, TerminalProcessConsole, TerminalProcessInfo,
    TerminalResumeCommand, TerminalResumeEvidence, TerminalResumeReport,
    decode_process_info_control, encode_process_info_control, process_arguments,
    split_posix_command_line,
};
pub use process_table::{
    END_PROCESSES_KIND, EndProcesses, InheritedTerminal, MAXIMUM_ENDED_PROCESSES, ProcessEnd,
    ProcessFacts, ProcessIdentity, ProcessOwner, ProcessPage, ProcessPageCursor, ProcessProgram,
    ProcessRow, ProcessRowOwner, ProcessSampleFacts, READ_PROCESSES_KIND, ReadProcesses,
    decode_process_ends, decode_process_page, encode_end_processes, encode_read_processes,
};
pub use projection_buffer::{
    TerminalProjectionBuffer, TerminalProjectionCell, TerminalProjectionRow,
    decode_terminal_projection_buffer,
};
pub use projection_demand::{
    EncodedProjectionDemandControl, ProjectionBlockReason, ProjectionBlocked, ProjectionDemand,
    ProjectionDemandAccepted, ProjectionDemandControl, SetProjectionDemand,
    decode_projection_demand_control, encode_projection_demand_control,
};
pub use projection_feedback::{
    EncodedProjectionFeedbackControl, FrameApplied, NeedSnapshot, ProjectionFeedbackControl,
    SnapshotReason, decode_projection_feedback_control, encode_projection_feedback_control,
};
pub use resize::{
    EncodedResizeControl, ResizeAccepted, ResizeControl, ResizeTerminal, decode_resize_control,
    encode_resize_control,
};
pub use row_access::{
    EncodedRowAccessControl, ReadRows, RowAccessControl, RowRevisionPolicy, RowWindowDetail,
    RowWindowOrigin, RowWindowPurpose, RowsApplied, decode_row_access_control,
    encode_row_access_control,
};
pub use row_window::{
    TERMINAL_ROW_WINDOW_HEADER_BYTES, TerminalRenderRowWindow, TerminalRowPromptClass,
    TerminalRowWindowRoute, TerminalTextCellMapping, TerminalTextRowWindow, TerminalTextWindowRow,
    decode_terminal_render_row_window, decode_terminal_text_row_window,
    extract_terminal_text_selection, inspect_terminal_row_window_route,
};
pub use screen_control::{
    ClearTerminal, EncodedScreenControl, ScreenControl, ScreenControlOperation,
    TerminalControlAccepted, decode_screen_control, encode_screen_control,
};
pub use selection::{
    EncodedSelectionControl, SelectionChanged, SelectionChangedState, SelectionCommand,
    SelectionCommandKind, SelectionControl, SelectionGesture, SelectionGestureAction,
    SelectionGestureGeometry, SelectionGesturePosition, SelectionPoint, SelectionViewportPoint,
    decode_selection_control, encode_selection_control,
};
pub use selection_export::{
    EncodedSelectionExportControl, SelectionExport, SelectionExportCancel,
    SelectionExportCancelReason, SelectionExportChunkApplied, SelectionExportControl,
    SelectionExportFinished, SelectionExportFormat, SelectionExportStarted, SelectionExportStatus,
    decode_selection_export_control, encode_selection_export_control,
};
pub use selection_export_chunk::{
    EncodedSelectionExportChunk, MAXIMUM_SELECTION_EXPORT_CHUNK_PAYLOAD_BYTES,
    SELECTION_EXPORT_CHUNK_HEADER_BYTES, SelectionExportChunk, SelectionExportChunkRoute,
    decode_selection_export_chunk, decode_selection_export_chunk_route,
    encode_selection_export_chunk,
};
pub use semantic_input::{
    FOCUS_INPUT_BYTES, FocusInput, KEY_INPUT_HEADER_BYTES, KeyAction, KeyInput,
    MAXIMUM_PASTE_FILE_PATH_BYTES, MAXIMUM_REGION_GATED_PRESSES, MOUSE_INPUT_BYTES, MouseAction,
    MouseButton, MouseInput, PASTE_AUTO_INPUT_HEADER_BYTES, PASTE_FILE_INPUT_HEADER_BYTES,
    PASTE_FILE_MEDIA_TYPES, PASTE_INPUT_HEADER_BYTES, PROMPT_LINE_INPUT_HEADER_BYTES,
    PasteAutoInput, PasteFileInput, PasteInput, PromptLineInput,
    REGION_GATED_KEY_INPUT_HEADER_BYTES, RegionGatedAction, RegionGatedKey, RegionGatedKeyInput,
    RegionGatedRequest, SCREEN_GATED_KEY_INPUT_BYTES, SCREEN_REGION_DIGEST_BYTES,
    ScreenGatedAction, ScreenGatedKey, ScreenGatedKeyInput, ScreenGatedKeyRequest,
    ScreenGatedProcess, ScreenRegion, TEXT_INPUT_HEADER_BYTES, TerminalKeyCode, TerminalModifiers,
    TextInput,
};
pub use terminal_configuration::{
    EncodedTerminalConfigurationControl, SetTerminalDefaults, TerminalConfiguration,
    TerminalConfigurationAccepted, TerminalConfigurationControl, TerminalDefaultsAccepted,
    UpdateTerminalConfiguration, decode_terminal_configuration_control,
    encode_terminal_configuration_control,
};
pub use terminal_effect::{
    EncodedTerminalEffectEvent, TerminalApplicationSignal, TerminalApplicationSignalChannel,
    TerminalBell, TerminalClipboardWriteRequest, TerminalEffectEvent, TerminalMetadataChanged,
    decode_terminal_effect_event, encode_terminal_effect_event,
};
pub use terminal_fact::{
    ExitResult, ProcessObservation, RuntimeCleanupFailure, RuntimeFailure, TerminalIdentity,
    format_exit_code,
};
pub use terminal_graphics::{
    TerminalGraphics, TerminalGraphicsImage, TerminalGraphicsImageFormat,
    TerminalGraphicsPlacement, TerminalGraphicsUpdateKind, decode_terminal_graphics,
};
pub use theme_control::{
    ApplyTerminalTheme, EncodedThemeControl, TerminalThemeResult, TerminalThemeTransition,
    ThemeControl, decode_theme_control, encode_theme_control,
};
pub use version::{CURRENT_PROTOCOL_VERSION, ProtocolVersion};

mod text_frame;
pub use text_frame::{
    MouseFormat, MouseTracking, TerminalCommandCompletion, TerminalCommandObservation,
    TerminalInteraction, TerminalObservedCommand, TerminalProgramState, TerminalProgramStatus,
    TerminalProgress, TerminalProgressValue, TerminalSgrStyle, TerminalTextCell,
    TerminalTextCursor, TerminalTextFrame, TerminalTextRow, TerminalTextStyle,
    decode_terminal_text_frame, terminal_sgr_style,
};
