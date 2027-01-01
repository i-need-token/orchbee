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
        since: None,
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

#[test]
fn an_agent_is_named_by_the_most_deliberate_title_and_never_by_its_product_or_a_number() {
    use orchbee_workbench_protocol::TerminalTitleObservation;
    let observed = |title: Option<&str>| TerminalTitleObservation::Observed {
        revision: WorkbenchRevision::new(1),
        title: title.map(str::to_owned),
    };
    let unavailable = TerminalTitleObservation::Unavailable {};
    let greeting = observed(Some("Respond to greeting"));
    // (person's name, explicit title, Panel label, custom label, terminal title, what names it)
    for (name, explicit, label, custom, title, expected) in [
        // A person's name, then an explicit title or Panel name, outrank the program's title.
        (
            Some("alpha"),
            Some("Fix input"),
            "frontend",
            true,
            &greeting,
            Some("alpha"),
        ),
        (
            None,
            Some("Fix input"),
            "frontend",
            false,
            &greeting,
            Some("Fix input"),
        ),
        (None, None, "frontend", true, &greeting, Some("frontend")),
        // The program's title, without its activity prefix, outranks a creation label.
        (
            None,
            None,
            "build",
            false,
            &observed(Some("⠋ Respond to greeting | Desktop")),
            Some("Respond to greeting | Desktop"),
        ),
        (None, None, "build", false, &unavailable, Some("build")),
        (None, None, "build", false, &observed(None), Some("build")),
        // A title naming only the provider or its program, a console launch path, an automatic
        // number and blank text name nothing.
        (None, None, "1", false, &observed(Some("Codex")), None),
        (None, None, "1", false, &observed(Some("✳ codex")), None),
        (
            None,
            None,
            "1",
            false,
            &observed(Some(r"C:\Tools\codex.exe")),
            None,
        ),
        (Some("  "), None, "1", false, &unavailable, None),
        (None, None, " \t", false, &observed(Some("  ")), None),
        (Some("codex"), None, "", false, &unavailable, None),
    ] {
        let mut row = row();
        row.target.agent = "codex".into();
        row.name = name.map(str::to_owned);
        row.metadata.title = explicit.map(|title| MetadataTokenValue::parse(title).unwrap());
        row.label = label.into();
        row.label_custom = custom;
        row.terminal_title = title.clone();
        assert_eq!(row.identity_title().as_deref(), expected, "{title:?}");
    }
    // A Claude idle title names its product even when spelled as the product, and Gemini CLI's only
    // reports its state and folder.
    for (agent, title) in [
        ("claude", "✳ Claude Code"),
        ("gemini", "◇  Ready (shop-api)"),
        ("gemini", "✦  Working… (shop-api)"),
    ] {
        let mut row = row();
        row.target.agent = agent.into();
        row.label = "1".into();
        row.terminal_title = observed(Some(title));
        assert_eq!(row.identity_title(), None, "{title}");
    }
}
