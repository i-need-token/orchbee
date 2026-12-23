const common = @import("encode_common.zig");
const host = @import("encode_host.zig");
const interaction = @import("encode_interaction.zig");
const metadata = @import("encode_metadata.zig");
const terminal = @import("encode_terminal.zig");
const theme = @import("encode_theme.zig");

pub const empty_control = common.empty_control;
pub const identifierText = common.identifierText;

pub const protocolRejected = host.protocolRejected;
pub const helloAccepted = host.helloAccepted;
pub const writeHelloAccepted = host.writeHelloAccepted;
pub const typedFailure = host.typedFailure;
pub const writeTypedFailure = host.writeTypedFailure;
pub const writeTypedFailureWithReason = host.writeTypedFailureWithReason;
pub const typedFailureWithReason = host.typedFailureWithReason;
pub const terminalIdentity = host.terminalIdentity;
pub const terminalDefaultsAccepted = host.terminalDefaultsAccepted;
pub const writeTerminalDefaultsAccepted = host.writeTerminalDefaultsAccepted;
pub const terminalConfigurationAccepted = host.terminalConfigurationAccepted;
pub const writeTerminalConfigurationAccepted = host.writeTerminalConfigurationAccepted;
pub const terminalList = host.terminalList;
pub const terminalListHeld = host.terminalListHeld;
pub const terminalSummary = host.terminalSummary;
pub const terminalLifecycleSnapshot = @import("encode_lifecycle.zig").terminalLifecycleSnapshot;
pub const terminalExited = host.terminalExited;
pub const terminalFailed = host.terminalFailed;
pub const terminalMetadataChanged = metadata.terminalMetadataChanged;
pub const terminalApplicationSignal = metadata.terminalApplicationSignal;

pub const terminalThemeResult = theme.terminalThemeResult;
pub const writeTerminalThemeResult = theme.writeTerminalThemeResult;
pub const terminalThemeState = theme.terminalThemeState;
pub const writeTerminalThemeState = theme.writeTerminalThemeState;

pub const terminalAcknowledged = terminal.terminalAcknowledged;
pub const writeTerminalAcknowledged = terminal.writeTerminalAcknowledged;
pub const terminalStartAccepted = terminal.terminalStartAccepted;
pub const writeTerminalStartAccepted = terminal.writeTerminalStartAccepted;
pub const attachmentCapabilities = terminal.attachmentCapabilities;
pub const writeAttachmentCapabilities = terminal.writeAttachmentCapabilities;
pub const resizeLeaseChanged = terminal.resizeLeaseChanged;
pub const writeResizeLeaseChanged = terminal.writeResizeLeaseChanged;
pub const attachmentAcknowledged = terminal.attachmentAcknowledged;
pub const writeAttachmentAcknowledged = terminal.writeAttachmentAcknowledged;
pub const inputAccepted = terminal.inputAccepted;
pub const writeInputAccepted = terminal.writeInputAccepted;
pub const projectionDemandAccepted = terminal.projectionDemandAccepted;
pub const writeProjectionDemandAccepted = terminal.writeProjectionDemandAccepted;
pub const writeFrameApplied = terminal.writeFrameApplied;
pub const writeNeedSnapshot = terminal.writeNeedSnapshot;
pub const projectionBlocked = terminal.projectionBlocked;
pub const resizeAccepted = terminal.resizeAccepted;
pub const writeResizeAccepted = terminal.writeResizeAccepted;
pub const writeTerminalControlAccepted = terminal.writeTerminalControlAccepted;

pub const writeRowsApplied = interaction.writeRowsApplied;
pub const writeHistoryDemandAccepted = interaction.writeHistoryDemandAccepted;
pub const writeHistoryObserved = interaction.writeHistoryObserved;
pub const writeSelectionExportChunkApplied = interaction.writeSelectionExportChunkApplied;
pub const historyChanged = interaction.historyChanged;
pub const terminalBell = interaction.terminalBell;
pub const terminalClipboardWriteRequest = interaction.terminalClipboardWriteRequest;
pub const selectionChanged = interaction.selectionChanged;
pub const writeSelectionChanged = interaction.writeSelectionChanged;
pub const selectionExportStarted = interaction.selectionExportStarted;
pub const selectionExportFinished = interaction.selectionExportFinished;
pub const writeSelectionExportFinished = interaction.writeSelectionExportFinished;
pub const KeeperProcess = @import("encode_keeper.zig").KeeperProcess;
pub const keeperNamed = @import("encode_keeper.zig").keeperNamed;
pub const terminalUnheld = @import("encode_keeper.zig").terminalUnheld;
/// The `handover` capability's answers.
pub const handover = @import("encode_handover.zig");
/// The `background-programs` capability's answers and events.
pub const program = @import("encode_program.zig");
/// The `terminal-processes` capability's answers.
pub const processes = @import("encode_processes.zig");
pub const processInfo = @import("encode_process.zig").processInfo;
pub const processInfoWithLaunchKind = @import("encode_process.zig").processInfoWithLaunchKind;
