use super::*;

#[test]
fn distinguishes_confirmed_rejections_from_missing_confirmation() {
    assert_eq!(callback_outcome(Ok(())), NativeOutcome::Unsubscribed);
    assert!(matches!(
        callback_outcome(Err(SteamError::AccessDenied)),
        NativeOutcome::Failed { .. }
    ));
    for error in [
        SteamError::Timeout,
        SteamError::IOFailure,
        SteamError::NoConnection,
    ] {
        assert!(matches!(
            callback_outcome(Err(error)),
            NativeOutcome::Unconfirmed { .. }
        ));
    }
}
