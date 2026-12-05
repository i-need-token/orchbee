use super::{
    BrowserError, BrowserPort, EffectHandoff, Notice, browser_url, settle_browser, settle_effect,
};
use crate::terminal_link_activation::Activation;

#[derive(Default)]
struct RecordingBrowser {
    opened: Vec<String>,
    failure: Option<BrowserError>,
}

impl BrowserPort for RecordingBrowser {
    fn open(&mut self, url: &str) -> Result<(), BrowserError> {
        self.opened.push(url.to_owned());
        if let Some(error) = self.failure {
            Err(error)
        } else {
            Ok(())
        }
    }
}

#[test]
fn browser_fallback_accepts_only_lowercase_http_schemes() {
    assert!(browser_url("http://example.test"));
    assert!(browser_url("https://example.test/path"));
    assert!(!browser_url("HTTP://example.test"));
    assert!(!browser_url("file:///C:/secret"));
}

#[test]
fn accepted_plugin_ambiguity_never_falls_through_to_the_browser() {
    let mut browser = RecordingBrowser::default();
    let notice = settle_effect(
        EffectHandoff::Plugin(Ok(Activation::Unknown {
            operation_id: "op".into(),
            plugin_id: "plugin".into(),
            handler_id: "handler".into(),
            action_id: "action".into(),
            worker: None,
        })),
        "https://example.test",
        &mut browser,
    );
    assert_eq!(notice, Notice::Unknown);
    assert!(browser.opened.is_empty());

    let notice = settle_effect(
        EffectHandoff::Plugin(Err(
            crate::terminal_link_activation::Error::DefinitelyNotSubmitted,
        )),
        "https://example.test",
        &mut browser,
    );
    assert_eq!(notice, Notice::Failed);
    assert!(browser.opened.is_empty());
}

#[test]
fn definite_no_handler_launches_the_browser_exactly_once() {
    let mut browser = RecordingBrowser::default();
    assert_eq!(
        settle_effect(
            EffectHandoff::NoHandler,
            "https://example.test",
            &mut browser,
        ),
        Notice::Opened
    );
    assert_eq!(browser.opened, vec!["https://example.test".to_owned()]);

    let mut failing = RecordingBrowser {
        failure: Some(BrowserError::Failed),
        ..RecordingBrowser::default()
    };
    assert_eq!(
        settle_effect(
            EffectHandoff::NoHandler,
            "https://example.test",
            &mut failing,
        ),
        Notice::Failed
    );
    assert_eq!(failing.opened, vec!["https://example.test".to_owned()]);

    let mut unavailable = RecordingBrowser {
        failure: Some(BrowserError::Unsupported),
        ..RecordingBrowser::default()
    };
    assert_eq!(
        settle_effect(
            EffectHandoff::NoHandler,
            "https://example.test",
            &mut unavailable
        ),
        Notice::Unsupported
    );
    assert_eq!(
        unavailable.opened.len(),
        1,
        "unsupported capability settles without replay"
    );

    let mut unsupported = RecordingBrowser::default();
    assert_eq!(
        settle_effect(
            EffectHandoff::NoHandler,
            "mailto:user@example.test",
            &mut unsupported,
        ),
        Notice::Failed
    );
    assert!(unsupported.opened.is_empty());
}

#[test]
fn nonmatching_catalog_drift_refuses_browser_without_an_effect() {
    let initial = orchbee_workbench_protocol::PluginLinkCatalogGuard {
        revision: 7,
        fingerprint: "a".repeat(64),
    };
    let current = crate::terminal_link_activation::plugin::SelectionSnapshot {
        selection: None,
        catalog: orchbee_workbench_protocol::PluginLinkCatalogGuard {
            revision: 8,
            fingerprint: "b".repeat(64),
        },
    };
    let mut browser = RecordingBrowser::default();
    assert_eq!(
        settle_browser(&initial, current, "https://example.test", &mut browser,),
        Notice::Failed
    );
    assert!(browser.opened.is_empty());
}
