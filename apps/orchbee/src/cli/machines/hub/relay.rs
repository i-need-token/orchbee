//! The relay table: each client channel paired with the link channel it is relayed to, and the
//! bytes each direction holds until the other side's credit admits them. A relay takes from one
//! side only what the other side committed, so a pair holds at most one window per direction. The
//! rules for ending pairs when a carrier ends, when the far end resets a link channel, and while
//! the hub closes are pure functions of the pair and the time.
//! `docs/machines.md#channels` owns the rules.

use super::state::Hub;
use orchbee_local_runtime::SessionName;
use orchbee_machine_protocol::{
    MAXIMUM_LISTEN_CHANNELS, MAXIMUM_TCP_CHANNELS, MachineId, ResetReason, SendError,
    hub::{self, ChannelKind, Outcome},
    link,
};
use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};

/// How long open `route` channels may still run once the hub is closing.
pub(super) const ALLOWANCE: Duration = Duration::from_secs(60);

/// What becomes of the client's side of a pair.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Ending {
    /// The pair stays open.
    Keep,
    /// `close` with the outcome, after the bytes ahead of it.
    Close(Outcome),
    /// `reset` with the reason at once.
    Reset(ResetReason),
}

/// What waits behind the bytes toward the client.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Finish {
    End,
    Close(Outcome),
}

#[derive(Debug)]
struct Pair {
    /// The client's connection and its channel.
    peer: u64,
    channel: u32,
    carrier: u64,
    link: u32,
    kind: ChannelKind,
    /// The link accepted, so the client's channel was accepted too.
    accepted: bool,
    /// The opener's `end` was queued toward the link: a routed command may have started.
    dispatched: bool,
    /// The opener sent `end`, which waits behind `toward_link`.
    end_toward_link: bool,
    toward_link: Vec<u8>,
    toward_client: Vec<u8>,
    finish: Option<Finish>,
    /// The link channel is over: closed, reset, or its carrier ended.
    link_done: bool,
}

/// Every pair, found by either end.
#[derive(Debug, Default)]
pub(super) struct Relays {
    pairs: BTreeMap<u64, Pair>,
    next: u64,
    by_client: BTreeMap<(u64, u32), u64>,
    by_link: BTreeMap<(u64, u32), u64>,
}

impl Relays {
    /// The pairs a closing hub still lets finish.
    pub(super) fn routes(&self) -> usize {
        self.pairs
            .values()
            .filter(|pair| pair.kind == ChannelKind::Route)
            .count()
    }

    fn insert(&mut self, pair: Pair) -> u64 {
        self.next += 1;
        self.by_client.insert((pair.peer, pair.channel), self.next);
        self.by_link.insert((pair.carrier, pair.link), self.next);
        self.pairs.insert(self.next, pair);
        self.next
    }

    fn remove(&mut self, key: u64) -> Option<Pair> {
        let pair = self.pairs.remove(&key)?;
        self.by_client.remove(&(pair.peer, pair.channel));
        self.by_link.remove(&(pair.carrier, pair.link));
        Some(pair)
    }

    fn of_client(&self, peer: u64, channel: u32) -> Option<u64> {
        self.by_client.get(&(peer, channel)).copied()
    }

    fn of_link(&self, carrier: u64, link: u32) -> Option<u64> {
        self.by_link.get(&(carrier, link)).copied()
    }

    /// The pairs of one of `kinds` relayed over the carrier `carrier`, every client's.
    fn on(&self, carrier: u64, kinds: &[ChannelKind]) -> usize {
        self.pairs
            .values()
            .filter(|pair| pair.carrier == carrier && kinds.contains(&pair.kind))
            .count()
    }

    fn keys(&self, mut pick: impl FnMut(&Pair) -> bool) -> Vec<u64> {
        self.pairs
            .iter()
            .filter(|(_, pair)| pick(pair))
            .map(|(key, _)| *key)
            .collect()
    }
}

/// How a pair ends when its carrier ends: `link-lost` only where no effect can have started.
pub(super) const fn carrier_end(kind: ChannelKind, accepted: bool, dispatched: bool) -> Ending {
    match kind {
        ChannelKind::Session
        | ChannelKind::Node
        | ChannelKind::Relay
        | ChannelKind::Files
        | ChannelKind::Tcp
        | ChannelKind::Listen
        | ChannelKind::Inbound
            if accepted =>
        {
            Ending::Close(Outcome::Lost)
        }
        ChannelKind::Route if dispatched => Ending::Close(Outcome::Lost),
        ChannelKind::Session
        | ChannelKind::Route
        | ChannelKind::Node
        | ChannelKind::Relay
        | ChannelKind::Files
        | ChannelKind::Tcp
        | ChannelKind::Listen
        | ChannelKind::Inbound => Ending::Reset(ResetReason::LinkLost),
    }
}

