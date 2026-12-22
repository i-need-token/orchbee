//! Attributes the Worker's frames to the requests written on its wire. The Worker answers in order,
//! so its next answer belongs to the oldest request it has not answered: first a reply still owed
//! after a missed window, then the oldest request written. A reply that echoes a request that
//! already failed is dropped as late and settles every reply owed up to it. A request whose answer
//! misses its window fails with every request written behind it, since the Worker may still carry
//! out each once it reaches it, and nothing more is written until the Worker has answered them all
//! ([pipelined node wires](../../docs/worker-carrier-model.md#pipelined-node-wires)).

use std::{collections::VecDeque, time::Instant};

use orchbee_capability_node_protocol::{CapabilityNodeMessage, ProtocolError};

use super::{
    ABANDONED_REQUEST_LIMIT, AbandonedRequest, PendingRequest, ReplyKey, RequestLane, WindowPlace,
    WorkerRequestError, WorkerResponseFailure, WorkerWireExit, WorkerWireOwner, deliver_hint,
    deliver_note, deliver_push, file_pace::WrittenPiece, response_window, unknown,
    validate_response, wire_end,
};
use crate::fault_records::{DroppedReply, worker_reply_dropped};

/// A request written whole and not yet answered.
pub(super) struct Written {
    pub(super) pending: PendingRequest,
    key: ReplyKey,
    /// When it left the queue.
    dispatched: Option<Instant>,
    share: Share,
}

/// What a written request counts toward beside the window's places.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Share {
    None,
    /// The low and idle lanes' share of the window.
    Low,
    /// The pieces of files ahead.
    File(WrittenPiece),
}

impl Written {
    pub(super) fn new(
        pending: PendingRequest,
        dispatched: Option<Instant>,
        lane: RequestLane,
        piece: WrittenPiece,
    ) -> Self {
        let share = match (lane, pending.place) {
            (RequestLane::File, _) => Share::File(piece),
            (RequestLane::Low | RequestLane::Idle, WindowPlace::Taken) => Share::Low,
            (RequestLane::High, _) | (_, WindowPlace::Outside) => Share::None,
        };
        Self {
            key: ReplyKey::of(&pending.request),
            share,
            pending,
            dispatched,
        }
    }

    pub(super) fn takes_place(&self) -> bool {
        self.pending.place == WindowPlace::Taken
    }

    pub(super) const fn takes_low_share(&self) -> bool {
        matches!(self.share, Share::Low)
    }

    pub(super) const fn is_piece(&self) -> bool {
        matches!(self.share, Share::File(_))
    }

    pub(super) fn into_parts(self) -> (PendingRequest, Option<Instant>) {
        (self.pending, self.dispatched)
    }
}

/// The replies the Worker still owes after one missed its window, oldest first.
pub(super) struct OwedReplies {
    keys: VecDeque<ReplyKey>,
    /// When the wire began to wait for them.
    pub(super) since: Instant,
}

impl WorkerWireOwner {
    /// Times the oldest written request from `since`: its own write into an empty window, or the
    /// answer before it, since the Worker turns to it only then.
    pub(super) fn time_head(&mut self, since: Instant) {
        let response_timeout = self.limits.response_timeout;
        self.head_due = self.window.front().map(|head| {
            since
                .checked_add(response_window(&head.pending.request, response_timeout))
                .unwrap_or(since)
        });
    }

    /// Settles one whole frame from the Worker. Hints, pushes and notes go to their routes; any
    /// other frame is the Worker's next answer. It ends the wire only when that answer's completion
    /// does.
    pub(super) fn settle_frame(
        &mut self,
        frame: Result<CapabilityNodeMessage, ProtocolError>,
    ) -> Result<(), WorkerWireExit> {
        let frame = match frame {
            Ok(CapabilityNodeMessage::TerminalViewerRecordReady(hint)) => {
                deliver_hint(self.viewer_ready.as_deref(), hint);
                return Ok(());
            }
            Ok(CapabilityNodeMessage::TerminalViewerRecordPushed(push)) => {
                deliver_push(self.viewer_ready.as_deref(), push);
                return Ok(());
            }
            Ok(CapabilityNodeMessage::TerminalTitlesChanged(note)) => {
                deliver_note(self.titles.as_ref(), note);
                return Ok(());
            }
            frame => frame,
        };
        if let Ok(message) = &frame
            && self.drop_late_reply(message)
        {
            return Ok(());
        }
        if self.settle_owed(&frame) {
            return Ok(());
        }
        let Some(written) = self.window.pop_front() else {
            // No request waits for an answer.
            match frame {
                Ok(_) => worker_reply_dropped(DroppedReply::Unmatched, "none", "none"),
                Err(error) => worker_reply_dropped(
                    DroppedReply::Invalid,
                    "none",
                    wire_end::protocol_error(error),
                ),
            }
            return Ok(());
        };
        self.time_head(Instant::now());
        self.answer(written, frame)
    }

    /// Drops a reply that echoes a request that already failed, recording how late it came, so it
    /// never stands in for another request's result. The Worker answers in order, so every reply
    /// owed up to that request is settled with it.
    fn drop_late_reply(&mut self, message: &CapabilityNodeMessage) -> bool {
        let Some(abandoned) = self
            .abandoned
            .iter()
            .position(|abandoned| abandoned.key.answered_by(message))
            .and_then(|index| self.abandoned.remove(index))
        else {
            return false;
        };
        worker_reply_dropped(
            DroppedReply::Late(abandoned.failed.elapsed()),
            abandoned.kind,
            "none",
        );
        let settled = self.owed.as_mut().is_some_and(|owed| {
            if let Some(position) = owed.keys.iter().position(|key| *key == abandoned.key) {
                owed.keys.drain(..=position);
            }
            owed.keys.is_empty()
        });
        if settled {
            self.end_hold();
        }
        true
    }

