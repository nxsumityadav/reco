//! Live dictation with Apple's Speech framework (the engine behind macOS dictation).
//! Audio from the mic goes to the recognizer, on this Mac when it supports on-device
//! recognition. The app gets "dictation" events with the text so far and a mic level for
//! the waveform. Nothing is recorded or stored.

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::AllocAnyThread;
use objc2_avf_audio::{AVAudioEngine, AVAudioPCMBuffer, AVAudioTime};
use objc2_foundation::{NSError, NSLocale, NSString};
use objc2_speech::{
    SFSpeechAudioBufferRecognitionRequest, SFSpeechRecognitionResult, SFSpeechRecognitionTask, SFSpeechRecognizer,
    SFSpeechRecognizerAuthorizationStatus,
};
use serde::Serialize;
use std::cell::RefCell;
use std::ptr::NonNull;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Update {
    /// Everything heard in this session so far.
    text: Option<String>,
    /// True once the recognizer has settled on the final text.
    done: bool,
    /// Mic level, 0 to 1, for the waveform.
    level: Option<f32>,
    error: Option<String>,
}

fn emit(app: &AppHandle, u: Update) {
    let _ = app.emit("dictation", u);
}

struct Session {
    engine: Retained<AVAudioEngine>,
    request: Retained<SFSpeechAudioBufferRecognitionRequest>,
    task: Retained<SFSpeechRecognitionTask>,
    _recognizer: Retained<SFSpeechRecognizer>,
}

thread_local! {
    static ACTIVE: RefCell<Option<Session>> = const { RefCell::new(None) };
    // A stopped session waits here until its final result arrives.
    static FINISHING: RefCell<Option<Session>> = const { RefCell::new(None) };
}

fn ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Must run on the main thread. Asks for permission the first time.
pub fn start(app: AppHandle, locale: Option<String>) -> Result<(), String> {
    stop(true);
    match unsafe { SFSpeechRecognizer::authorizationStatus() } {
        SFSpeechRecognizerAuthorizationStatus::Authorized => {}
        SFSpeechRecognizerAuthorizationStatus::NotDetermined => {
            let app2 = app.clone();
            let handler = RcBlock::new(move |status: SFSpeechRecognizerAuthorizationStatus| {
                let app3 = app2.clone();
                let locale = locale.clone();
                if status == SFSpeechRecognizerAuthorizationStatus::Authorized {
                    let _ = app2.run_on_main_thread(move || {
                        if let Err(e) = start(app3.clone(), locale) {
                            emit(&app3, Update { text: None, done: true, level: None, error: Some(e) });
                        }
                    });
                } else {
                    emit(&app2, Update { text: None, done: true, level: None, error: Some(denied()) });
                }
            });
            unsafe { SFSpeechRecognizer::requestAuthorization(&handler) };
            return Ok(());
        }
        _ => return Err(denied()),
    }

    let recognizer = unsafe {
        match locale.as_deref() {
            Some(id) => {
                let loc = NSLocale::initWithLocaleIdentifier(NSLocale::alloc(), &NSString::from_str(id));
                SFSpeechRecognizer::initWithLocale(SFSpeechRecognizer::alloc(), &loc)
            }
            None => Some(SFSpeechRecognizer::new()),
        }
    }
    .ok_or("Dictation doesn't support this language yet.")?;
    if !unsafe { recognizer.isAvailable() } {
        return Err("Dictation isn't available right now. Check your internet connection or try again.".into());
    }

    let request = unsafe { SFSpeechAudioBufferRecognitionRequest::new() };
    unsafe {
        request.setShouldReportPartialResults(true);
        request.setAddsPunctuation(true);
        if recognizer.supportsOnDeviceRecognition() {
            request.setRequiresOnDeviceRecognition(true);
        }
    }

    let engine = unsafe { AVAudioEngine::new() };
    let input = unsafe { engine.inputNode() };
    let format = unsafe { input.outputFormatForBus(0) };

    // Mic audio → recognizer, plus a level for the waveform about 12 times a second.
    let req = request.clone();
    let app_level = app.clone();
    let last = Arc::new(AtomicU64::new(0));
    let tap = RcBlock::new(move |buf: NonNull<AVAudioPCMBuffer>, _when: NonNull<AVAudioTime>| unsafe {
        let buf = buf.as_ref();
        req.appendAudioPCMBuffer(buf);
        let now = ms();
        if now - last.load(Ordering::Relaxed) < 80 {
            return;
        }
        last.store(now, Ordering::Relaxed);
        let n = buf.frameLength() as usize;
        let data = buf.floatChannelData();
        if n == 0 || data.is_null() {
            return;
        }
        let samples = std::slice::from_raw_parts((*data).as_ptr(), n);
        let rms = (samples.iter().map(|s| s * s).sum::<f32>() / n as f32).sqrt();
        let level = (rms * 12.0).min(1.0);
        emit(&app_level, Update { text: None, done: false, level: Some(level), error: None });
    });
    unsafe {
        input.installTapOnBus_bufferSize_format_block(0, 1024, Some(&format), RcBlock::as_ptr(&tap));
        engine.prepare();
    }
    if let Err(e) = unsafe { engine.startAndReturnError() } {
        unsafe { input.removeTapOnBus(0) };
        return Err(format!(
            "Reco can't use the microphone ({}). Allow it in System Settings → Privacy & Security → Microphone.",
            e.localizedDescription()
        ));
    }

    let app_text = app.clone();
    let handler = RcBlock::new(move |result: *mut SFSpeechRecognitionResult, error: *mut NSError| unsafe {
        if let Some(r) = result.as_ref() {
            let text = r.bestTranscription().formattedString().to_string();
            let done = r.isFinal();
            emit(&app_text, Update { text: Some(text), done, level: None, error: None });
            if done {
                let _ = app_text.run_on_main_thread(|| FINISHING.with(|f| f.borrow_mut().take()).map(|_| ()).unwrap_or(()));
            }
        } else if let Some(e) = error.as_ref() {
            // Stopping before any speech ends with an error; treat it as a quiet finish.
            let msg = e.localizedDescription().to_string();
            let quiet = msg.to_lowercase().contains("no speech") || msg.to_lowercase().contains("cancel");
            emit(&app_text, Update { text: None, done: true, level: None, error: if quiet { None } else { Some(msg) } });
        }
    });
    let task = unsafe { recognizer.recognitionTaskWithRequest_resultHandler(&request, &handler) };

    ACTIVE.with(|a| *a.borrow_mut() = Some(Session { engine, request, task, _recognizer: recognizer }));
    Ok(())
}

/// Stop listening. `cancel` drops the text; otherwise the final text arrives as a done event.
pub fn stop(cancel: bool) {
    let Some(s) = ACTIVE.with(|a| a.borrow_mut().take()) else { return };
    unsafe {
        s.engine.stop();
        s.engine.inputNode().removeTapOnBus(0);
        s.request.endAudio();
        if cancel {
            s.task.cancel();
        } else {
            s.task.finish();
        }
    }
    if !cancel {
        FINISHING.with(|f| *f.borrow_mut() = Some(s));
    }
}

fn denied() -> String {
    "Dictation is off for Reco. Allow Speech Recognition in System Settings → Privacy & Security.".into()
}
