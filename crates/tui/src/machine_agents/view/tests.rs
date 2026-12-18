use super::*;
use crate::machines::ProfileId;
use orchbee_workbench_protocol::{
    MetadataTokenValue, MetadataTokens, PanelMetadataEffective, TerminalPresentationId,
    WorkbenchRevision, parse_agent_view_spec,
};
fn row() -> Row {
    Row {
        primary: None,
        completion: Default::default(),
        seen: true,
        name: None,
        order: crate::machine_agents::PlacementOrder::default(),
        target: crate::machine_agents::test_support::target(),
        label: "terminal".into(),
        label_custom: false,
        conversation_title: None,
        workspace: "project / workspace".into(),
        tab_label: None,
        terminal_title: orchbee_workbench_protocol::TerminalTitleObservation::Unavailable {},
        state: PanelAgentState::Working,
        sequence: WorkbenchRevision::new(1),
        metadata: PanelMetadataEffective::default(),
        tokens: MetadataTokens::default(),
        mark: None,
    }
}

#[test]
fn seen_is_independent_of_every_reported_state() {
    for (state, expected) in [
        (PanelAgentState::Working, "working"),
        (PanelAgentState::Blocked, "blocked"),
        (PanelAgentState::Done, "done"),
        (PanelAgentState::Error, "error"),
        (PanelAgentState::Idle, "idle"),
        (PanelAgentState::Unknown, "unknown"),
    ] {
        let mut row = row();
        row.state = state;
        row.seen = false;
        assert_eq!(row.status(), expected);
        let unread_label = row.state_label().map(str::to_owned);
        row.seen = true;
        assert_eq!(row.status(), expected);
        assert_eq!(row.state_label(), unread_label.as_deref());
    }
}

#[test]
fn source_view_uses_canonical_agent_exact_member_and_raw_multikey_ties() {
    let remote = Choice::Remote(ProfileId::parse(&format!("{:032x}", 7)).unwrap());
    let mut first = row();
    first.metadata.display_agent = Some(MetadataTokenValue::parse("friendly").unwrap());
    let mut second = first.clone();
    second.state = PanelAgentState::Blocked;
    second.target.member = TerminalPresentationId::parse(&format!("{:032x}", 24)).unwrap();
    second.target.physical = crate::machine_agents::test_support::physical(24);
    let candidates = [
        (Choice::Local, first.clone()),
        (remote.clone(), second.clone()),
    ];
    let spec=parse_agent_view_spec(br#"{"source":"x","filter":{"op":"eq","field":"agent","value":"codex"},"sort":[{"field":"seen"}]}"#).unwrap();
    let entries = || {
        candidates.iter().map(|(machine, row)| Entry {
            machine,
            label: "machine",
            row,
        })
    };
    let result = project_source(
        entries(),
        &Choice::Local,
        Some(&first.target.context),
        None,
        Some(&spec),
    );
    assert_eq!(result.len(), 2);
    assert_eq!(
        result[0].machine,
        &Choice::Local,
        "explicit sort ties retain placement, not preset priority"
    );
    let spec=parse_agent_view_spec(&serde_json::to_vec(&serde_json::json!({"source":"x","filter":{"op":"eq","field":"panel_id","value":first.target.member.as_str()}})).unwrap()).unwrap();
    assert_eq!(
        project_source(entries(), &Choice::Local, None, None, Some(&spec)).len(),
        1
    );
    let spec=parse_agent_view_spec(br#"{"source":"x","filter":{"op":"eq","field":"tab_id","value":{"context":"current_tab_id"}}}"#).unwrap();
    let current = crate::workbench_projection::ClientMemberTarget {
        tab: first.target.tab.clone(),
        panel: first.target.panel.clone(),
        presentation: first.target.member.clone(),
    };
    let result = project_source(
        entries(),
        &remote,
        Some(&first.target.context),
        Some(&current),
        Some(&spec),
    );
    assert_eq!(result.len(), 1);
    assert_eq!(result[0].machine, &remote);
}
