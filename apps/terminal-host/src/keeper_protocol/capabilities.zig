//! What one `keeper` connection negotiated: a flag for each capability name of the registry, and which
//! of them each request needs.

const std = @import("std");
const handshake = @import("terminal-host-handshake");
const RequestKind = @import("message.zig").RequestKind;

pub const Capabilities = struct {
    /// The Worker recovers what an ended Host left.
    recovery: bool = false,
    /// A Host holds background programs, and the Worker's `status` lists them.
    programs: bool = false,
    /// A Host holds PTY masters, and the Worker's `status` lists them.
    pty: bool = false,
    /// A Host spawns and reaps leaders, and is sent `exited`.
    parent: bool = false,
    /// The Worker updates the Keeper in place.
    reexec: bool = false,
    /// A Host gives the journals of its terminals, an `inspect` hands one on, and the Worker's
    /// `status` tells which terminals have one.
    journal: bool = false,

    const fields = @typeInfo(Capabilities).@"struct".fields;

    comptime {
        for (handshake.registry.keeper.declared_capabilities) |name| {
            if (!@hasField(Capabilities, name)) @compileError("no flag for the keeper capability " ++ name);
        }
    }

    /// Those an `answer` or a saved state names; a name this build does not know adds nothing.
    pub fn of(names: []const []const u8) Capabilities {
        var result: Capabilities = .{};
        inline for (fields) |field| {
            for (names) |name| if (std.mem.eql(u8, name, field.name)) {
                @field(result, field.name) = true;
            };
        }
        return result;
    }

    pub fn list(self: Capabilities, allocator: std.mem.Allocator) error{OutOfMemory}![]const []const u8 {
        var names: std.ArrayList([]const u8) = .empty;
        inline for (fields) |field| {
            if (@field(self, field.name)) try names.append(allocator, field.name);
        }
        return names.items;
    }

    /// Whether the connection may send a request of `kind`. Where it may not, the request reads as
    /// one the Keeper does not know.
    pub fn allow(self: Capabilities, kind: RequestKind) bool {
        return switch (kind) {
            .hello, .register_host, .unregister_host, .status, .hold, .mark, .@"resume", .inspect, .claim, .decline, .release => true,
            .assign, .discard => self.recovery,
            .hold_program, .hold_pipes => self.programs,
            .hold_pty => self.pty,
            .spawn, .reap => self.parent,
            .spawn_program => self.parent and self.programs,
            .reexec => self.reexec,
            .keep_journal => self.journal,
        };
    }
};
