//! A chunk of a file goes to its viewer's Worker in pieces, and gets one answer.
use super::fixture::{Effect, Fixture, client_id};
use super::*;
use orchbee_client_server_protocol::{
    FileTransferId, MAXIMUM_FILE_CHUNK_BYTES, TerminalFileOutcome as FileOutcome,
    TerminalFileRejectedReason, TerminalFileRequest,
};

fn attach(connection: &mut LocalTerminalConnection<'_>, action: Action) -> ViewerId {
    let ServerMessage::TerminalViewerResult(result) = connection.execute(
        ClientMessage::TerminalViewer(TerminalViewerRequest::new(client_id(9010), action)),
    ) else {
        panic!("viewer result")
    };
    let Outcome::Attached { attachment_id, .. } = result.into_outcome() else {
        panic!("attached")
    };
    attachment_id
}

/// The answer to the chunk of `file` that begins at `offset`.
fn store(
    connection: &LocalTerminalConnection<'_>,
    viewer: &ViewerId,
    transfer: u128,
    file: &[u8],
    offset: usize,
) -> FileOutcome {
    let end = file.len().min(offset + MAXIMUM_FILE_CHUNK_BYTES);
    let (answer, answered) = channel();
    connection.store_file_chunk(
        TerminalFileRequest::new(
            client_id(9020),
            viewer.clone(),
            FileTransferId::parse(&format!("{transfer:032x}")).unwrap(),
            offset as u64,
            file.len() as u64,
            "notes.txt".into(),
            "text/plain".into(),
            file[offset..end].to_vec(),
        )
        .unwrap(),
        move |message| answer.send(message).unwrap(),
    );
    let ServerMessage::TerminalFileResult(result) = answered.recv().unwrap() else {
        panic!("file result")
    };
    assert_eq!(result.request_id(), &client_id(9020));
    result.outcome().clone()
}

#[test]
fn a_chunk_goes_in_pieces_and_is_answered_once() {
    let fixture = Fixture::new();
    let mut connection = fixture.service.client_connection();
    let viewer = attach(&mut connection, fixture.attach(0, true));
    let file: Vec<u8> = (0..MAXIMUM_FILE_CHUNK_BYTES + 10_000)
        .map(|at| (at % 251) as u8)
        .collect();
    assert_eq!(
        store(&connection, &viewer, 1, &file, 0),
        FileOutcome::Accepted {}
    );
    // Of the answers to its pieces, a chunk that continues no file gets the refusal.
    assert_eq!(
        store(&connection, &viewer, 2, &file, MAXIMUM_FILE_CHUNK_BYTES),
        FileOutcome::Rejected {
            reason: TerminalFileRejectedReason::OutOfOrder
        }
    );
    assert!(matches!(
        store(&connection, &viewer, 1, &file, MAXIMUM_FILE_CHUNK_BYTES),
        FileOutcome::Stored { .. }
    ));
    assert!(matches!(
        store(&connection, &viewer, 3, &[], 0),
        FileOutcome::Stored { .. }
    ));
    let stored: Vec<_> = fixture
        .barrier()
        .unwrap()
        .into_iter()
        .filter_map(|effect| match effect {
            Effect::Stored(content) => Some(content),
            _ => None,
        })
        .collect();
    assert_eq!(stored, [file, Vec::new()]);
}
