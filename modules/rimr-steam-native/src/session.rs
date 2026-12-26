use std::{
    collections::HashSet,
    sync::mpsc::{self, TryRecvError},
    thread,
    time::{Duration, Instant},
};

use rimr_steam::{NativeEvent, NativeOutcome, RIMWORLD_APP_ID};
use steamworks::{Client, PublishedFileId, SteamAPIInitError, SteamError, SteamId, UGC, sys};
use thiserror::Error;

#[cfg(all(windows, target_env = "msvc"))]
mod windows;

const CALLBACK_TIMEOUT: Duration = Duration::from_secs(25);
const CALLBACK_INTERVAL: Duration = Duration::from_millis(20);

#[derive(Debug, Error)]
pub enum SteamSessionError {
    #[cfg(all(windows, target_env = "msvc"))]
    #[error("Cannot use the RimWorld Steam library: {0:#}")]
    Library(#[source] anyhow::Error),
    #[error("Could not initialize Steamworks for RimWorld: {0:?}")]
    Initialization(#[source] SteamAPIInitError),
    #[error("Steamworks connected with app ID {actual} instead of RimWorld ({expected}).")]
    WrongApp { actual: u32, expected: u32 },
    #[error("Steam is not signed in and connected.")]
    Offline,
    #[error("The active Steam account changed.")]
    AccountChanged,
    #[error("Steam did not provide the Workshop interface for RimWorld.")]
    WorkshopUnavailable,
    #[error("The Steam subscription count increased during the subscription check.")]
    SubscriptionsChanged,
}

/// A Steamworks session for the current account's `RimWorld` subscriptions.
pub struct SteamSession {
    client: Client,
    account: SteamId,
    // The Steam client must shut down before the library is released.
    #[cfg(all(windows, target_env = "msvc"))]
    _runtime: windows::Runtime,
}

impl SteamSession {
    /// Initialize once at startup, on the helper thread that pumps callbacks.
    ///
    /// # Errors
    /// Returns an error if Steamworks cannot initialize for `RimWorld` or Steam is offline.
    pub fn connect() -> Result<Self, SteamSessionError> {
        #[cfg(all(windows, target_env = "msvc"))]
        let runtime = windows::Runtime::load().map_err(SteamSessionError::Library)?;
        let client =
            Client::init_app(RIMWORLD_APP_ID).map_err(SteamSessionError::Initialization)?;
        #[cfg(all(windows, target_env = "msvc"))]
        let actual = runtime
            .app_id(&client)
            .map_err(SteamSessionError::Library)?;
        #[cfg(not(all(windows, target_env = "msvc")))]
        let actual = client.utils().app_id().0;
        if actual != RIMWORLD_APP_ID {
            return Err(SteamSessionError::WrongApp {
                actual,
                expected: RIMWORLD_APP_ID,
            });
        }
        let user = client.user();
        if !user.logged_on() {
            return Err(SteamSessionError::Offline);
        }
        Ok(Self {
            client,
            account: user.steam_id(),
            #[cfg(all(windows, target_env = "msvc"))]
            _runtime: runtime,
        })
    }

    /// Attempt each distinct requested ID at most once and emit each result as it becomes known.
    ///
    /// # Errors
    /// Stops dispatching further items if the event receiver fails.
    pub fn unsubscribe<E>(
        &mut self,
        ids: impl IntoIterator<Item = u64>,
        mut emit: impl FnMut(NativeEvent) -> Result<(), E>,
    ) -> Result<(), E> {
        let subscribed: HashSet<_> = match self.subscribed_ids(true) {
            Ok(ids) => ids.into_iter().collect(),
            Err(error) => {
                return emit(NativeEvent::Unavailable {
                    detail: error.to_string(),
                });
            },
        };
        let ugc = self.client.ugc();
        let mut seen = HashSet::new();
        for id in ids.into_iter().filter(|id| seen.insert(*id)) {
            let outcome = if id == 0 {
                NativeOutcome::Failed {
                    detail: "The Workshop item ID must be nonzero.".to_owned(),
                }
            } else if let Err(error) = self.check_account() {
                NativeOutcome::Failed {
                    detail: error.to_string(),
                }
            } else if !subscribed.contains(&id) {
                NativeOutcome::NotSubscribed
            } else {
                emit(NativeEvent::Started { id })?;
                self.unsubscribe_item(&ugc, id)
            };
            emit(NativeEvent::Item { id, outcome })?;
        }
        Ok(())
    }

    fn check_account(&self) -> Result<(), SteamSessionError> {
        let user = self.client.user();
        if !user.logged_on() {
            return Err(SteamSessionError::Offline);
        }
        if user.steam_id() != self.account {
            return Err(SteamSessionError::AccountChanged);
        }
        Ok(())
    }

    /// Returns installed Workshop subscriptions in the order used by the game.
    ///
    /// # Errors
    /// Returns an error if Steam or the subscription list changes during the query.
    pub fn subscription_order(&self) -> Result<Vec<u64>, SteamSessionError> {
        let mut ids = self.subscribed_ids(false)?;
        let ugc = self.client.ugc();
        ids.retain(|id| ugc.item_install_info(PublishedFileId(*id)).is_some());
        self.check_account()?;
        Ok(ids)
    }

    fn subscribed_ids(&self, include_disabled: bool) -> Result<Vec<u64>, SteamSessionError> {
        self.check_account()?;
        // SAFETY: The live client keeps Steamworks initialized. This version matches the wrapper.
        let ugc = unsafe { sys::SteamAPI_SteamUGC_v021() };
        if ugc.is_null() {
            return Err(SteamSessionError::WorkshopUnavailable);
        }
        // The wrapper assumes the counts are equal. Leave space to detect growth and
        // use Steam's actual written count so a concurrent decrease is harmless.
        // SAFETY: Steam returned a valid interface and the client is still live.
        let capacity =
            unsafe { sys::SteamAPI_ISteamUGC_GetNumSubscribedItems(ugc, include_disabled) }
                .saturating_add(1);
        let mut ids = vec![0; capacity as usize];
        // SAFETY: The interface is live and the buffer holds `capacity` writable values.
        let written = unsafe {
            sys::SteamAPI_ISteamUGC_GetSubscribedItems(
                ugc,
                ids.as_mut_ptr(),
                capacity,
                include_disabled,
            )
        } as usize;
        if written >= ids.len() {
            return Err(SteamSessionError::SubscriptionsChanged);
        }
        self.check_account()?;
        ids.truncate(written);
        Ok(ids)
    }

    fn unsubscribe_item(&self, ugc: &UGC, id: u64) -> NativeOutcome {
        let (send, receive) = mpsc::channel();
        let deadline = Instant::now() + CALLBACK_TIMEOUT;
        ugc.unsubscribe_item(PublishedFileId(id), move |result| {
            // A timed out item may deliver its callback after its receiver has been dropped.
            let _ignored = send.send(result);
        });

        loop {
            self.client.run_callbacks();
            match receive.try_recv() {
                Ok(result) => return callback_outcome(result),
                Err(TryRecvError::Disconnected) => {
                    return NativeOutcome::Unconfirmed {
                        detail: "Steam dropped the unsubscribe callback.".to_owned(),
                    };
                },
                Err(TryRecvError::Empty) => {},
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return NativeOutcome::Unconfirmed {
                    detail: format!(
                        "Steam did not confirm the unsubscribe within {} seconds.",
                        CALLBACK_TIMEOUT.as_secs()
                    ),
                };
            }
            thread::sleep(CALLBACK_INTERVAL.min(remaining));
        }
    }
}

fn callback_outcome(result: Result<(), SteamError>) -> NativeOutcome {
    let Err(error) = result else {
        return NativeOutcome::Unsubscribed;
    };
    let detail = format!("Steam unsubscribe result {error:?}: {error}");
    if matches!(
        error,
        SteamError::IOFailure
            | SteamError::Timeout
            | SteamError::NoConnection
            | SteamError::ConnectFailed
            | SteamError::RemoteDisconnect
            | SteamError::ServiceUnavailable
            | SteamError::Pending
            | SteamError::DuplicateRequest
    ) {
        NativeOutcome::Unconfirmed { detail }
    } else {
        NativeOutcome::Failed { detail }
    }
}

#[cfg(test)]
mod tests;
