use super::*;
use crate::cli::update::manifest::Connections;
use orchbee_connection_handshake::{
    Build, CapabilityName, Extensions, ProcessState, ProductVersion,
};

fn component(id: &str) -> Component {
    Component {
        id: id.to_owned(),
        version: "2.0.0".to_owned(),
        security_floor: None,
        recommended_floor: None,
        connections: Connections::default(),
    }
}

fn query(session: &str, stopped: bool) -> QueryResult {
    let entry = |role, version: &str, pid, terminals| ProcessEntry {
        role,
        product_version: ProductVersion::new(version).unwrap(),
        build: Build::default(),
        environment: orchbee_local_runtime::environment_name(),
        pid: NonZeroU32::new(pid).unwrap(),
        state: ProcessState::Ready,
        terminals,
        connections: Vec::new(),
    };
    let mut extensions = Extensions::new();
    if stopped {
        extensions
            .insert(
                CapabilityName::new("moves-stopped").unwrap(),
                json!({"step": "restore", "reason": "other"}),
            )
            .unwrap();
    }
    QueryResult::new(
        vec![
            entry(ProcessRole::Server, session, 7, 0),
            entry(ProcessRole::Worker, session, 8, 0),
            entry(ProcessRole::TerminalHost, "1.9.0", 10, 24),
            entry(ProcessRole::TerminalHost, "1.8.0", 11, 0),
            entry(ProcessRole::TerminalHost, session, 12, 3),
        ],
        Some(true),
        extensions,
    )
    .unwrap()
}

/// A Host older than the Worker that still runs terminals after a failed move stopped the moves of
/// an older Session recommends the restart whose active Worker moves them again. Production: a
/// Session that already ran the active version was recommended a restart for them, whose Worker
/// failed alike on every Update press; it now asks for nothing, as it does without the stop.
#[test]
fn terminals_left_behind_recommend_a_restart_only_of_an_older_session() {
    let components = ["client", "server", "worker", "terminal-host"].map(component);
    let tiers = |restart: &Restart| {
        restart
            .hosts
            .iter()
            .map(|host| (host.pid.get(), host.tier))
            .collect::<Vec<_>>()
    };
    let older = evaluate(&components, &query("1.9.5", true));
    assert_eq!(
        tiers(&older),
        [(10, Tier::Recommended), (11, Tier::None), (12, Tier::None)]
    );
    let none = [(10, Tier::None), (11, Tier::None), (12, Tier::None)];
    let active = evaluate(&components, &query("2.0.0", true));
    assert_eq!(active.tier, Tier::None);
    assert_eq!(tiers(&active), none);
    let moving = evaluate(&components, &query("2.0.0", false));
    assert_eq!(moving.tier, Tier::None);
    assert_eq!(tiers(&moving), none);
}
