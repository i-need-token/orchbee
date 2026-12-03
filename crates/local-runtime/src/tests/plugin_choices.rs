//! Plugins are installed for the computer, and each Session chooses which of them it enables.
use super::*;
use crate::{
    PluginRegistry, PluginRegistryMutation as Mutation, SessionCatalog as Catalog, SessionName,
};

const MANIFEST: &str = "id='example.tools'\nname='Tools'\nversion='1.0.0'\n[[actions]]\nid='hello'\ntitle='Hello'\ncommand=['cmd.exe','/c','echo hello']\n";
const ID: &str = "example.tools";

/// The plugins `registry` reports enabled.
fn enabled(registry: &PluginRegistry) -> Vec<String> {
    registry
        .list(None)
        .unwrap()
        .plugins
        .into_iter()
        .filter(|entry| entry.enabled)
        .map(|entry| entry.manifest.id)
        .collect()
}

fn set(registry: &PluginRegistry, enabled: bool) -> bool {
    registry
        .mutate(Mutation::SetEnabled {
            id: ID.into(),
            enabled,
        })
        .unwrap()
        .changed
}

// `default`, and a Session `session create` did not make, enable what the registry's shared flags
// enable until they save a choice of their own, and saving leaves the flags as an earlier release
// reads them. A Session `session create` makes starts with no plugin enabled and changes only its
// own choice. Unlinking keeps every choice, so a plugin linked again is enabled where it was, and
// `session create --copy` gives the copy its source's choice.
#[test]
fn each_session_enables_its_own_plugins_and_sessions_made_before_start_from_the_shared_flags() {
    let base = Fixture::new();
    let local = Fixture::new();
    let root = local.root();
    let home = local.0.clone().into_os_string();
    let env = move |name: &str| (name == crate::data_root::HOME_VARIABLE).then(|| home.clone());
    let source = local.0.join("source");
    fs::create_dir(&source).unwrap();
    fs::write(source.join("orchbee-plugin.toml"), MANIFEST).unwrap();
    let name = |text: &str| SessionName::parse(text).unwrap();
    let store = |session: Option<&str>| {
        PluginRegistry::in_data_root(&root)
            .unwrap()
            .in_session(session.map(name))
    };
    let catalog = Catalog::try_lock(&base.0, &root).unwrap();
    catalog.create(&name("work"), None, None, &env).unwrap();

    // Linked and enabled as a release before Sessions chose their plugins did, for every Session.
    store(None)
        .mutate(Mutation::Link {
            path: source.clone(),
            enabled: true,
        })
        .unwrap();
    assert_eq!(enabled(&store(Some("default"))), [ID]);
    assert_eq!(
        enabled(&store(Some("started"))),
        [ID],
        "a Session made before"
    );
    assert!(enabled(&store(Some("work"))).is_empty());

    assert!(set(&store(Some("work")), true));
    assert!(!set(&store(Some("work")), true), "an unchanged choice");
    assert!(set(&store(Some("default")), false));
    assert!(enabled(&store(Some("default"))).is_empty());
    assert_eq!(enabled(&store(Some("work"))), [ID]);
    assert_eq!(
        enabled(&store(None)),
        [ID],
        "the shared flag stays as it was"
    );

    store(Some("work"))
        .mutate(Mutation::Unlink { id: ID.into() })
        .unwrap();
    assert!(enabled(&store(Some("work"))).is_empty());
    store(None)
        .mutate(Mutation::Link {
            path: source,
            enabled: false,
        })
        .unwrap();
    assert_eq!(enabled(&store(Some("work"))), [ID]);
    assert!(enabled(&store(Some("default"))).is_empty());

    catalog
        .create(&name("copy"), None, Some(&name("work")), &env)
        .unwrap();
    catalog.create(&name("fresh"), None, None, &env).unwrap();
    drop(catalog);
    assert_eq!(enabled(&store(Some("copy"))), [ID]);
    assert!(enabled(&store(Some("fresh"))).is_empty());
}
