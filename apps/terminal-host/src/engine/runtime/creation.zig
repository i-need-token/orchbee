const std = @import("std");
const target_builtin = @import("builtin");
const ghostty_vt = @import("ghostty-vt");
const model = @import("terminal-host-model");
const platform = @import("terminal-host-platform");
const monotonic = platform.monotonic;
const pty_process = platform.process;
const thread_sync = platform.thread_sync;
const temp_directory = platform.temp_directory;
const protocol = @import("terminal-protocol");
const max_unfinished_output_bytes = @import("../handover/root.zig").engine_section.max_unfinished_output_bytes;
const terminal_profile = @import("../profile.zig");
const terminal_runtime_launch = @import("../runtime_launch.zig");
const contracts = @import("contracts.zig");
const state = @import("state.zig");
const output_ops = @import("output.zig");
const feedback_ops = @import("feedback.zig");
const png_decoder = @import("../png_decoder.zig");
const program_resume = @import("../program_resume.zig");
const output_seed = @import("../output_seed.zig");
const writer_ops = @import("writer.zig");
const wait_thread_ops = @import("wait_thread.zig");
const animation_ops = @import("animation.zig");
const graphics_media = @import("graphics_media.zig");
const paste_events = @import("paste_events.zig");
const terminal_geometry_effects = @import("terminal_geometry_effects.zig");
const terminal_stream = @import("../terminal_stream.zig");

pub const SystemThreadSpawner = struct {
    fn spawn(
        _: *SystemThreadSpawner,
        comptime thread_function: anytype,
        runtime: anytype,
    ) !std.Thread {
        return std.Thread.spawn(platform.thread_stack.default_budget, thread_function, .{runtime});
    }
};

pub fn create(
    allocator: std.mem.Allocator,
    launch: pty_process.Launch,
) !*state.State {
    return createWithOptions(allocator, launch, .{});
}

pub fn createWithOptions(
    allocator: std.mem.Allocator,
    launch: pty_process.Launch,
    options: contracts.Options,
) !*state.State {
    var spawner: SystemThreadSpawner = .{};
    return createWithOptionsUsingSpawner(allocator, launch, options, &spawner);
}

pub fn createWithOptionsUsingSpawner(
    allocator: std.mem.Allocator,
    launch: pty_process.Launch,
    options: contracts.Options,
    spawner: anytype,
) !*state.State {
    png_decoder.install();
    const checked = try terminal_runtime_launch.prepare(allocator, launch, options);
    const resolved_launch = checked.process_launch;
    const resolved_options = checked.runtime_options;

    const colors = try terminal_profile.terminalColors(resolved_options.profile);
    const self = try allocator.create(state.State);
    errdefer allocator.destroy(self);

    const resources = resources: {
        var profile = try contracts.OwnedProfile.init(allocator, resolved_options.profile);
        errdefer profile.deinit(allocator);

        const kitty_temp_directory = try temp_directory.resolveOwned(allocator);
        errdefer allocator.free(kitty_temp_directory);

        const terminal = try freshTerminal(allocator, &profile, colors, .{
            .columns = resolved_launch.columns,
            .rows = resolved_launch.rows,
            .cell_pixel_width = resolved_options.cell_pixel_width,
            .cell_pixel_height = resolved_options.cell_pixel_height,
        }, resolved_options.scrollback_bytes, kitty_temp_directory);
        break :resources .{
            .kitty_temp_directory = kitty_temp_directory,
            .profile = profile,
            .terminal = terminal,
        };
    };

    self.* = .{
        .allocator = allocator,
        .cell_pixel_height = resolved_options.cell_pixel_height,
        .command_timer = monotonic.Timer.start() catch null,
        .input_queue = .init(allocator),
        .input_ownership = .init(allocator),
        .kitty_temp_directory = resources.kitty_temp_directory,
        .screen_gate_input = .launched,
        .cell_pixel_width = resolved_options.cell_pixel_width,
        .viewport_geometry = .{
            .cell_pixel_height = resolved_options.cell_pixel_height,
            .cell_pixel_width = resolved_options.cell_pixel_width,
            .columns = resolved_launch.columns,
            .rows = resolved_launch.rows,
        },
        .process = undefined,
        .profile = resources.profile,
        .projection = .init(allocator),
        .history = .init(allocator),
        .stream = undefined,
        .stream_allocator = .init(allocator, terminal_stream.osc_allocation_limit_bytes),
        .scrollback_bytes = resolved_options.scrollback_bytes,
        .terminal = resources.terminal,
    };
    adoptTestingHooks(self, spawner);
    errdefer cleanupFailedThreadStartup(self);
    wireStream(self);
    if (resolved_options.output_seed) |seed|
        output_seed.apply(&self.stream, seed, if (pty_process.keeps_console_screen) .history else .in_view);
    self.program_resume.token = program_resume.mintToken();
    // The last entry for a name decides, so no launch names the token itself.
    const environment = try std.mem.concat(allocator, pty_process.EnvironmentDelta, &.{
        resolved_launch.environment,
        &.{.{ .name = pty_process.resume_token_name, .value = &self.program_resume.token.? }},
    });
    defer allocator.free(environment);
    var process_launch = resolved_launch;
    process_launch.environment = environment;
    try startWorkers(self, process_launch, spawner);
    return self;
}

