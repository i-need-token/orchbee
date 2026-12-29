use super::{Asker, Event, Heard, Link, Route};
use crate::file_bar::{Outbound, mailbox::Mailbox};
use orchbee_capability_node_protocol::FilesProcessIdentity;
use orchbee_files_protocol::{
    CallId, FilesRecord, FrameKind, LinkFrame, LinkMessage, MAXIMUM_USAGE_ANSWER_BYTES,
    MAXIMUM_USED_BYTES, encode_files_record, write_link_message,
};
use orchbee_local_ipc::LocalStream;
use orchbee_workbench_protocol::{MultiplexStreamId, StreamCloseReason, StreamFrameKind};
use std::{
    collections::HashMap,
    num::NonZeroU64,
    sync::{Arc, mpsc},
    time::Duration,
};

/// A link served over one end of a pair, the other end standing for the process, and the
/// receiver of what the link reports.
fn serve() -> (Arc<Link>, LocalStream, mpsc::Receiver<Event>) {
    let (server, files) = LocalStream::pair().unwrap();
    let (sender, events) = mpsc::channel();
    let link = Link::serve(
        1,
        NonZeroU64::MIN,
        FilesProcessIdentity {
            process_id: 1,
            start: 1,
        },
        server,
        Arc::new(move |_, event| {
            let _ = sender.send(event);
        }),
    )
    .unwrap();
    (link, files, events)
}

fn call(id: u64) -> CallId {
    CallId::new(id).unwrap()
}

fn stream(id: u64) -> MultiplexStreamId {
    MultiplexStreamId::new(id).unwrap()
}

/// Routes call `id` to stream `id` of `mailbox`.
fn route(link: &Link, mailbox: &Arc<Mailbox>, id: u64, events: bool, mutation: bool) {
    let restarting: Arc<[u8]> = encode_files_record(&FilesRecord::Result(b"{}".to_vec()))
        .unwrap()
        .into();
    let route = Route::new(
        Arc::clone(mailbox),
        stream(id),
        events,
        mutation,
        restarting,
    );
    assert!(link.route(call(id), route));
}

fn frame(files: &mut LocalStream, id: u64, kind: FrameKind) {
    let record = match kind {
        FrameKind::Result => FilesRecord::Result(b"{}".to_vec()),
        FrameKind::Snapshot | FrameKind::Update => FilesRecord::Notice(b"{}".to_vec()),
    };
    let message = LinkMessage::Frame(LinkFrame {
        call: call(id),
        kind,
        record: encode_files_record(&record).unwrap(),
    });
    write_link_message(files, &message).unwrap();
}

fn ended(events: &mpsc::Receiver<Event>) -> bool {
    loop {
        match events.recv_timeout(Duration::from_secs(5)) {
            Ok(Event::Ended) => return true,
            Ok(_) => {}
            Err(_) => return false,
        }
    }
}

/// What each stream received, in order.
fn delivered(mailbox: &Mailbox) -> HashMap<u64, Vec<Outbound>> {
    let mut streams: HashMap<u64, Vec<Outbound>> = HashMap::new();
    for outbound in mailbox.take(usize::MAX, usize::MAX) {
        streams
            .entry(outbound.stream().value())
            .or_default()
            .push(outbound);
    }
    streams
}

fn close(id: u64, reason: StreamCloseReason) -> Outbound {
    Outbound::Close {
        stream: stream(id),
        reason,
    }
}

