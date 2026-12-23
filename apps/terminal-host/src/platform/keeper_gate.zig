//! Release first, as the platform enforces it. Each Windows terminal carries one gate in front of
//! the end of its handles: before its pseudoconsole, signal, reference, or Job handle closes, or
//! its Job is terminated, the gate has passed, so every Keeper link that queued or holds the
//! terminal has released it or given up after its reply deadline. A macOS or Linux terminal's gate
//! stands in front of its PTY master's close, since a master a Keeper still holds keeps the
//! terminal open. A link reports each step here, and only the link thread waits on a Keeper.
//!
//! The dispatch thread never waits here: `tryPass` starts the release and reports whether it is
//! done, and an end that needs the gate waits for the next try. The last settle wakes the service
//! loop for that try. `pass` waits for the links, and only the wait thread and the Host's teardown,
//! after its dispatch loop has ended, call it.
//!
//! A slot belongs to one attachment, named by its serial. While a slot is active the terminal's
//! handles stay open, so its link may read them; the first try wakes each active slot's link
//! through the event the link registered, and the gate passes once no slot is active. A link never
//! touches a gate whose slot it has settled, since the terminal may then end at once.
//!
//! A link whose Keeper missed its deadline settles its slots and leaves the holdings there, where
//! they keep the terminal's console or PTY open. The next attachment holds a running terminal again
//! under the same id, and releases that id for one that is ending (`leave`).
//!
//! The gate also hands on the terminal's journal, the memory another Host rebuilds it from: the
//! terminal offers it, and each link whose Keeper keeps journals takes a handle to it while its slot
//! holds the terminal.

const std = @import("std");
const builtin = @import("builtin");
const output_wake = @import("output_wake.zig");
const shared_memory = @import("shared_memory.zig");
const thread_sync = @import("thread_sync.zig");

/// A Host holds at most this many Keeper attachments.
pub const maximum_attachments = 2;

/// Where a Keeper holds this platform's terminals.
pub const supported = builtin.os.tag == .windows or builtin.os.tag == .macos or builtin.os.tag == .linux;

/// A link's wake: an auto-reset event on Windows, a `kqueue` user event on macOS, an `eventfd` on
/// Linux.
pub const Wake = switch (builtin.os.tag) {
    .windows => std.os.windows.HANDLE,
    .linux, .macos => std.posix.fd_t,
    else => void,
};

fn signal(wake: Wake) void {
    switch (builtin.os.tag) {
        .windows => _ = SetEvent(wake),
        .linux, .macos => @import("keeper_posix.zig").wake_events.signal(wake),
        else => unreachable,
    }
}

extern "kernel32" fn SetEvent(event: std.os.windows.HANDLE) callconv(.winapi) std.os.windows.BOOL;

