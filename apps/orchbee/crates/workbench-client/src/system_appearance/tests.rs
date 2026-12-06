use crate::host_appearance::HostAppearance;

#[test]
fn windows_registry_fallback_maps_only_boolean_values() {
    assert_eq!(
        super::from_windows_apps_use_light_theme(Some(true)),
        HostAppearance::Light
    );
    assert_eq!(
        super::from_windows_apps_use_light_theme(Some(false)),
        HostAppearance::Dark
    );
    assert_eq!(
        super::from_windows_apps_use_light_theme(None),
        HostAppearance::Unknown
    );
}
