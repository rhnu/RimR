use super::*;

#[test]
fn selects_the_utils_accessor_provided_by_each_runtime() {
    for (available, absent) in [
        (c"SteamAPI_SteamUtils_v011", c"SteamAPI_SteamUtils_v010"),
        (c"SteamAPI_SteamUtils_v010", c"SteamAPI_SteamUtils_v011"),
    ] {
        let utils = resolve_exports(|name| (name != absent).then_some(name == available)).unwrap();
        assert!(utils);
    }
}

#[test]
fn rejects_a_runtime_without_a_supported_utils_interface() {
    let result = resolve_exports(|name| {
        (!name.to_bytes().starts_with(b"SteamAPI_SteamUtils_")).then_some(())
    });
    assert!(result.is_err());
}

#[test]
fn reports_missing_workshop_or_callback_exports_before_dispatch() {
    for missing in [
        c"SteamAPI_SteamUGC_v021",
        c"SteamAPI_ManualDispatch_GetAPICallResult",
    ] {
        let error = resolve_exports(|name| (name != missing).then_some(())).unwrap_err();
        assert!(error.to_string().contains(missing.to_str().unwrap()));
    }
}
