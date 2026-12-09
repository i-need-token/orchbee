use super::*;
fn id(n: u64) -> ProfileId {
    ProfileId::parse(&format!("{n:032x}")).unwrap()
}
fn draft() -> Draft {
    Draft::parse("工作", "user@work-host", "work").unwrap()
}
#[test]
fn destinations_reject_option_shell_password_and_port_confusion() {
    for target in [
        "dev",
        "user@host",
        "domain\\user@host",
        "ssh://user@host:2222",
        "[::1]",
        "ssh://u@[2001:db8::1]:22",
    ] {
        assert!(valid_target(target), "{target}");
    }
    for target in [
        "",
        "-oProxyCommand=x",
        "u:p@host",
        "ssh://u:p@host",
        "host:22",
        "ssh://host:0",
        "ssh://host:65536",
        "ssh://host/path",
        "u@h@x",
        "host;calc",
        "$(calc)",
        "host\n",
        "host x",
        "ssh://[::1]:",
        "[bad]",
        "ssh://host:22:23",
        "ssh://",
        "用户@host",
        "u\u{60}@host",
        "host%22",
        "ssh://-host",
        "ssh://u@host?x",
    ] {
        assert!(!valid_target(target), "{target:?}");
    }
    assert!(Draft::parse(" ", "host", "default").is_none());
    assert!(Draft::parse("a\nb", "host", "default").is_none());
    assert!(Draft::parse(&"中".repeat(43), "host", "default").is_none());
    assert!(Draft::parse("name", "host", "../session").is_none());
}
#[test]
fn catalog_trace_retains_opaque_identity_noop_revision_and_duplicate_endpoints() {
    let empty = Catalog::default();
    let (one, changed) = empty
        .edit(&Edit::Add {
            id: id(1),
            draft: draft(),
            color: None,
        })
        .unwrap();
    assert!(changed);
    assert_eq!(one.revision, 1);
    let (two, _) = one
        .edit(&Edit::Add {
            id: id(2),
            draft: draft(),
            color: None,
        })
        .unwrap();
    assert_eq!(two.profiles.len(), 2);
    let (renamed, _) = two
        .edit(&Edit::Rename {
            id: id(1),
            label: "renamed".into(),
        })
        .unwrap();
    let (disabled, _) = renamed
        .edit(&Edit::Enable {
            id: id(2),
            enabled: false,
        })
        .unwrap();
    let (unchanged, changed) = disabled
        .edit(&Edit::Enable {
            id: id(2),
            enabled: false,
        })
        .unwrap();
    assert!(!changed);
    assert_eq!(unchanged, disabled);
    let (last, _) = disabled.edit(&Edit::Remove(id(1))).unwrap();
    assert_eq!(last.profiles[0].id, id(2));
    assert!(!last.profiles[0].enabled);
    assert_eq!(last.revision, 5);
    assert_eq!(
        last.edit(&Edit::Remove(id(1))).unwrap_err(),
        Error::NotFound
    );
    assert_eq!(
        Catalog::parse(&serde_json::to_vec(&last.json()).unwrap()),
        Some(last)
    );
    assert_eq!(empty.revision, 0);
    assert!(empty.profiles.is_empty());
}
/// A later release's connection kind must survive this build's edits byte-for-byte in meaning,
/// or adding a kind would corrupt older readers' catalogs.
#[test]
fn unknown_connection_kind_is_kept_and_leaves_other_machines_usable() {
    let later = json!({"kind":"pairing-code","code":"x","nested":{"a":[1]}});
    let mut value = Catalog::default()
        .edit(&Edit::Add {
            id: id(1),
            draft: draft(),
            color: None,
        })
        .unwrap()
        .0
        .json();
    value["profiles"].as_array_mut().unwrap().push(json!({
        "id":id(2).as_str(),"label":"later","connection":later,"session":"default",
        "enabled":true,"remoteInstall":"managed","extensions":{"x":1}
    }));
    let catalog = Catalog::parse(&serde_json::to_vec(&value).unwrap()).unwrap();
    assert!(catalog.profiles[0].draft.connection.supported());
    assert!(!catalog.profiles[1].draft.connection.supported());
    assert_eq!(
        catalog.profiles[1].json()["connection"],
        json!({"kind":"unsupported"})
    );
    let (edited, _) = catalog
        .edit(&Edit::Rename {
            id: id(2),
            label: "renamed".into(),
        })
        .unwrap();
    let written = edited.json();
    assert_eq!(written["profiles"][1]["connection"], later);
    assert_eq!(written["profiles"][1]["extensions"]["x"], json!(1));
    value["profiles"][1]["remoteInstall"] = json!("later");
    assert!(Catalog::parse(&serde_json::to_vec(&value).unwrap()).is_none());
}
#[test]
fn invalid_catalog_and_exhaustion_never_mutate_the_source() {
    let (mut full, _) = Catalog::default()
        .edit(&Edit::Add {
            id: id(1),
            draft: draft(),
            color: None,
        })
        .unwrap();
    full.revision = MAX_REVISION;
    assert!(
        !full
            .edit(&Edit::Enable {
                id: id(1),
                enabled: true
            })
            .unwrap()
            .1
    );
    assert_eq!(
        full.edit(&Edit::Remove(id(1))).unwrap_err(),
        Error::RevisionExhausted
    );
    let mut value = full.json();
    value["profiles"]
        .as_array_mut()
        .unwrap()
        .push(full.profiles[0].json());
    assert!(Catalog::parse(&serde_json::to_vec(&value).unwrap()).is_none());
    value = full.json();
    value["unknown"] = json!(1);
    assert!(Catalog::parse(&serde_json::to_vec(&value).unwrap()).is_none());
    value = full.json();
    value["revision"] = json!(MAX_REVISION + 1);
    assert!(Catalog::parse(&serde_json::to_vec(&value).unwrap()).is_none());
}
/// Colors stay apart for as long as there are colors and spread evenly afterwards; a record an
/// earlier release saved, or one with a color outside the palette, takes the same default at load
/// counting the machines before it, and the color travels in `extensions`.
#[test]
fn colors_default_to_the_least_used_and_travel_in_extensions() {
    let mut catalog = Catalog::default();
    for n in 1..=5 {
        catalog = catalog
            .edit(&Edit::Add {
                id: id(n),
                draft: draft(),
                color: None,
            })
            .unwrap()
            .0;
    }
    let colors: Vec<_> = catalog.profiles.iter().map(|p| p.color).collect();
    let preset = |index: usize| MachineColor::Preset(crate::machine_color::Preset::ALL[index]);
    assert_eq!(colors, [0, 1, 2, 3, 4].map(preset));
    let custom = MachineColor::parse("#12AB34").unwrap();
    let (recolored, changed) = catalog
        .edit(&Edit::SetColor {
            id: id(5),
            color: custom,
        })
        .unwrap();
    assert!(changed);
    let mut value = recolored.json();
    // An earlier release reads the nearest preset it knows, and keeps the color itself.
    assert_eq!(value["profiles"][0]["extensions"], json!({"color": "cyan"}));
    assert_eq!(
        value["profiles"][1]["extensions"],
        json!({"color": "cyan", "colorValue": "teal"})
    );
    assert_eq!(
        value["profiles"][4]["extensions"],
        json!({"color": "cyan", "colorValue": "#12ab34"})
    );
    value["profiles"][0]["extensions"] = json!({});
    value["profiles"][2]["extensions"] = json!({"color": "red"});
    // An earlier release that recolors a machine changes `color` alone, and its choice stands.
    value["profiles"][3]["extensions"]["color"] = json!("pink");
    let loaded = Catalog::parse(&serde_json::to_vec(&value).unwrap()).unwrap();
    let colors: Vec<_> = loaded.profiles.iter().map(|p| p.color).collect();
    assert_eq!(colors, [preset(0), preset(1), preset(2), preset(8), custom]);
    assert_eq!(MachineColor::parse("Cyan"), None);
    assert_eq!(MachineColor::parse("#12ab3"), None);
}
/// Every record so far wrote the top-level `remoteInstall: "manual"` by default, so the person's
/// Manual choice lives in `extensions` alone: the shipped sample reads as kept in step, a Manual
/// choice round-trips with the top-level member mirroring it, and an earlier release's write keeps
/// it, as every release since 0.1.0-beta.1 writes a profile's `extensions` back unread.
#[test]
fn updates_read_manual_only_from_the_extension_and_survive_an_earlier_write() {
    let sample = Catalog::parse(include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../apps/orchbee/crates/workbench-client/src/machine_store/tests/record-samples/machines-v1.json"
    )))
    .unwrap();
    assert_eq!(sample.json()["profiles"][0]["remoteInstall"], "managed");
    let saved = sample.profiles[0].id.clone();
    let (manual, changed) = sample
        .edit(&Edit::SetRemoteInstall {
            id: saved.clone(),
            remote_install: RemoteInstall::Manual,
        })
        .unwrap();
    assert!(changed);
    let mut value = manual.json();
    assert_eq!(value["profiles"][0]["remoteInstall"], "manual");
    assert_eq!(
        value["profiles"][0]["extensions"]["remoteInstall"],
        "manual"
    );
    assert_eq!(
        Catalog::parse(&serde_json::to_vec(&value).unwrap()).unwrap(),
        manual
    );
    // An earlier release renames the machine and adds another, which it writes `manual` without
    // the extension; it writes the first machine's extensions back unchanged.
    value["revision"] = json!(manual.revision + 2);
    value["profiles"][0]["label"] = json!("Renamed elsewhere");
    let mut added = value["profiles"][0].clone();
    added["id"] = json!(id(2).as_str());
    added["extensions"] = json!({"color": "purple"});
    value["profiles"].as_array_mut().unwrap().push(added);
    let earlier = Catalog::parse(&serde_json::to_vec(&value).unwrap()).unwrap();
    let updates: Vec<_> = earlier.profiles.iter().map(|p| p.remote_install).collect();
    assert_eq!(updates, [RemoteInstall::Manual, RemoteInstall::Managed]);
    let (managed, _) = earlier
        .edit(&Edit::SetRemoteInstall {
            id: saved,
            remote_install: RemoteInstall::Managed,
        })
        .unwrap();
    let value = managed.json();
    assert_eq!(value["profiles"][0]["remoteInstall"], "managed");
    assert_eq!(value["profiles"][0]["extensions"], json!({"color": "cyan"}));
}
