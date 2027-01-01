use super::*;
use crate::session_coordinator::identify_host_agent;
use orchbee_capability_node_protocol::{HostCreationId, HostEpoch, HostTerminalId};
use orchbee_terminal_protocol::{
    AttachmentId, TerminalId, TerminalProcess, TerminalProcessConsole, TerminalProcessInfo,
};
use std::num::NonZeroU64;

const TERMINAL: [u8; 16] = [1; 16];

fn agy() -> HostAgentRun {
    let process = TerminalProcessInfo {
        attachment_id: AttachmentId::from_bytes([2; 16]).unwrap(),
        terminal_id: TerminalId::from_bytes(TERMINAL).unwrap(),
        root_pid: 4,
        processes: vec![TerminalProcess {
            pid: 4,
            parent_pid: None,
            creation_time: 134_116_992_000_000_000,
            console: TerminalProcessConsole::Attached,
            image: Some("C:/fixtures/agy.exe".into()),
            command_line: Some("agy".into()),
            current_directory: None,
        }],
        launch_kind: None,
        resume_evidence: Default::default(),
    };
    identify_host_agent(&process, None).unwrap()
}

/// A stream that reads [`TERMINAL`].
fn stream(surfaces: &Arc<Surfaces>) -> Watch {
    let identity = HostTerminalIdentity::new(
        HostCreationId::from_bytes([7; 16]).unwrap(),
        HostEpoch::from_bytes([8; 16]).unwrap(),
        HostTerminalId::from_bytes([9; 16]).unwrap(),
    );
    let physical = (WorkerGeneration::new(NonZeroU64::MIN), identity);
    surfaces.watch(TERMINAL, physical, WorkbenchPlacement::Local)
}

/// One whose terminal has told that agy plans.
fn told_plan(surfaces: &Arc<Surfaces>) -> Watch {
    let stream = stream(surfaces);
    let mut watched = surfaces.watched();
    watched.get_mut(&TERMINAL).unwrap().told.run = Some(agy());
    drop(watched);
    surfaces.note_mode(TERMINAL, Some(Mode::Plan));
    stream
}

// A mode the view shows is what the person relies on when they send a message.
#[test]
fn a_mode_told_outlasts_its_stream_only_while_no_key_may_have_changed_it() {
    let surfaces = Arc::new(Surfaces::default());

    drop(told_plan(&surfaces));
    let next = stream(&surfaces);
    assert_eq!(surfaces.mode(TERMINAL), Some(Mode::Plan));

    drop(next);
    surfaces.note_typing(TERMINAL);
    drop(stream(&surfaces));
    let next = stream(&surfaces);
    assert_eq!(
        surfaces.mode(TERMINAL),
        None,
        "a key went there between two streams"
    );
    drop(next);

    let last = told_plan(&surfaces);
    surfaces.note_key(TERMINAL);
    drop(last);
    let _next = stream(&surfaces);
    assert_eq!(
        surfaces.mode(TERMINAL),
        None,
        "a key went there as the stream closed"
    );
}