/// How a pair ends when the far end resets its link channel with `reason`: passed on only where no
/// effect can have started. Past that point the far end's reset cannot state that nothing ran, so
/// the pair ends `lost`, as at its carrier's end.
pub(super) const fn link_reset_end(
    kind: ChannelKind,
    accepted: bool,
    dispatched: bool,
    reason: ResetReason,
) -> Ending {
    match carrier_end(kind, accepted, dispatched) {
        Ending::Reset(_) => Ending::Reset(reason),
        ending => ending,
    }
}

/// What a closing hub does with a pair at `now`, closing having begun at `began`: a `route` may
/// finish until the allowance and then ends as at its carrier's end, and every other kind ends at
/// once.
pub(super) fn closing(
    kind: ChannelKind,
    accepted: bool,
    dispatched: bool,
    began: Instant,
    now: Instant,
) -> Ending {
    match kind {
        ChannelKind::Route if now < began + ALLOWANCE => Ending::Keep,
        ChannelKind::Route => carrier_end(kind, accepted, dispatched),
        _ => link_reset_end(kind, accepted, dispatched, ResetReason::Stopping),
    }
}

/// Whether a closing hub may say goodbye and end its carriers: no route and no catalog read is
/// left, or the allowance has passed.
pub(super) fn closing_done(routes: usize, reloads: usize, began: Instant, now: Instant) -> bool {
    (routes == 0 && reloads == 0) || now >= began + ALLOWANCE
}

/// The hub channel outcome a link `close` relays as.
const fn relayed(kind: ChannelKind, outcome: &link::Outcome) -> Outcome {
    match (kind, outcome) {
        (
            ChannelKind::Session
            | ChannelKind::Node
            | ChannelKind::Relay
            | ChannelKind::Files
            | ChannelKind::Tcp
            | ChannelKind::Inbound,
            link::Outcome::Ended,
        ) => Outcome::Ended,
        (
            ChannelKind::Session
            | ChannelKind::Node
            | ChannelKind::Relay
            | ChannelKind::Files
            | ChannelKind::Tcp
            | ChannelKind::Listen
            | ChannelKind::Inbound,
            link::Outcome::Failed,
        ) => Outcome::Failed,
        (ChannelKind::Route, link::Outcome::Replied) => Outcome::Replied,
        _ => Outcome::Lost,
    }
}

impl Pair {
    const fn new(peer: u64, channel: u32, carrier: u64, link: u32, kind: ChannelKind) -> Self {
        Self {
            peer,
            channel,
            carrier,
            link,
            kind,
            accepted: false,
            dispatched: false,
            end_toward_link: false,
            toward_link: Vec::new(),
            toward_client: Vec::new(),
            finish: None,
            link_done: false,
        }
    }
}

impl Hub {
    /// A client's `open` of `channel`: relayed to the Machine's link, or reset. Only a Machine of
    /// the connection's Session is there for it. A `node` open, relayed or not, marks the
    /// connection as carrying its Session's remote nodes, of the version it names.
    pub(super) fn open_channel(&mut self, peer: u64, channel: u32, open: &hub::Channel) {
        let session = self.session_of(peer, None);
        if let hub::Channel::Node { node, .. } = open
            && let Some(opener) = self.peers.get_mut(&peer)
        {
            opener.node_version = Some(node.version.as_str().to_owned());
        }
        let reason = if matches!(
            open,
            hub::Channel::Node { .. } | hub::Channel::Relay { .. } | hub::Channel::Files { .. }
        ) && !self.peers.get(&peer).is_some_and(|peer| peer.node)
        {
            // A `node`, `relay` or `files` open needs capability `node` on the client's connection
            // too.
            ResetReason::Unsupported
        } else if self.lifetime.is_closing() {
            ResetReason::Stopping
        } else if self
            .machines
            .of(&session)
            .and_then(|machines| machines.state(open.machine()))
            .is_none()
        {
            ResetReason::NotFound
        } else {
            let link = match open {
                hub::Channel::Session { .. } => None,
                hub::Channel::Route { .. } => Some(link::Channel::Route),
                hub::Channel::Node { node, .. } => Some(link::Channel::Node(node.clone())),
                hub::Channel::Relay { relay, .. } => Some(link::Channel::Relay(relay.clone())),
                hub::Channel::Files { relay, .. } => Some(link::Channel::Files(relay.clone())),
                hub::Channel::Tcp { destination, .. } => {
                    Some(link::Channel::Tcp(destination.clone()))
                }
                hub::Channel::Listen { .. } => Some(link::Channel::Listen),
                hub::Channel::Inbound { connection, .. } => {
                    Some(link::Channel::Inbound(connection.clone()))
                }
            };
            match self.open_link(&session, open.machine(), link) {
                Ok((carrier, link)) => {
                    self.relays
                        .insert(Pair::new(peer, channel, carrier, link, open.kind()));
                    return;
                }
                Err(reason) => reason,
            }
        };
        self.reset_client(peer, channel, reason);
    }