/// An empty engine at `geometry`, with `colors`, the profile's cursor defaults, and the Host's image
/// limits: a launched terminal's, a recovered one's, and a moved one's whose screen did not restore.
pub fn freshTerminal(
    allocator: std.mem.Allocator,
    profile: *const contracts.OwnedProfile,
    colors: ghostty_vt.Terminal.Colors,
    geometry: model.geometry.Geometry,
    scrollback_bytes: usize,
    kitty_temp_directory: [:0]const u8,
) !ghostty_vt.Terminal {
    var terminal: ghostty_vt.Terminal = try .init(thread_sync.io(), allocator, .{
        .cols = geometry.columns,
        .colors = colors,
        .default_cursor_blink = profile.default_cursor_blinking,
        .default_cursor_style = profile.cursorStyle(),
        // Grapheme clustering is on by default, matching Ghostty's grapheme-width-method = unicode.
        .default_modes = .{
            .cursor_blinking = profile.default_cursor_blinking,
            .grapheme_cluster = true,
        },
        .kitty_image_loading_limits = kittyLoadingLimits(kitty_temp_directory),
        .kitty_image_storage_limit = protocol.Limits.terminal_graphics_resource_bytes,
        .max_scrollback_bytes = scrollback_bytes,
        .rows = geometry.rows,
    });
    terminal.width_px = @as(u32, geometry.columns) * geometry.cell_pixel_width;
    terminal.height_px = @as(u32, geometry.rows) * geometry.cell_pixel_height;
    profile.applyCursorDefaults(&terminal);
    return terminal;
}

pub fn kittyLoadingLimits(temporary_directory: [:0]const u8) ghostty_vt.kitty.graphics.LoadingImage.Limits {
    return .{
        .file = true,
        .temporary_file = .{ .enabled = .{ .directory = temporary_directory } },
        .shared_memory = target_builtin.os.tag != .windows,
    };
}

pub fn adoptTestingHooks(self: *state.State, spawner: anytype) void {
    if (comptime target_builtin.is_test and
        @hasDecl(@TypeOf(spawner.*), "terminalRuntimeTestingHooks"))
    {
        self.testing_hooks = spawner.terminalRuntimeTestingHooks();
    }
}

