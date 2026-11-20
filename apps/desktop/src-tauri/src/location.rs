//! "Use my location": one reading from macOS Location Services, plus the PIN code for it from
//! Apple's own geocoder. The coordinates go back to the UI, which picks the nearest city from a
//! bundled list; the PIN fills the profile's PIN code. Nothing else is sent and nothing is stored.

use objc2::rc::Retained;
use objc2::runtime::ProtocolObject;
use objc2::{define_class, msg_send, DefinedClass, MainThreadMarker, MainThreadOnly};
use block2::RcBlock;
use objc2_core_location::{kCLLocationAccuracyHundredMeters, CLAuthorizationStatus, CLGeocoder, CLLocation, CLLocationManager, CLLocationManagerDelegate, CLPlacemark};
use objc2_foundation::{NSArray, NSError, NSObject, NSObjectProtocol};
use std::cell::RefCell;
use std::sync::mpsc::Sender;
use std::sync::Mutex;

/// Latitude, longitude and the PIN code there (when Apple's geocoder knows it).
pub type Reply = Result<(f64, f64, Option<String>), String>;

pub struct Ivars {
    tx: Mutex<Option<Sender<Reply>>>,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "RecoLocationDelegate"]
    #[ivars = Ivars]
    pub struct Delegate;

    unsafe impl NSObjectProtocol for Delegate {}

    unsafe impl CLLocationManagerDelegate for Delegate {
        #[unsafe(method(locationManager:didUpdateLocations:))]
        fn did_update(&self, _manager: &CLLocationManager, locations: &NSArray<CLLocation>) {
            let Some(loc) = locations.lastObject() else { return };
            let c = unsafe { loc.coordinate() };
            let (lat, lon) = (c.latitude, c.longitude);
            let Some(tx) = self.ivars().tx.lock().unwrap().take() else { return };
            // The PIN code for this spot. If the geocoder fails (offline), the city still fills.
            let tx = Mutex::new(Some(tx));
            let done = RcBlock::new(move |marks: *mut NSArray<CLPlacemark>, _err: *mut NSError| {
                let pin = unsafe { marks.as_ref() }
                    .and_then(|a| a.firstObject())
                    .and_then(|p| unsafe { p.postalCode() })
                    .map(|s| s.to_string())
                    .filter(|s| s.chars().all(|c| c.is_ascii_digit()) && s.len() == 6);
                if let Some(tx) = tx.lock().unwrap().take() {
                    let _ = tx.send(Ok((lat, lon, pin)));
                }
            });
            let geocoder = unsafe { CLGeocoder::new() };
            unsafe { geocoder.reverseGeocodeLocation_completionHandler(&loc, RcBlock::as_ptr(&done)) };
            GEOCODER.with(|g| *g.borrow_mut() = Some(geocoder));
        }

        #[unsafe(method(locationManager:didFailWithError:))]
        fn did_fail(&self, _manager: &CLLocationManager, error: &NSError) {
            self.send(Err(error.localizedDescription().to_string()));
        }

        #[unsafe(method(locationManagerDidChangeAuthorization:))]
        fn did_change(&self, manager: &CLLocationManager) {
            match unsafe { manager.authorizationStatus() } {
                CLAuthorizationStatus::AuthorizedAlways | CLAuthorizationStatus::AuthorizedWhenInUse => unsafe { manager.requestLocation() },
                CLAuthorizationStatus::Denied | CLAuthorizationStatus::Restricted => {
                    self.send(Err("Location is off for Reco. Turn it on in System Settings → Privacy & Security → Location Services, or pick your city.".into()))
                }
                _ => {}
            }
        }
    }
);

impl Delegate {
    fn new(mtm: MainThreadMarker, tx: Sender<Reply>) -> Retained<Self> {
        let this = Self::alloc(mtm).set_ivars(Ivars { tx: Mutex::new(Some(tx)) });
        unsafe { msg_send![super(this), init] }
    }

    /// Answer once; later callbacks are ignored.
    fn send(&self, r: Reply) {
        if let Some(tx) = self.ivars().tx.lock().unwrap().take() {
            let _ = tx.send(r);
        }
    }
}

thread_local! {
    // Keeps the geocoder alive until it answers.
    static GEOCODER: RefCell<Option<Retained<CLGeocoder>>> = const { RefCell::new(None) };
    // Keeps the manager and its delegate alive until the next request.
    static ACTIVE: RefCell<Option<(Retained<CLLocationManager>, Retained<Delegate>)>> = const { RefCell::new(None) };
}

/// Must run on the main thread.
pub fn start(tx: Sender<Reply>) {
    let Some(mtm) = MainThreadMarker::new() else {
        let _ = tx.send(Err("Location must start on the main thread".into()));
        return;
    };
    if !unsafe { CLLocationManager::locationServicesEnabled_class() } {
        let _ = tx.send(Err("Location Services is off on this Mac. Pick your state and city instead.".into()));
        return;
    }
    let delegate = Delegate::new(mtm, tx);
    let manager = unsafe { CLLocationManager::new() };
    unsafe {
        manager.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
        // Close enough to tell PIN codes apart, which are a few km across in cities.
        manager.setDesiredAccuracy(kCLLocationAccuracyHundredMeters);
        match manager.authorizationStatus() {
            CLAuthorizationStatus::NotDetermined => manager.requestWhenInUseAuthorization(),
            // Already decided: didChangeAuthorization fires on setDelegate and handles it.
            _ => {}
        }
    }
    ACTIVE.with(|a| *a.borrow_mut() = Some((manager, delegate)));
}