    /// Opens a link channel toward the `online` Machine `machine` of the local Session `local`:
    /// the kind `channel` names, otherwise `session` for the record's remote Session. A link whose
    /// helper does not serve `node` refuses a `node`, a `relay` or a `files` with `unsupported`, as
    /// one that does not serve `tcp` refuses a `tcp`, a `listen` or an `inbound`; a Machine already
    /// relaying its bound of `tcp` and `inbound` channels, or of `listen` channels, refuses another
    /// with `capacity`.
    fn open_link(
        &self,
        local: &SessionName,
        machine: &MachineId,
        channel: Option<link::Channel>,
    ) -> Result<(u64, u32), ResetReason> {
        let (carrier, session) = self
            .machines
            .of(local)
            .and_then(|machines| machines.online_link(machine))
            .ok_or(ResetReason::NotOnline)?;
        let handle = self.carriers.get(&carrier).ok_or(ResetReason::NotOnline)?;
        if matches!(
            channel,
            Some(link::Channel::Node(_) | link::Channel::Relay(_) | link::Channel::Files(_))
        ) && !handle.node
        {
            return Err(ResetReason::Unsupported);
        }
        let bound = match channel {
            Some(link::Channel::Tcp(_) | link::Channel::Inbound(_)) => Some((
                &[ChannelKind::Tcp, ChannelKind::Inbound][..],
                MAXIMUM_TCP_CHANNELS,
            )),
            Some(link::Channel::Listen) => {
                Some((&[ChannelKind::Listen][..], MAXIMUM_LISTEN_CHANNELS))
            }
            _ => None,
        };
        if let Some((kinds, most)) = bound {
            if !handle.tcp {
                return Err(ResetReason::Unsupported);
            }
            if self.relays.on(carrier, kinds) >= most {
                return Err(ResetReason::Capacity);
            }
        }
        let channel = channel.unwrap_or(link::Channel::Session { session });
        let mut wire = handle.line().lock();
        if !wire.open {
            return Err(ResetReason::NotOnline);
        }
        // The link holds 256 channels the hub opened, or used its last id.
        let link = wire
            .connection
            .open(channel)
            .map_err(|_| ResetReason::Unavailable)?;
        drop(wire);
        handle.line().wake();
        Ok((carrier, link))
    }

    pub(super) fn client_data(&mut self, peer: u64, channel: u32, bytes: &[u8]) {
        if let Some(key) = self.relays.of_client(peer, channel)
            && let Some(pair) = self.relays.pairs.get_mut(&key)
        {
            pair.toward_link.extend_from_slice(bytes);
            self.flush_link(key);
        }
    }

    /// The client's credit returned; true when the pair then finished and left the table.
    pub(super) fn client_writable(&mut self, peer: u64, channel: u32) -> bool {
        self.relays
            .of_client(peer, channel)
            .is_some_and(|key| self.flush_client(key))
    }

    pub(super) fn client_end(&mut self, peer: u64, channel: u32) {
        if let Some(key) = self.relays.of_client(peer, channel)
            && let Some(pair) = self.relays.pairs.get_mut(&key)
        {
            pair.end_toward_link = true;
            self.flush_link(key);
        }
    }

    /// The client reset its channel, or the hub's state machine reset it `too-large`: the link
    /// channel is cancelled, which ends a routed command the helper runs.
    pub(super) fn client_reset(&mut self, peer: u64, channel: u32) {
        if let Some(key) = self.relays.of_client(peer, channel) {
            self.cancel_link(key, ResetReason::Cancelled);
            self.relays.remove(key);
        }
    }

    /// The connection `peer` is over: each of its channels is cancelled toward the far end.
    pub(super) fn peer_left(&mut self, peer: u64) {
        for key in self.relays.keys(|pair| pair.peer == peer) {
            self.cancel_link(key, ResetReason::Cancelled);
            self.relays.remove(key);
        }
        self.forget_capacity_waiters(peer);
    }