pub const Gate = if (!supported) void else struct {
    mutex: thread_sync.Mutex = .{},
    condition: thread_sync.Condition = .{},
    /// Set by the first try: the terminal is ending, so no hold starts and every held slot
    /// releases.
    ending: bool = false,
    /// A random id minted at the terminal's first hold and kept for its life, so every Keeper
    /// holds the terminal under the same id.
    holding_id: ?[16]u8 = null,
    slots: [maximum_attachments]Slot = @splat(.{}),
    /// The journal offered last, still open in the terminal's hands, and how many were offered.
    journal: ?shared_memory.Handle = null,
    journals_offered: u64 = 0,

    pub const State = enum {
        idle,
        /// The hold waits for its link thread.
        queued,
        /// The link reads the handles or waits for the hold's reply.
        holding,
        held,
        releasing,
    };

    const Slot = struct {
        /// The attachment the slot last served; zero before any.
        serial: u64 = 0,
        state: State = .idle,
        /// The link's wake, registered while the slot is active.
        wake: ?Wake = null,
        /// Whether the slot's Keeper keeps journals, and which one of those offered it has.
        keeps_journals: bool = false,
        journal: u64 = 0,

        fn active(self: Slot) bool {
            return self.state != .idle;
        }
    };

    /// Queues this terminal's hold for the attachment `serial` in slot `index` and returns its
    /// holding id. Null once the terminal is ending or when this attachment already tried it.
    pub fn queue(self: *Gate, index: usize, serial: u64, wake: Wake) ?[16]u8 {
        self.mutex.lock();
        defer self.mutex.unlock();
        const slot = &self.slots[index];
        if (self.ending or slot.serial == serial) return null;
        // An earlier attachment's link settles every slot before it ends.
        std.debug.assert(!slot.active());
        slot.* = .{ .serial = serial, .state = .queued, .wake = wake };
        if (self.holding_id == null) {
            var id: [16]u8 = undefined;
            thread_sync.io().random(&id);
            self.holding_id = id;
        }
        return self.holding_id.?;
    }

    /// The link takes a queued hold. False when the terminal began ending first, which cancels it.
    pub fn take(self: *Gate, index: usize) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        std.debug.assert(self.slots[index].state == .queued);
        if (self.ending) {
            self.cancelLocked(index);
            return false;
        }
        self.slots[index].state = .holding;
        return true;
    }

    /// Cancels a queued hold once the terminal began ending, so the gate does not wait for a hold
    /// the link has not reached. True when it cancelled.
    pub fn cancelIfEnding(self: *Gate, index: usize) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        if (!self.ending or self.slots[index].state != .queued) return false;
        self.cancelLocked(index);
        return true;
    }

    /// Settles a queued hold its link never made, so its attachment did not try the terminal.
    fn cancelLocked(self: *Gate, index: usize) void {
        self.slots[index].serial = 0;
        self.settleLocked(index);
    }

    /// The holding id under which an earlier attachment may have left the terminal with its Keeper,
    /// for the attachment `serial` in slot `index` to release now that the terminal is ending. Null
    /// for one that is not, that no Keeper ever held, or that this attachment held or released.
    pub fn leave(self: *Gate, index: usize, serial: u64) ?[16]u8 {
        self.mutex.lock();
        defer self.mutex.unlock();
        const slot = &self.slots[index];
        if (!self.ending or slot.active() or slot.serial == serial) return null;
        const holding = self.holding_id orelse return null;
        slot.serial = serial;
        return holding;
    }

    /// Whether the terminal is ending, so no attachment holds it again.
    pub fn isEnding(self: *Gate) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        return self.ending;
    }

    pub const Hold = struct {
        /// The hold must release again at once.
        release_now: bool,
        /// Whether the Keeper keeps journals.
        journals: bool,
    };

    /// Records a hold the Keeper answered. True when the slot must release now, because the
    /// terminal began ending or `release_now` asks for it.
    pub fn held(self: *Gate, index: usize, hold: Hold) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        std.debug.assert(self.slots[index].state == .holding);
        self.slots[index].keeps_journals = hold.journals;
        if (self.ending or hold.release_now) {
            self.slots[index].state = .releasing;
            return true;
        }
        self.slots[index].state = .held;
        return false;
    }

    /// Starts the release of a held slot: always when `detaching`, otherwise once the terminal is
    /// ending. False when the slot does not hold or need not release yet.
    pub fn startRelease(self: *Gate, index: usize, detaching: bool) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        if (self.slots[index].state != .held or !(detaching or self.ending)) return false;
        self.slots[index].state = .releasing;
        return true;
    }

    /// Ends the slot's activity once nothing is held there, or the hold failed, or its Keeper
    /// missed a deadline or ended. The link must not touch this gate afterwards.
    pub fn settle(self: *Gate, index: usize) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.settleLocked(index);
    }

    fn settleLocked(self: *Gate, index: usize) void {
        self.slots[index].state = .idle;
        self.slots[index].wake = null;
        self.condition.broadcast();
        // The gate passed: the service loop retries the end that waited for it.
        if (self.ending and !self.anyActive()) output_wake.signal();
    }

    /// Release first, without waiting: from now on no hold starts and every held slot releases.
    /// True once no slot is active. Each active slot's link bounds its release by the Keeper's
    /// reply deadline, and its last settle wakes the service loop.
    pub fn tryPass(self: *Gate) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.endLocked();
        return !self.anyActive();
    }

    /// Release first, waiting for the links: for the wait thread and the Host's teardown alone.
    pub fn pass(self: *Gate) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.endLocked();
        while (self.anyActive()) self.condition.wait(&self.mutex);
    }

    /// Wakes the link of every active slot, for a request that rides on the holding, such as a
    /// parented leader's `reap`.
    pub fn wakeActive(self: *Gate) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        for (self.slots) |slot| {
            if (slot.active()) if (slot.wake) |wake| signal(wake);
        }
    }

    fn endLocked(self: *Gate) void {
        if (self.ending) return;
        self.ending = true;
        for (self.slots) |slot| {
            if (slot.active()) if (slot.wake) |wake| signal(wake);
        }
    }

    fn anyActive(self: *const Gate) bool {
        for (self.slots) |slot| if (slot.active()) return true;
        return false;
    }

    /// The holding id while some Keeper holds the terminal.
    pub fn heldId(self: *Gate) ?[16]u8 {
        self.mutex.lock();
        defer self.mutex.unlock();
        for (self.slots) |slot| if (slot.state == .held) return self.holding_id;
        return null;
    }

    /// The slot of the one attachment that holds the terminal; null when none or both do.
    pub fn heldIndex(self: *Gate) ?usize {
        self.mutex.lock();
        defer self.mutex.unlock();
        var found: ?usize = null;
        for (self.slots, 0..) |slot, index| if (slot.state == .held) {
            if (found != null) return null;
            found = index;
        };
        return found;
    }

    /// Whether no slot is active, so no link touches this gate again: a moving terminal leaves only
    /// then, without the release `pass` would start.
    pub fn idle(self: *Gate) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        return !self.anyActive();
    }

    /// Waits until no slot is active, for the Host's teardown alone.
    pub fn awaitIdle(self: *Gate) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        while (self.anyActive()) self.condition.wait(&self.mutex);
    }

    /// The holding id the terminal was ever held under, held now or not: a moving terminal keeps
    /// naming it while no slot holds it.
    pub fn knownId(self: *Gate) ?[16]u8 {
        self.mutex.lock();
        defer self.mutex.unlock();
        return self.holding_id;
    }

    /// A restored terminal takes its record's holding id before any claim, so it names the
    /// holding it may claim and a later hold keeps the same id.
    pub fn name(self: *Gate, holding: [16]u8) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        std.debug.assert(!self.anyActive());
        self.holding_id = holding;
    }

    /// Records the holding a claim moved to this terminal: slot `index`, of the attachment
    /// `serial`, holds it under the record's holding id, with a Keeper that keeps journals or not. A
    /// restored terminal has no active slot.
    pub fn adopt(self: *Gate, index: usize, serial: u64, wake: Wake, holding: [16]u8, journals: bool) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        std.debug.assert(!self.ending and !self.anyActive());
        self.holding_id = holding;
        self.slots[index] = .{ .serial = serial, .state = .held, .wake = wake, .keeps_journals = journals };
    }

    /// Whether a Keeper that keeps journals holds the terminal.
    pub fn keepsJournals(self: *Gate) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        for (self.slots) |slot| if (slot.state == .held and slot.keeps_journals) return true;
        return false;
    }

    /// Offers `journal` to every Keeper that keeps journals, in place of the one before. The terminal
    /// keeps it open until `withdrawJournal` or the next offer.
    pub fn offerJournal(self: *Gate, journal: shared_memory.Handle) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.journal = journal;
        self.journals_offered += 1;
        for (self.slots) |slot| {
            if (slot.state == .held and slot.keeps_journals) if (slot.wake) |wake| signal(wake);
        }
    }

    pub fn withdrawJournal(self: *Gate) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.journal = null;
    }

    /// Whether every Keeper that keeps journals has the one offered last.
    pub fn journalKept(self: *Gate) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        for (self.slots) |slot| {
            if (slot.state == .held and slot.keeps_journals and slot.journal != self.journals_offered) return false;
        }
        return true;
    }

    pub const JournalOffer = struct {
        /// The link's own handle, which it closes.
        handle: shared_memory.Handle,
        number: u64,
    };

    /// The journal the slot's Keeper does not have yet, for its link to hand on; null when it has the
    /// latest, keeps none, or no longer holds the terminal.
    pub fn takeJournal(self: *Gate, index: usize) ?JournalOffer {
        self.mutex.lock();
        defer self.mutex.unlock();
        const slot = &self.slots[index];
        if (slot.state != .held or !slot.keeps_journals or slot.journal == self.journals_offered) return null;
        const journal = self.journal orelse return null;
        return .{ .handle = shared_memory.duplicate(journal) orelse return null, .number = self.journals_offered };
    }

    /// The Keeper's answer to the journal `number`. One it could not keep is its last: the terminal
    /// then keeps a journal only for the other Keeper, if that one does.
    pub fn settleJournal(self: *Gate, index: usize, number: u64, kept: bool) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.slots[index].journal = number;
        self.slots[index].keeps_journals = kept;
    }
};
