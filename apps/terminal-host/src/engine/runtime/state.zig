const std = @import("std");
const ghostty_vt = @import("ghostty-vt");
const identifiers = @import("terminal-host-model").identifiers;
const platform = @import("terminal-host-platform");
const monotonic = platform.monotonic;
const pty_process = platform.process;
const thread_sync = platform.thread_sync;
const terminal_geometry = @import("terminal-host-model").geometry;
const terminal_history = @import("../history/root.zig");
const terminal_input_ownership = @import("../input_ownership.zig");
const terminal_input_queue = @import("../input_queue.zig");
const terminal_projection = @import("../projection/root.zig");
const terminal_runtime_containment = @import("../runtime_containment.zig");
const terminal_runtime_startup = @import("../runtime_startup.zig");
const terminal_stream = @import("../terminal_stream.zig");
const EnterTimes = @import("../enter_times.zig").EnterTimes;
const program_resume = @import("../program_resume.zig");
const program_sequences = @import("../program_sequences.zig");
const contracts = @import("contracts.zig");
const graphics_media = @import("graphics_media.zig");
const journal = @import("journal.zig");
const paste_events = @import("paste_events.zig");
const terminal_resize = @import("terminal_resize.zig");

pub const State = struct {
    allocator: std.mem.Allocator,
    // terminal_mutex protects the monotonically increasing count of visible
    // time-driven Kitty animation frame changes.
    animation_condition: thread_sync.Condition = .{},
    animation_tick: u64 = 0,
    animation_thread: ?std.Thread = null,
    // terminal_mutex protects the canonical count and its deferred overflow
    // marker because Ghostty invokes bell synchronously while parsing output.
    bell_sequence: u64 = 0,
    bell_sequence_overflow_pending: bool = false,
    application_signal_pending_available: std.atomic.Value(bool) = .init(false),
    application_signal_pending: [contracts.max_pending_application_signals]contracts.ApplicationSignal = undefined,
    application_signal_pending_count: usize = 0,
    application_signal_pending_head: usize = 0,
    application_signal_sequence: u64 = 0,
    application_signal_sequence_staged: u64 = 0,
    application_signal_staged: [contracts.max_pending_application_signals]contracts.ApplicationSignal = undefined,
    application_signal_staged_count: usize = 0,
    clipboard_write_in_flight: bool = false,
    clipboard_write_pending: ?contracts.ClipboardWriteRequest = null,
    clipboard_write_sequence: u64 = 0,
    clipboard_write_staged: ?[]u8 = null,
    command_batch_active: bool = false,
    command_observation: @import("command_observation.zig").Tracker = .{},
    command_completion: ?contracts.TerminalCommandCompletion = null,
    command_completion_staged: ?contracts.TerminalCommandCompletion = null,
    command_sequence: u64 = 0,
    command_sequence_staged: u64 = 0,
    command_started_at_ns: ?u64 = null,
    command_started_at_ns_staged: ?u64 = null,
    command_timer: ?monotonic.Timer = null,
    cell_pixel_height: u16,
    cell_pixel_width: u16,
    // terminal_mutex protects the complete viewport requested by the latest
    // successfully committed resize owner. Terminal-driven geometry effects
    // may change canonical geometry but never replace this restore target.
    viewport_geometry: terminal_geometry.Geometry,
    child_exited: std.atomic.Value(bool) = .init(false),
    client_input_closed: bool = false,
    containment_confirmed: std.atomic.Value(bool) = .init(false),
    containment_mutex: thread_sync.Mutex = .{},
    exit_result: ?pty_process.ExitResult = null,
    // terminal_mutex and input_mutex jointly protect this irreversible gate.
    // Parser/state readers observe it while holding terminal_mutex; queue and
    // writer-start readers observe it while holding input_mutex.
    failure_fenced: bool = false,
    failure_fenced_atomic: std.atomic.Value(bool) = .init(false),
    // A successful engine fence winner owns the first bounded containment
    // attempt. A Host-originated fence reserves that attempt for Host cleanup;
    // later Host retries wait for an engine_pending owner to publish done.
    first_containment_attempt: terminal_runtime_containment.FirstAttemptGate = .{},
    feedback_sequence_overflow_pending: bool = false,
    generation: u64 = 1,
    history: terminal_history.Manager,
    input_ownership: terminal_input_ownership.Ledger,
    // input_mutex and input_condition protect attachment input ownership,
    // queue order, charged bytes, reservation identifiers, the writer stop
    // transition, and completion notifications that must not be missed between
    // a predicate check and wait.
    input_condition: thread_sync.Condition = .{},
    input_queue: terminal_input_queue.Queue,
    // Ghostty borrows this canonical path for temporary-file validation.
    kitty_temp_directory: ?[:0]u8 = null,
    input_mutex: thread_sync.Mutex = .{},
    metadata_change_pending: bool = false,
    metadata_published_connection_id: ?u64 = null,
    metadata_published_revision: u64 = 0,
    metadata_revision: std.atomic.Value(u64) = .init(0),
    has_active_projection: std.atomic.Value(bool) = .init(false),
    wake_on_output: std.atomic.Value(bool) = .init(true),
    last_headless_wake_ns: u64 = 0,
    headless_wake_timer: ?monotonic.Timer = null,
    // terminal_mutex and input_mutex jointly protect this monotonic epoch and
    // its irreversible exhaustion marker. Mouse preparation reads it under
    // terminal_mutex, while final publication and writer start read it under
    // both locks; every joint access follows terminal -> input order.
    mouse_input_epoch: u64 = 1,
    mouse_input_epoch_exhausted: bool = false,
    // Distinguishes an owner-requested read interruption from a normal PTY EOF.
    /// A forced end whose whole-Job fallback waits for a Keeper's release; the owner's dispatch
    /// thread alone sets it and retries the end with `continueForcedEnd`.
    forced_end_pending: bool = false,
    // Only the reader may publish pty_drained, and only after a non-aborted EOF.
    output_abort_requested: std.atomic.Value(bool) = .init(false),
    // One terminal atomic classification makes normal completion and fatal
    // failure mutually exclusive. Zero is pending, RuntimeFailureKind values
    // are failures, and normal_completion_classification is normal completion.
    // Once normal is published, later disposal diagnostics cannot rewrite the
    // retained terminal outcome.
    completion_classification: contracts.CompletionClassification = .{},
    reader_thread: ?std.Thread = null,
    release_process_identity: bool = false,
    revision: std.atomic.Value(u64) = .init(0),
    output_batches_since_sync: std.atomic.Value(u64) = .init(0),
    process: pty_process.Process,
    profile: contracts.OwnedProfile,
    progress: contracts.TerminalProgress = .{},
    // terminal_mutex owns the latest OSC 133 prompt evidence for prompt-gated input.
    prompt_gate: @import("prompt_gate.zig").Tracker = .{},
    progress_staged: ?contracts.TerminalProgress = null,
    /// Pastes offered as Kitty paste events that the program has not read yet.
    paste_holds: paste_events.Holds = .{},
    program_scanner: program_sequences.Scanner = .{},
    /// The OSC 7577 token and reports, owned by terminal_mutex.
    program_resume: program_resume.Records = .{},
    /// The committed OSC 7501 root record; staged with each reader batch.
    program_status: ?contracts.TerminalProgramStatus = null,
    program_status_staged: ?contracts.TerminalProgramStatus = null,
    // projection_mutex gives one encoder ownership of projection capture state.
    // The Host owner alone updates the projection cadence timestamp; engine
    // workers never read it.
    next_projection_at_ns: i128 = 0,
    projection: terminal_projection.Projection,
    projection_mutex: thread_sync.Mutex = .{},
    pty_drained: std.atomic.Value(bool) = .init(false),
    // Terminal-generated replies that could not be queued and were dropped;
    // a reply never fails the terminal.
    dropped_terminal_replies: std.atomic.Value(u64) = .init(0),
    // A failed Ghostty resize may leave its internal screen state undefined.
    // Once set, no new terminal work is admitted and the owner must tear down
    // the runtime instead of attempting to continue with mixed geometry.
    resize_fenced: std.atomic.Value(bool) = .init(false),
    // terminal_mutex owns the interval between a successful resize preflight
    // and its canonical commit or platform compensation. Normal completion
    // cannot publish while this effect is in flight.
    resize_effect_in_flight: bool = false,
    // A terminal-driven resize temporarily releases terminal_mutex for its
    // platform effect while the reader still owns the enclosing batch commit.
    // Shutdown and unrelated failure fencing wait for that exact transaction.
    reader_commit_in_progress: bool = false,
    /// The undoable stop, owned by terminal_mutex. `reader_pause_pending` mirrors whether it is
    /// requested, so the reader looks for it after each batch without the lock.
    reader_pause: contracts.ReaderPause = .none,
    reader_pause_pending: std.atomic.Value(bool) = .init(false),
    /// terminal_mutex owns the move and whether the wait thread observed the program's end, so a
    /// move never starts after that observation and the observation waits while a move is held.
    move: contracts.Move = .none,
    exit_observed: bool = false,
    /// Input cleanups of attachments that left while the terminal moved, in order.
    deferred_input: std.ArrayList(contracts.DeferredInput) = .empty,
    // terminal_mutex protects this one-shot epoch. Failure publication advances
    // it so a frame encoded before the fence cannot commit after containment
    // makes retained read-only state available again.
    read_commit_epoch: u64 = 0,
    stream: terminal_stream.Stream,
    stream_allocator: terminal_stream.BoundedAllocator,
    // Only the reader thread touches this between runtime start and the final worker join.
    graphics_media: graphics_media.State = .{},
    journal: journal.Journal = .{},
    /// Set while a lost Host's journal is replayed, before any worker runs or a program is adopted:
    /// when that journal began, as Unix nanoseconds. The program already got every answer, so none
    /// is sent, and nothing reaches its console, processes, or files.
    replayed_since_ns: ?u64 = null,
    scrollback_bytes: usize,
    // terminal_mutex owns Ghostty's opaque compression activity observation,
    // the client-input/output interaction serial, the idle deadline, and the
    // outcome of the latest bounded step.
    scrollback_compression: contracts.ScrollbackCompressionSchedule = .{},
    // terminal_mutex protects the bounded DEC synchronized-output interval.
    // The deadline shares the runtime monotonic clock used by terminal
    // feedback and is absent whenever the canonical mode is disabled.
    synchronized_output_deadline_ns: ?u64 = null,
    // terminal_mutex protects the bounded wait for a paint that began by hiding the cursor.
    cursor_paint_deadline_ns: ?u64 = null,
    startup: terminal_runtime_startup.Gate = .{},
    terminal: ghostty_vt.Terminal,
    // terminal_mutex protects terminal parsing, history, generation, scrollback,
    // and cell geometry as one state transition.
    terminal_condition: thread_sync.Condition = .{},
    terminal_driven_resize_target: ?terminal_geometry.Geometry = null,
    // terminal_mutex protects where the console's own screen starts while a resize is applied, and
    // from the first resize behind the alternate screen until the primary one shows again.
    console_top: ?terminal_resize.ConsoleTop = null,
    terminal_mutex: thread_sync.Mutex = .{},
    terminal_resize_failure_pending: bool = false,
    testing_hooks: contracts.RuntimeTestingHooks = .{},
    threads_joined: bool = false,
    // input_mutex protects this count of published client inputs other than
    // focus reports; the prompt gate compares it with its anchor.
    typed_input_sequence: u64 = 0,
    /// When Enter was pressed; `input_mutex` guards it.
    enter_times: EnterTimes = .{},
    // input_mutex protects this record of where a person last acted and where
    // the last screen-gated key was typed; the screen gate reads it.
    screen_gate_input: @import("screen_gate.zig").InputRecord = .{},
    wait_thread: ?std.Thread = null,
    /// input_mutex owns it. A paused writer keeps what a program left unread in the queue.
    writer_pause: contracts.WriterPause = .none,
    writer_stop: bool = false,
    writer_stopped: std.atomic.Value(bool) = .init(false),
    writer_thread: ?std.Thread = null,
    written_since_sync: std.atomic.Value(usize) = .init(0),
};