#[test]
fn a_lost_link_closes_each_open_stream_as_its_call_stood() {
    let (link, mut files, events) = serve();
    let mailbox = Arc::new(Mailbox::default());
    // An unanswered read, an unanswered mutation, an answered subscription and an answered read.
    route(&link, &mailbox, 1, false, false);
    route(&link, &mailbox, 2, false, true);
    route(&link, &mailbox, 3, true, false);
    route(&link, &mailbox, 4, false, false);
    frame(&mut files, 3, FrameKind::Snapshot);
    frame(&mut files, 4, FrameKind::Result);
    drop(files);
    assert!(ended(&events));
    let streams = delivered(&mailbox);
    let kinds = |id: u64| -> Vec<Option<StreamFrameKind>> {
        streams[&id]
            .iter()
            .map(|outbound| match outbound {
                Outbound::Frame { kind, .. } => Some(*kind),
                Outbound::Close { .. } => None,
            })
            .collect()
    };
    // The read ends with `unavailable{restarting}` as its answer.
    assert_eq!(kinds(1), [Some(StreamFrameKind::Result), None]);
    assert_eq!(streams[&1][1], close(1, StreamCloseReason::Complete));
    assert_eq!(streams[&2], [close(2, StreamCloseReason::OutcomeUnknown)]);
    assert_eq!(kinds(3), [Some(StreamFrameKind::Snapshot), None]);
    assert_eq!(streams[&3][1], close(3, StreamCloseReason::Stopping));
    assert_eq!(kinds(4), [Some(StreamFrameKind::Result), None]);
    assert_eq!(streams[&4][1], close(4, StreamCloseReason::Complete));
    // A call routed after the end is refused, so its owner answers it.
    let late = Route::new(
        Arc::clone(&mailbox),
        stream(5),
        false,
        false,
        Arc::from(Vec::new()),
    );
    assert!(!link.route(call(5), late));
}

#[test]
fn a_frame_for_a_call_never_sent_or_out_of_its_order_ends_the_link() {
    let (link, mut files, events) = serve();
    let mailbox = Arc::new(Mailbox::default());
    route(&link, &mailbox, 1, false, false);
    frame(&mut files, 2, FrameKind::Result);
    assert!(ended(&events));
    assert!(link.ended());

    let (link, mut files, events) = serve();
    route(&link, &mailbox, 1, true, false);
    // A subscription's first frame is its Snapshot.
    frame(&mut files, 1, FrameKind::Update);
    assert!(ended(&events));
    assert!(link.ended());
}

/// An answer that comes in parts reaches its asker whole. One past its bound reaches it as none, and
/// the link serves on, while a part of an answer that comes whole ends the link.
#[test]
fn an_answer_in_parts_is_put_together_up_to_its_bound() {
    let (link, mut files, events) = serve();
    let ask = |id: u64, asker: fn(mpsc::Sender<Heard>) -> Asker| {
        let (heard, hears) = mpsc::channel();
        assert!(link.ask(call(id), asker(heard)));
        move || hears.recv_timeout(Duration::from_secs(5)).ok()
    };
    let mut part = |id: u64, last: bool, bytes: &[u8]| {
        let message = LinkMessage::Used {
            call: call(id),
            last,
            part: bytes.to_vec(),
        };
        write_link_message(&mut files, &message).unwrap();
    };
    let (first, second) = (ask(1, Asker::in_parts), ask(2, Asker::in_parts));
    part(1, false, b"one ");
    part(2, true, b"two");
    part(1, true, b"answer");
    assert_eq!(first(), Some(Heard::Parts(b"one answer".to_vec())));
    assert_eq!(second(), Some(Heard::Parts(b"two".to_vec())));

    let (whole, past) = (ask(3, Asker::in_parts), ask(4, Asker::in_parts));
    let piece = vec![b' '; MAXIMUM_USED_BYTES];
    for _ in 0..MAXIMUM_USAGE_ANSWER_BYTES / MAXIMUM_USED_BYTES {
        part(3, false, &piece);
        part(4, false, &piece);
    }
    let rest = &piece[..MAXIMUM_USAGE_ANSWER_BYTES % MAXIMUM_USED_BYTES];
    part(3, true, rest);
    part(4, false, rest);
    part(4, false, b" ");
    part(4, true, b" ");
    assert_eq!(
        whole(),
        Some(Heard::Parts(vec![b' '; MAXIMUM_USAGE_ANSWER_BYTES]))
    );
    assert_eq!(past(), None);

    let run = ask(5, Asker::whole);
    part(5, true, b"parts");
    assert_eq!(run(), None);
    assert!(ended(&events));
}