    /// While replies are owed, a frame that echoes no failed request is the Worker's answer to the
    /// oldest of them, however invalid or mismatched, and settles it; an unreadable answer is that
    /// request's late decline.
    fn settle_owed(&mut self, frame: &Result<CapabilityNodeMessage, ProtocolError>) -> bool {
        let Some(owed) = self.owed.as_mut() else {
            return false;
        };
        let Some(key) = owed.keys.pop_front() else {
            return false;
        };
        let settled = owed.keys.is_empty();
        let abandoned = self
            .abandoned
            .iter()
            .position(|abandoned| abandoned.key == key)
            .and_then(|index| self.abandoned.remove(index));
        match (frame, abandoned) {
            (Ok(CapabilityNodeMessage::WorkerRequestUnreadable), Some(abandoned)) => {
                worker_reply_dropped(
                    DroppedReply::Late(abandoned.failed.elapsed()),
                    abandoned.kind,
                    "none",
                );
            }
            (Ok(_), _) => worker_reply_dropped(DroppedReply::Unmatched, "none", "none"),
            (Err(error), _) => worker_reply_dropped(
                DroppedReply::Invalid,
                "none",
                wire_end::protocol_error(*error),
            ),
        }
        if settled {
            self.end_hold();
        }
        true
    }

    /// Completes the oldest written request with the Worker's answer. A reply or a decline that
    /// echoes it, and an unreadable answer, are its own answer; any other frame leaves its outcome
    /// unknown, and its own reply may still come. A failed handoff or shutdown, or a completion
    /// nobody receives, ends the wire; any other failure ends only this request.
    fn answer(
        &mut self,
        written: Written,
        frame: Result<CapabilityNodeMessage, ProtocolError>,
    ) -> Result<(), WorkerWireExit> {
        let Written {
            pending,
            key,
            dispatched,
            share,
        } = written;
        if let (Share::File(piece), Some(dispatched)) = (share, dispatched) {
            self.pace.answered(piece, dispatched.elapsed());
        }
        let (response, consumed) = match frame {
            Ok(message) => {
                // A Worker that could not decode this request answers it by position.
                let unreadable = matches!(message, CapabilityNodeMessage::WorkerRequestUnreadable);
                let consumed = unreadable || key.answered_by(&message);
                // A decline that echoes this request, or an unreadable answer, is a known answer:
                // the Worker did nothing for it. A decline that echoes another request is a
                // mismatched reply.
                let response = if unreadable
                    || matches!(message, CapabilityNodeMessage::WorkerRequestDeclined(_))
                {
                    if consumed {
                        Err(WorkerRequestError::Declined)
                    } else {
                        unknown(WorkerResponseFailure::MismatchedCorrelation)
                    }
                } else {
                    validate_response(&pending.request, message)
                        .map_err(WorkerRequestError::PostDeliveryOutcomeUnknown)
                };
                (response, consumed)
            }
            Err(error) => (unknown(WorkerResponseFailure::InvalidFrame(error)), false),
        };
        let generation_scoped = pending.request.ends_wire_on_failure();
        let kind = pending.request.kind_token();
        let failed = response.is_err();
        let delivered = self.complete(pending, dispatched, response);
        // A handoff fence or a shutdown belongs to this generation; its failure retires it.
        if !delivered || (failed && generation_scoped) {
            return Err(WorkerWireExit::RequestFailed);
        }
        if failed && let Some(ended) = self.ended_request {
            ended.record_contained();
            // A reply that echoed this request was this request's answer; any other may still be
            // on its way.
            if !consumed {
                self.abandon(key, kind);
            }
        }
        Ok(())
    }

    /// The oldest written request had no answer within its window. It and every request written
    /// behind it fail with an unknown outcome, and the Worker owes each a reply, so nothing is
    /// written until all of them have come. A handoff or shutdown among them, or a completion
    /// nobody receives, ends the wire instead.
    pub(super) fn hold(&mut self) -> Result<(), WorkerWireExit> {
        let mut failed = Vec::with_capacity(self.window.len());
        while let Some(written) = self.window.pop_front() {
            let Written {
                pending,
                key,
                dispatched,
                ..
            } = written;
            let generation_scoped = pending.request.ends_wire_on_failure();
            let delivered = self.complete(
                pending,
                dispatched,
                unknown(WorkerResponseFailure::TimedOut),
            );
            if let Some(request) = self.ended_request {
                failed.push((key, request, !delivered || generation_scoped));
            }
        }
        self.head_due = None;
        if let Some(&(_, request, _)) = failed.iter().find(|(_, _, ends)| *ends) {
            self.ended_request = Some(request);
            return Err(WorkerWireExit::RequestFailed);
        }
        let since = Instant::now();
        let mut keys = VecDeque::with_capacity(failed.len());
        for (key, request, _) in failed {
            request.record_contained();
            self.abandon(key, request.kind);
            keys.push_back(key);
        }
        self.owed = Some(OwedReplies { keys, since });
        self.queue.set_held(Some(since));
        Ok(())
    }

    /// The Worker has answered every reply it owed, so writing may resume.
    fn end_hold(&mut self) {
        if self.owed.take().is_some() {
            self.queue.set_held(None);
        }
    }

    fn abandon(&mut self, key: ReplyKey, kind: &'static str) {
        if self.abandoned.len() >= ABANDONED_REQUEST_LIMIT {
            self.abandoned.pop_front();
        }
        self.abandoned.push_back(AbandonedRequest {
            key,
            kind,
            failed: Instant::now(),
        });
    }
}
