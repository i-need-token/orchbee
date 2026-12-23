//! The encoders of `keeper`'s POSIX messages, on the shared value rules of `encode.zig`.

const encode = @import("encode.zig");
const message = @import("message.zig");

const pty = message.pty;
const Object = encode.Object;
const WriteError = encode.WriteError;

pub fn facts(object: *Object, value: pty.PtyFacts) WriteError!void {
    if (!pty.validSlave(value.slave)) return error.InvalidMessage;
    try object.key("facts");
    var inner = try Object.begin(object.writer);
    try inner.terminal("terminal", value.terminal);
    try inner.process("leader", value.leader);
    try inner.text("slave", value.slave);
    try inner.name("launch", value.launch);
    try inner.end();
}

/// A PTY holding's `facts`, `parented`, and `ended` when the leader ended.
pub fn holding(object: *Object, value: pty.PtyHolding) WriteError!void {
    try facts(object, value.facts);
    try object.boolean("parented", value.parented);
    if (value.ended) |status| try exitStatus(object, "ended", status);
}

pub fn exitStatus(object: *Object, member_name: []const u8, value: pty.ExitStatus) WriteError!void {
    try object.key(member_name);
    var inner = try Object.begin(object.writer);
    switch (value) {
        .code => |code| try inner.integer("code", code),
        .signal => |signal| {
            if (signal == 0) return error.InvalidMessage;
            try inner.integer("signal", signal);
        },
    }
    try inner.end();
}

pub fn spawn(object: *Object, value: pty.Spawn) WriteError!void {
    if (!pty.validSlave(value.facts.slave)) return error.InvalidMessage;
    try object.randomId("holding", value.holding);
    try object.boolean("input", value.input);
    try launch(object, value.launch);
    try object.key("facts");
    var inner = try Object.begin(object.writer);
    try inner.terminal("terminal", value.facts.terminal);
    try inner.text("slave", value.facts.slave);
    try inner.name("launch", value.facts.launch);
    try inner.end();
}

pub fn spawnProgram(object: *Object, value: pty.SpawnProgram) WriteError!void {
    if (message.isZero(&value.facts.program_id) or !message.validLabel(value.facts.label)) return error.InvalidMessage;
    try object.randomId("holding", value.holding);
    try launch(object, value.launch);
    try object.key("facts");
    var inner = try Object.begin(object.writer);
    try inner.hex("programId", &value.facts.program_id);
    try inner.text("label", value.facts.label);
    try inner.end();
    try capture(object, value.capture);
}

pub fn capture(object: *Object, value: pty.Capture) WriteError!void {
    try object.key("capture");
    var inner = try Object.begin(object.writer);
    try inner.boolean("stdout", value.stdout);
    try inner.boolean("stderr", value.stderr);
    try inner.end();
}

fn launch(object: *Object, value: pty.Launch) WriteError!void {
    if (!pty.validLaunch(value)) return error.InvalidMessage;
    try object.key("launch");
    var inner = try Object.begin(object.writer);
    try inner.text("executable", value.executable);
    try inner.strings("arguments", value.arguments);
    try inner.strings("environment", value.environment);
    try inner.strings("candidates", value.candidates);
    if (value.directory) |directory| try inner.text("directory", directory);
    try inner.end();
}
