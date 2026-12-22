//! A wait for several Agents ends on what all of them do at the same time.
use super::*;

const ADA: &str = "ada";
const BEN: &str = "ben";

/// What the Server shows of the two Agents at one look: the state of each, or none for a terminal
/// a Worker serves without its Agent.
type Look = [Option<&'static str>; 2];

/// Shows the looks of `script` one after the other, the last of them for as long as the wait goes
/// on.
fn serve(stream: &mut LocalStream, script: &[Look]) {
    let titled = client_list::titled(ADA, BEN);
    let mut looks = script.iter();
    let mut look = looks.next().unwrap();
    // The first look also finds each Agent by its name, which reads them all again.
    let mut reads = 3;
    while let Ok(request) = read_workbench_request(stream) {
        match request {
            WorkbenchRequest::SnapshotRead(request) => {
                write_workbench_response(
                    stream,
                    &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                        protocol_version: ProtocolVersion,
                        request_id: request.request_id,
                        outcome: WorkbenchSnapshotOutcome::Available {
                            snapshot: titled.clone(),
                        },
                    }),
                )
                .unwrap();
                let shown = AgentProjectionFixture::canonical(titled.clone(), 5, &[])
                    .with_state(&id(106), Some(terminal(106, "claude-code", look[0])))
                    .with_state(&id(108), Some(terminal(108, "codex", look[1])));
                for _ in 0..std::mem::replace(&mut reads, 1) {
                    shown.read(stream, false);
                }
                look = looks.next().unwrap_or(look);
            }
            WorkbenchRequest::PanelAgent(request) => served_without_agent(stream, request),
            other => panic!("a wait only reads: {other:?}"),
        }
    }
}

fn terminal(presentation: u64, program: &str, state: Option<&str>) -> Value {
    peer_support::terminal_agent_state(
        &id(presentation),
        &id(1),
        &id(2),
        &id(presentation + 100),
        state.map(|_| program),
        state.unwrap_or("unknown"),
    )
}

/// Answers whether the terminal of an Agent that no longer shows is served.
fn served_without_agent(stream: &mut LocalStream, request: PanelAgentRequest) {
    let PanelAgentAction::States { presentation_ids } = request.action else {
        panic!("a wait only reads")
    };
    assert_eq!(json!(presentation_ids), json!([id(106)]));
    let rows = json!([{"presentationId":id(106),"snapshot":terminal(106, "", None)}]);
    write_workbench_response(
        stream,
        &WorkbenchResponse::PanelAgent(PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome: PanelAgentOutcome::States {
                workbench_revision: WorkbenchRevision::new(12),
                report_revision: WorkbenchRevision::new(7),
                presentations: serde_json::from_value(rows).unwrap(),
            },
        }),
    )
    .unwrap();
}

fn wait(script: &'static [Look], options: &[&str]) -> std::process::Output {
    let fixture = FocusFixture::new();
    let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
    let server = peer(&fixture, listener, move |mut stream| {
        serve(&mut stream, script)
    });
    let mut arguments = vec![
        "agent",
        "wait",
        ADA,
        BEN,
        "--timeout",
        "20000",
        "--format=json",
    ];
    arguments.extend(options);
    let output = fixture.run(&arguments);
    server.join().unwrap();
    output
}

fn states(document: &Value) -> Vec<(&str, &str)> {
    let agents = document["result"]["agents"].as_array().unwrap();
    agents
        .iter()
        .map(|agent| {
            let text = |field: &str| agent[field].as_str().unwrap();
            (text("name"), text("state"))
        })
        .collect()
}

#[test]
fn a_wait_for_several_agents_ends_once_all_rest_together_or_one_asks() {
    for (script, expected) in [
        // Each has rested, but while the other worked.
        (
            &[
                [Some("done"), Some("working")],
                [Some("working"), Some("done")],
                [Some("done"), Some("idle")],
            ][..],
            [(ADA, "done"), (BEN, "idle")],
        ),
        // A rest that did not last.
        (
            &[
                [Some("done"), Some("idle")],
                [Some("done"), Some("working")],
                [Some("done"), Some("error")],
            ][..],
            [(ADA, "done"), (BEN, "error")],
        ),
        (
            &[[Some("working"), Some("blocked")]][..],
            [(ADA, "working"), (BEN, "blocked")],
        ),
        // One leaves its terminal.
        (
            &[[Some("working"), Some("done")], [None, Some("done")]][..],
            [(ADA, "ended"), (BEN, "done")],
        ),
    ] {
        let output = wait(script, &[]);
        assert!(output.status.success(), "{output:?}");
        let document = document(&output);
        validate(
            &document,
            include_str!("../../src/cli/schemas/orchbee.agent.wait.json"),
        );
        assert_eq!(states(&document), expected);
        assert!(
            document["result"]["wait"]["elapsedMs"].as_u64().unwrap() >= 2000,
            "{document}"
        );
    }
}
