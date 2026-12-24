comptime {
    _ = @import("codex_commands_test.zig");
    _ = @import("fatal_record_test.zig");
    _ = @import("process_table_test.zig");
    _ = @import("process_test.zig");
    _ = @import("windows_launch_test.zig");
    _ = @import("windows_path_test.zig");
    _ = @import("windows_environment_test.zig");
    _ = @import("windows_environment_limits_test.zig");
    _ = @import("process_query_windows_test.zig");
    _ = @import("process_query_posix_test.zig");
    _ = @import("process_reads_test.zig");
    _ = @import("pty_test.zig");
    _ = @import("conpty_windows_test.zig");
    _ = @import("windows_termination_test.zig");
    _ = @import("bash_resize_windows_test.zig");
    _ = @import("session_member_retry_test.zig");
    _ = @import("program_windows_test.zig");
    _ = @import("shared_memory_test.zig");
    _ = @import("thread_sync_test.zig");
    _ = @import("keeper_stream_posix_test.zig");
}