    pub(super) fn link_accepted(&mut self, carrier: u64, link: u32) {
        let Some(key) = self.relays.of_link(carrier, link) else {
            return;
        };
        let Some(pair) = self.relays.pairs.get_mut(&key) else {
            return;
        };
        pair.accepted = true;
        let channel = pair.channel;
        if let Some(peer) = self.peers.get(&pair.peer) {
            let _accepted = peer.line.lock().connection.accept(channel);
            peer.line.wake();
        }
    }

    pub(super) fn link_data(&mut self, carrier: u64, link: u32, bytes: Vec<u8>) {
        let Some(key) = self.relays.of_link(carrier, link) else {
            return;
        };
        let Some(pair) = self.relays.pairs.get_mut(&key) else {
            return;
        };
        pair.toward_client.extend_from_slice(&bytes);
        self.flush_client(key);
    }

    pub(super) fn link_writable(&mut self, carrier: u64, link: u32) {
        if let Some(key) = self.relays.of_link(carrier, link) {
            self.flush_link(key);
        }
    }

    pub(super) fn link_end(&mut self, carrier: u64, link: u32) {
        if let Some(key) = self.relays.of_link(carrier, link)
            && let Some(pair) = self.relays.pairs.get_mut(&key)
            && pair.finish.is_none()
        {
            pair.finish = Some(Finish::End);
            self.flush_client(key);
        }
    }

    pub(super) fn link_closed(&mut self, carrier: u64, link: u32, outcome: link::Outcome) {
        let Some(key) = self.relays.of_link(carrier, link) else {
            return;
        };
        let Some(pair) = self.relays.pairs.get_mut(&key) else {
            return;
        };
        pair.link_done = true;
        // `close` implies `end`, so it replaces an `end` still waiting.
        pair.finish = Some(Finish::Close(relayed(pair.kind, &outcome)));
        self.flush_client(key);
    }

    /// The far end reset the link channel: its reason reaches the client only while no effect can
    /// have started.
    pub(super) fn link_reset(&mut self, carrier: u64, link: u32, reason: ResetReason) {
        let Some(key) = self.relays.of_link(carrier, link) else {
            return;
        };
        let Some(pair) = self.relays.pairs.get(&key) else {
            return;
        };
        let ending = link_reset_end(pair.kind, pair.accepted, pair.dispatched, reason);
        self.end_pair(key, ending, None);
    }

    /// The carrier `carrier` ended, or is being ended: every pair on it whose link channel was still
    /// open ends by the no-effect rule. A pair whose link already closed keeps its outcome.
    pub(super) fn carrier_ended(&mut self, carrier: u64) {
        for key in self
            .relays
            .keys(|pair| pair.carrier == carrier && !pair.link_done)
        {
            let Some(pair) = self.relays.pairs.get(&key) else {
                continue;
            };
            let ending = carrier_end(pair.kind, pair.accepted, pair.dispatched);
            self.end_pair(key, ending, None);
        }
        self.end_capacity_on(carrier);
    }

    /// Applies closing at `now`, closing having begun at `began`, to every pair.
    pub(super) fn close_relays(&mut self, began: Instant, now: Instant) {
        for key in self.relays.keys(|pair| !pair.link_done) {
            let Some(pair) = self.relays.pairs.get(&key) else {
                continue;
            };
            let ending = closing(pair.kind, pair.accepted, pair.dispatched, began, now);
            if ending != Ending::Keep {
                self.end_pair(key, ending, Some(ResetReason::Stopping));
            }
        }
    }

    /// Ends the pair `key` toward its client with `ending`, resetting its link channel with
    /// `cancel` first when the link is still there.
    fn end_pair(&mut self, key: u64, ending: Ending, cancel: Option<ResetReason>) {
        if let Some(reason) = cancel {
            self.cancel_link(key, reason);
        }
        let Some(pair) = self.relays.pairs.get_mut(&key) else {
            return;
        };
        pair.link_done = true;
        let (peer, channel) = (pair.peer, pair.channel);
        match ending {
            Ending::Keep => {}
            Ending::Reset(reason) => {
                self.relays.remove(key);
                self.reset_client(peer, channel, reason);
            }
            Ending::Close(outcome) => {
                // A `close` needs an accepted channel; a dispatched route may not have one yet.
                if !pair.accepted {
                    pair.accepted = true;
                    if let Some(peer) = self.peers.get(&peer) {
                        let _accepted = peer.line.lock().connection.accept(channel);
                    }
                }
                pair.finish = Some(Finish::Close(outcome));
                self.flush_client(key);
            }
        }
    }