/// Creates the runtime's stream over its terminal at its final address and routes the parser's
/// effects to the runtime.
pub fn wireStream(self: *state.State) void {
    self.stream = .init(.{
        .allocator = self.stream_allocator.allocator(),
        .handler = .init(&self.terminal),
    });
    // Kept beside the bounded allocator, so no unfinished sequence takes from what its command needs.
    self.stream.continuation = .init(self.allocator, max_unfinished_output_bytes);
    const effects = &self.stream.handler.terminal_handler.effects;
    effects.bell = output_ops.bellEffect;
    effects.write_pty = output_ops.writePtyEffect;
    effects.color_scheme = output_ops.colorSchemeEffect;
    effects.device_attributes = output_ops.deviceAttributesEffect;
    effects.enquiry = output_ops.enquiryEffect;
    effects.size = output_ops.sizeEffect;
    effects.title_changed = output_ops.metadataChangedEffect;
    effects.pwd_changed = output_ops.metadataChangedEffect;
    effects.xtversion = output_ops.versionEffect;
    self.stream.handler.column_mode = terminal_geometry_effects.columnModeEffect;
    self.stream.handler.mode_changed = output_ops.modeChangedEffect;
    self.stream.handler.full_reset = output_ops.fullResetEffect;
    self.stream.handler.clipboard_contents = feedback_ops.clipboardContentsEffect;
    self.stream.handler.progress_report = feedback_ops.progressReportEffect;
    self.stream.handler.semantic_prompt = feedback_ops.semanticPromptEffect;
    self.stream.handler.metadata_reset = output_ops.metadataResetEffect;
    self.stream.handler.kitty_graphics = graphics_media.takeEffect;
    self.stream.handler.kitty_clipboard = paste_events.readEffect;
    self.stream.handler.terminal_handler.apc_handler.unknown_max_bytes =
        feedback_ops.max_private_application_signal_apc_bytes;
    self.stream.handler.terminal_handler.unknown_sequence =
        feedback_ops.privateApplicationSignalEffect;
}

/// Starts the workers behind the startup gate, then the process, then opens the gate. On failure
/// the caller runs `cleanupFailedThreadStartup`.
pub fn startWorkers(self: *state.State, launch: pty_process.Launch, spawner: anytype) !void {
    self.wait_thread = try spawner.spawn(wait_thread_ops.waitThread, self);
    self.reader_thread = try spawner.spawn(output_ops.readerThread, self);
    self.writer_thread = try spawner.spawn(writer_ops.writerThread, self);
    self.animation_thread = try spawner.spawn(animation_ops.animationThread, self);
    self.process = try pty_process.Process.spawn(self.allocator, launch);
    self.process.registerReaderThread(self.reader_thread.?.getHandle());
    self.startup.ready();
}

/// Starts the workers of a runtime whose process is already adopted, behind the startup gate,
/// which stays shut until the caller opens it. On failure the caller runs
/// `cleanupFailedThreadStartup` and then releases the process.
pub fn startGatedWorkers(self: *state.State, spawner: anytype) !void {
    self.wait_thread = try spawner.spawn(wait_thread_ops.waitThread, self);
    self.reader_thread = try spawner.spawn(output_ops.readerThread, self);
    self.writer_thread = try spawner.spawn(writer_ops.writerThread, self);
    self.animation_thread = try spawner.spawn(animation_ops.animationThread, self);
    self.process.registerReaderThread(self.reader_thread.?.getHandle());
}

pub fn cleanupFailedThreadStartup(self: *state.State) void {
    // Workers are deliberately gated before process creation. A failed
    // thread start or process spawn therefore has no child owned by this
    // partially-constructed runtime; wake and join only the workers that
    // were successfully created.
    self.startup.abort();
    if (self.wait_thread) |thread| thread.join();
    if (self.reader_thread) |thread| thread.join();
    if (self.writer_thread) |thread| thread.join();
    if (self.animation_thread) |thread| thread.join();
    self.stream.deinit();
    self.stream_allocator.deinit();
    feedback_ops.deinit(self);
    self.program_resume.deinit(self.allocator);
    self.history.deinit(&self.terminal);
    self.input_ownership.deinit();
    self.terminal.deinit(self.allocator);
    if (self.kitty_temp_directory) |path| self.allocator.free(path);
    self.input_queue.deinit();
    self.profile.deinit(self.allocator);
    self.projection.deinit();
}