    /// Commits what the pair holds toward the link, takes as much from the client, and sends the
    /// opener's `end` once nothing is ahead of it.
    fn flush_link(&mut self, key: u64) {
        let Self {
            relays,
            carriers,
            peers,
            ..
        } = self;
        let Some(pair) = relays.pairs.get_mut(&key) else {
            return;
        };
        if pair.link_done {
            pair.toward_link.clear();
            return;
        }
        let Some(handle) = carriers.get(&pair.carrier) else {
            return;
        };
        let (committed, ended) = {
            let mut wire = handle.line().lock();
            let committed = if pair.toward_link.is_empty() {
                0
            } else {
                wire.connection
                    .write(pair.link, &pair.toward_link)
                    .unwrap_or(0)
            };
            let ended = pair.end_toward_link
                && !pair.dispatched
                && committed == pair.toward_link.len()
                && wire.connection.end(pair.link).is_ok();
            (committed, ended)
        };
        handle.line().wake();
        pair.toward_link.drain(..committed);
        if ended {
            pair.dispatched = true;
        }
        if committed > 0
            && let Some(peer) = peers.get(&pair.peer)
        {
            let _taken = peer.line.lock().connection.take(pair.channel, committed);
            peer.line.wake();
        }
    }

    /// Commits what the pair holds toward the client, takes as much from the link, and sends what
    /// waits behind the bytes; a pair over on both sides leaves the table, and then this is true.
    fn flush_client(&mut self, key: u64) -> bool {
        let Some((peer, channel)) = self
            .relays
            .pairs
            .get(&key)
            .map(|pair| (pair.peer, pair.channel))
        else {
            return false;
        };
        if !self.peers.contains_key(&peer) {
            self.cancel_link(key, ResetReason::Cancelled);
            self.relays.remove(key);
            return true;
        }
        let Self {
            relays,
            carriers,
            peers,
            ..
        } = self;
        let (Some(pair), Some(client)) = (relays.pairs.get_mut(&key), peers.get(&peer)) else {
            return false;
        };
        let (committed, finished) = {
            let mut wire = client.line.lock();
            let committed = if pair.toward_client.is_empty() {
                0
            } else {
                match wire.connection.write(channel, &pair.toward_client) {
                    Ok(committed) => committed,
                    // The channel or the connection is gone: nothing will take these bytes.
                    Err(SendError::UnknownChannel | SendError::Closed) => pair.toward_client.len(),
                    Err(_) => 0,
                }
            };
            let finished = if committed == pair.toward_client.len() {
                match pair.finish.take() {
                    Some(Finish::End) => {
                        let _ended = wire.connection.end(channel);
                        false
                    }
                    Some(Finish::Close(outcome)) => {
                        let _closed = wire.connection.close(channel, outcome);
                        true
                    }
                    None => false,
                }
            } else {
                false
            };
            (committed, finished)
        };
        client.line.wake();
        pair.toward_client.drain(..committed);
        if committed > 0
            && !pair.link_done
            && let Some(handle) = carriers.get(&pair.carrier)
        {
            let _taken = handle.line().lock().connection.take(pair.link, committed);
            handle.line().wake();
        }
        if finished {
            relays.remove(key);
        }
        finished
    }

    /// Resets the pair's link channel with `reason` unless the link is over already.
    fn cancel_link(&mut self, key: u64, reason: ResetReason) {
        let Some(pair) = self.relays.pairs.get_mut(&key) else {
            return;
        };
        if pair.link_done {
            return;
        }
        pair.link_done = true;
        if let Some(handle) = self.carriers.get(&pair.carrier) {
            let _reset = handle.line().lock().connection.reset(pair.link, reason);
            handle.line().wake();
        }
    }

    /// Resets the client's channel with `reason`, or with `unavailable` when its kind does not list
    /// `reason`: no effect, and the Machine cannot serve the channel now.
    fn reset_client(&self, peer: u64, channel: u32, reason: ResetReason) {
        let Some(peer) = self.peers.get(&peer) else {
            return;
        };
        let mut wire = peer.line.lock();
        if let Err(SendError::Reason) = wire.connection.reset(channel, reason) {
            let _reset = wire.connection.reset(channel, ResetReason::Unavailable);
        }
        drop(wire);
        peer.line.wake();
    }
}

#[cfg(test)]
mod tests;
