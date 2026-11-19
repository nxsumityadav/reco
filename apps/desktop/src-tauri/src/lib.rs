//! Reco desktop shell.
//!
//! Secrets (model API keys, Composio, browser and search provider keys) never live in the web layer.
//! The UI hands a key over once; Rust tests it against the provider, then stores it in the
//! macOS Keychain. Only non-secret metadata (provider, model, last 4 characters) comes back.

use serde::{Deserialize, Serialize};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const SERVICE: &str = "app.reco.desktop";
const INDEX: &str = "providers-index";

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    id: String,
    name: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SavedProvider {
    provider: String,
    label: String,
    base_url: Option<String>,
    model: String,
    last4: String,
    saved_at: u64,
}

#[derive(Serialize, Deserialize)]
struct StoredSecret {
    api_key: String,
    base_url: Option<String>,
}

fn entry(account: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, account).map_err(|e| format!("Keychain unavailable: {e}"))
}

fn read_index() -> Vec<SavedProvider> {
    entry(INDEX)
        .ok()
        .and_then(|e| e.get_password().ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write_index(list: &[SavedProvider]) -> Result<(), String> {
    let json = serde_json::to_string(list).map_err(|e| e.to_string())?;
    entry(INDEX)?.set_password(&json).map_err(|e| format!("Couldn't write to the Keychain: {e}"))
}

fn read_secret(provider: &str) -> Result<StoredSecret, String> {
    let raw = entry(&format!("provider:{provider}"))?
        .get_password()
        .map_err(|_| "No saved key for this provider. Paste one to test it.".to_string())?;
    serde_json::from_str(&raw).map_err(|_| "The saved key is unreadable. Remove it and add it again.".to_string())
}

fn last4(key: &str) -> String {
    let chars: Vec<char> = key.chars().collect();
    chars[chars.len().saturating_sub(4)..].iter().collect()
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn validate_base(raw: &str) -> Result<String, String> {
    let u = url::Url::parse(raw.trim()).map_err(|_| "The base URL isn't a valid URL".to_string())?;
    let local = matches!(u.host_str(), Some("localhost") | Some("127.0.0.1") | Some("[::1]"));
    if !(u.scheme() == "https" || (u.scheme() == "http" && local)) {
        return Err("The base URL must use https (plain http only for localhost)".into());
    }
    if !u.username().is_empty() || u.password().is_some() {
        return Err("Put the key in the API key field, not inside the URL".into());
    }
    Ok(u.as_str().trim_end_matches('/').to_string())
}

fn base_for(provider: &str, custom: Option<&str>) -> Result<String, String> {
    Ok(match provider {
        "anthropic" => "https://api.anthropic.com/v1".into(),
        "openai" => "https://api.openai.com/v1".into(),
        "gemini" => "https://generativelanguage.googleapis.com/v1beta".into(),
        "openrouter" => "https://openrouter.ai/api/v1".into(),
        "deepseek" => "https://api.deepseek.com".into(),
        "mistral" => "https://api.mistral.ai/v1".into(),
        "sarvam" => "https://api.sarvam.ai/v1".into(),
        "opencode" => "https://opencode.ai/inference/openai/v1".into(),
        "custom" => validate_base(custom.ok_or("Add the provider's base URL")?)?,
        _ => return Err("Unknown provider".into()),
    })
}

fn http() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("Reco-desktop/0.1")
        .build()
        .map_err(|e| e.to_string())
}

fn describe(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "The provider didn't answer within 15 seconds".into()
    } else if e.is_connect() {
        "Couldn't connect to the provider. Check the URL and your connection.".into()
    } else {
        "The request to the provider failed".into()
    }
}

fn check_status(status: reqwest::StatusCode) -> Result<(), String> {
    match status.as_u16() {
        200..=299 => Ok(()),
        401 | 403 => Err("The provider rejected this API key".into()),
        404 => Err("No models endpoint at this address. For custom providers, the base URL usually ends in /v1.".into()),
        429 => Err("The provider is rate-limiting this key. Try again in a minute.".into()),
        code => Err(format!("The provider returned HTTP {code}")),
    }
}

async fn fetch_models(provider: &str, base: &str, key: &str) -> Result<Vec<ModelInfo>, String> {
    let client = http()?;

    // Sarvam has no models endpoint: verify the key with a 1-token request,
    // then offer its documented chat models.
    if provider == "sarvam" {
        let res = client
            .post(format!("{base}/chat/completions"))
            .header("api-subscription-key", key)
            .bearer_auth(key)
            .json(&serde_json::json!({
                "model": "sarvam-105b",
                "messages": [{ "role": "user", "content": "ping" }],
                "max_tokens": 1
            }))
            .send()
            .await
            .map_err(describe)?;
        check_status(res.status())?;
        return Ok(vec![
            ModelInfo { id: "sarvam-105b".into(), name: "Sarvam 105B".into() },
            ModelInfo { id: "sarvam-105b-conversations".into(), name: "Sarvam 105B Conversations".into() },
        ]);
    }

    // OpenRouter's model list is public, so check the key separately.
    if provider == "openrouter" {
        let res = client.get(format!("{base}/key")).bearer_auth(key).send().await.map_err(describe)?;
        check_status(res.status())?;
    }

    let req = match provider {
        // OpenCode's catalog lives one level up from its OpenAI-compatible chat API.
        "opencode" => client.get("https://opencode.ai/inference/v1/models").bearer_auth(key),
        "anthropic" => client
            .get(format!("{base}/models?limit=100"))
            .header("x-api-key", key)
            .header("anthropic-version", "2023-06-01"),
        "gemini" => client.get(format!("{base}/models?pageSize=200")).header("x-goog-api-key", key),
        _ => client.get(format!("{base}/models")).bearer_auth(key),
    };
    let res = req.send().await.map_err(describe)?;
    check_status(res.status())?;
    let v: serde_json::Value = res
        .json()
        .await
        .map_err(|_| "The provider answered with something Reco couldn't read".to_string())?;

    let mut out = Vec::new();
    if provider == "gemini" {
        for m in v["models"].as_array().into_iter().flatten() {
            let chat = m["supportedGenerationMethods"]
                .as_array()
                .is_some_and(|a| a.iter().any(|x| x == "generateContent"));
            let id = m["name"].as_str().unwrap_or("").trim_start_matches("models/").to_string();
            if chat && !id.is_empty() {
                let name = m["displayName"].as_str().unwrap_or(&id).to_string();
                out.push(ModelInfo { id, name });
            }
        }
    } else {
        for m in v["data"].as_array().into_iter().flatten() {
            let id = m["id"].as_str().unwrap_or("").to_string();
            if id.is_empty() {
                continue;
            }
            let name = m["display_name"].as_str().or(m["name"].as_str()).unwrap_or(&id).to_string();
            out.push(ModelInfo { id, name });
        }
    }

    if provider == "openai" {
        out.retain(|m| {
            let i = m.id.as_str();
            let family = i.starts_with("gpt-") || i.starts_with("o1") || i.starts_with("o3") || i.starts_with("o4") || i.starts_with("chatgpt");
            let other = ["audio", "realtime", "tts", "transcribe", "image", "search", "embedding"].iter().any(|x| i.contains(x));
            family && !other
        });
    }
    // Anthropic already lists newest first; sort the rest for a stable picker.
    if provider != "anthropic" {
        out.sort_by(|a, b| a.id.cmp(&b.id));
    }
    if out.is_empty() {
        return Err("The key works, but no chat models came back".into());
    }
    Ok(out)
}

fn resolve_key(provider: &str, api_key: Option<String>, base_url: Option<String>) -> Result<(String, Option<String>), String> {
    match api_key.map(|k| k.trim().to_string()).filter(|k| !k.is_empty()) {
        Some(k) => Ok((k, base_url)),
        None => {
            let s = read_secret(provider)?;
            Ok((s.api_key, base_url.or(s.base_url)))
        }
    }
}

/// Test a key and return the models it can use. With no key, re-tests the saved one.
#[tauri::command]
async fn list_models(provider: String, api_key: Option<String>, base_url: Option<String>) -> Result<Vec<ModelInfo>, String> {
    let (key, base_url) = resolve_key(&provider, api_key, base_url)?;
    let base = base_for(&provider, base_url.as_deref())?;
    fetch_models(&provider, &base, &key).await
}

/// Re-verifies the key and model, then stores the key in the Keychain.
#[tauri::command]
async fn save_provider(
    provider: String,
    label: String,
    api_key: Option<String>,
    base_url: Option<String>,
    model: String,
) -> Result<SavedProvider, String> {
    let (key, base_url) = resolve_key(&provider, api_key, base_url)?;
    let base = base_for(&provider, base_url.as_deref())?;
    let models = fetch_models(&provider, &base, &key).await?;
    if !models.iter().any(|m| m.id == model) {
        return Err("That model isn't available for this key".into());
    }

    let stored_base = if provider == "custom" { Some(base) } else { None };
    let secret = serde_json::to_string(&StoredSecret { api_key: key.clone(), base_url: stored_base.clone() })
        .map_err(|e| e.to_string())?;
    entry(&format!("provider:{provider}"))?
        .set_password(&secret)
        .map_err(|e| format!("Couldn't write to the Keychain: {e}"))?;

    let saved = SavedProvider { provider: provider.clone(), label, base_url: stored_base, model, last4: last4(&key), saved_at: now() };
    let mut index = read_index();
    index.retain(|p| p.provider != provider);
    index.push(saved.clone());
    write_index(&index)?;
    Ok(saved)
}

#[tauri::command]
fn list_saved_providers() -> Vec<SavedProvider> {
    read_index()
}

#[tauri::command]
fn delete_provider(provider: String) -> Result<(), String> {
    match entry(&format!("provider:{provider}"))?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => {}
        Err(e) => return Err(format!("Couldn't remove the key: {e}")),
    }
    let mut index = read_index();
    index.retain(|p| p.provider != provider);
    write_index(&index)
}

/// Looks for a local OpenCode install so the UI can offer to connect it. Read-only:
/// checks the usual install locations and never reads OpenCode's own credentials.
#[tauri::command]
fn detect_opencode() -> Option<String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let candidates = [
        format!("{home}/.opencode/bin/opencode"),
        format!("{home}/.local/bin/opencode"),
        format!("{home}/.bun/bin/opencode"),
        "/opt/homebrew/bin/opencode".to_string(),
        "/usr/local/bin/opencode".to_string(),
    ];
    candidates.into_iter().find(|p| std::path::Path::new(p).is_file())
}

/// Models the local OpenCode install can use (`opencode models`), e.g. "opencode/big-pickle".
/// Runs the CLI with a 20 s timeout; returns an empty list if OpenCode isn't installed.
#[tauri::command]
async fn opencode_models() -> Vec<String> {
    let Some(bin) = detect_opencode() else { return vec![] };
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let out = std::process::Command::new(bin)
            .arg("models")
            .current_dir(std::env::temp_dir())
            .stdin(std::process::Stdio::null())
            .output();
        let _ = tx.send(out);
    });
    let out = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(20)))
        .await
        .ok()
        .and_then(|r| r.ok())
        .and_then(|r| r.ok());
    match out {
        Some(o) if o.status.success() => String::from_utf8_lossy(&o.stdout)
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && l.contains('/') && !l.contains(' '))
            .map(String::from)
            .collect(),
        _ => vec![],
    }
}

/// Services whose keys the user can bring. Each one is verified with a real request
/// before it's saved, so a typo or a random string never ends up in the Keychain.
const SERVICES: &[&str] = &["composio", "tinyfish", "firecrawl", "tavily", "exa", "brave", "browserbase", "steel"];

fn service_entry(service: &str) -> Result<keyring::Entry, String> {
    if !SERVICES.contains(&service) {
        return Err("Unknown service".into());
    }
    entry(&format!("service:{service}"))
}

/// A cheap authenticated request per service: 2xx means the key works.
async fn verify_service_key(service: &str, key: &str) -> Result<(), String> {
    let c = http()?;
    let req = match service {
        "composio" => c.get("https://backend.composio.dev/api/v3/auth_configs?limit=1").header("x-api-key", key),
        "tinyfish" => c.get("https://api.search.tinyfish.ai?query=consumer%20helpline").header("X-API-Key", key),
        "firecrawl" => c.get("https://api.firecrawl.dev/v2/team/credit-usage").bearer_auth(key),
        "tavily" => c
            .post("https://api.tavily.com/search")
            .bearer_auth(key)
            .json(&serde_json::json!({ "query": "consumer helpline", "max_results": 1 })),
        "exa" => c
            .post("https://api.exa.ai/search")
            .header("x-api-key", key)
            .json(&serde_json::json!({ "query": "consumer helpline", "numResults": 1 })),
        "brave" => c
            .get("https://api.search.brave.com/res/v1/web/search?q=consumer%20helpline&count=1")
            .header("X-Subscription-Token", key),
        "browserbase" => c.get("https://api.browserbase.com/v1/projects").header("X-BB-API-Key", key),
        "steel" => c.get("https://api.steel.dev/v1/sessions").header("steel-api-key", key),
        _ => return Err("Unknown service".into()),
    };
    let res = req.send().await.map_err(describe)?;
    match res.status().as_u16() {
        200..=299 => Ok(()),
        401 | 403 | 422 => Err("That key didn't work. Check it and try again.".into()),
        429 => Err("The service is rate-limiting this key. Try again in a minute.".into()),
        code => Err(format!("Couldn't verify the key (HTTP {code})")),
    }
}

/// Verifies the key with the service, then stores it in the Keychain. Returns the last 4 characters.
#[tauri::command]
async fn save_service_key(service: String, api_key: String) -> Result<String, String> {
    let key = api_key.trim().to_string();
    if key.len() < 8 || key.chars().any(char::is_whitespace) {
        return Err("That doesn't look like an API key".into());
    }
    service_entry(&service)?;
    verify_service_key(&service, &key).await?;
    service_entry(&service)?.set_password(&key).map_err(|e| format!("Couldn't write to the Keychain: {e}"))?;
    Ok(last4(&key))
}

#[tauri::command]
fn service_key_status(services: Vec<String>) -> std::collections::HashMap<String, String> {
    services
        .into_iter()
        .filter_map(|s| {
            let k = service_entry(&s).ok()?.get_password().ok()?;
            Some((s, last4(&k)))
        })
        .collect()
}

#[tauri::command]
fn delete_service_key(service: String) -> Result<(), String> {
    match service_entry(&service)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Couldn't remove the key: {e}")),
    }
}

// ── Vault: personal fields the model never sees ────────────────────────────

const VAULT_FIELDS: &[&str] = &["email", "phone", "address", "pin_code"];

fn vault_entry(field: &str) -> Result<keyring::Entry, String> {
    if !VAULT_FIELDS.contains(&field) {
        return Err("Unknown field".into());
    }
    entry(&format!("vault:{field}"))
}

#[tauri::command]
fn save_vault_field(field: String, value: String) -> Result<(), String> {
    let v = value.trim();
    if v.is_empty() {
        return match vault_entry(&field)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        };
    }
    vault_entry(&field)?.set_password(v).map_err(|e| format!("Couldn't write to the Keychain: {e}"))
}

/// Which vault fields are filled, with a masked hint (never the value).
#[tauri::command]
fn vault_status() -> std::collections::HashMap<String, String> {
    VAULT_FIELDS
        .iter()
        .filter_map(|f| {
            let v = vault_entry(f).ok()?.get_password().ok()?;
            Some((f.to_string(), format!("••••{}", last4(&v))))
        })
        .collect()
}

// ── Local runner ────────────────────────────────────────────────────────────

struct RunnerProc {
    child: Option<std::process::Child>,
    port: u16,
    token: String,
    error: Option<String>,
}

static RUNNER: std::sync::Mutex<RunnerProc> = std::sync::Mutex::new(RunnerProc { child: None, port: 0, token: String::new(), error: None });

fn random_token() -> String {
    use std::io::Read;
    let mut b = [0u8; 24];
    if std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b)).is_err() {
        let t = now() ^ (std::process::id() as u64);
        b[..8].copy_from_slice(&t.to_le_bytes());
    }
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map(|a| a.port()).unwrap_or(8788)
}

/// GUI apps don't inherit the shell's PATH, so look in the usual places for Node.
fn find_node() -> Option<String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut c: Vec<String> = vec!["/usr/local/bin/node".into(), "/opt/homebrew/bin/node".into(), format!("{home}/.volta/bin/node")];
    if let Ok(rd) = std::fs::read_dir(format!("{home}/.nvm/versions/node")) {
        let mut v: Vec<_> = rd.filter_map(|e| e.ok()).map(|e| e.path().join("bin/node")).collect();
        v.sort();
        c.extend(v.into_iter().rev().map(|p| p.to_string_lossy().to_string()));
    }
    if let Some(p) = c.into_iter().find(|p| std::path::Path::new(p).is_file()) {
        return Some(p);
    }
    let out = std::process::Command::new("/bin/zsh").args(["-lc", "command -v node"]).output().ok()?;
    let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (!p.is_empty()).then_some(p)
}

fn runner_script(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    if let Ok(p) = app.path().resolve("runner.mjs", tauri::path::BaseDirectory::Resource) {
        if p.is_file() {
            return Some(p);
        }
    }
    let dev = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../runner/dist/runner.mjs");
    dev.is_file().then_some(dev)
}

/// Everything the runner needs from the Keychain, as JSON for its environment.
fn secrets_json() -> String {
    let models: Vec<serde_json::Value> = read_index()
        .into_iter()
        .filter_map(|p| {
            let s = read_secret(&p.provider).ok()?;
            Some(serde_json::json!({ "provider": p.provider, "model": p.model, "apiKey": s.api_key, "baseUrl": s.base_url, "label": p.label }))
        })
        .collect();
    let services: serde_json::Map<String, serde_json::Value> = SERVICES
        .iter()
        .filter_map(|s| Some((s.to_string(), serde_json::Value::String(service_entry(s).ok()?.get_password().ok()?))))
        .collect();
    let vault: serde_json::Map<String, serde_json::Value> = VAULT_FIELDS
        .iter()
        .filter_map(|f| Some((f.to_string(), serde_json::Value::String(vault_entry(f).ok()?.get_password().ok()?))))
        .collect();
    serde_json::json!({ "models": models, "services": services, "vault": vault }).to_string()
}

fn start_runner(app: &tauri::AppHandle) {
    use tauri::Manager;
    let mut r = RUNNER.lock().unwrap();
    if let Some(mut c) = r.child.take() {
        let _ = c.kill();
        let _ = c.wait();
    }
    let Some(node) = find_node() else {
        r.error = Some("Node.js isn't installed. Install it from nodejs.org, then reopen Reco.".into());
        return;
    };
    let Some(script) = runner_script(app) else {
        r.error = Some("The Reco runner is missing from this build.".into());
        return;
    };
    let data = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("reco"));
    let _ = std::fs::create_dir_all(&data);
    let port = free_port();
    let token = random_token();
    match std::process::Command::new(node)
        .arg(script)
        .env("RECO_PORT", port.to_string())
        .env("RECO_TOKEN", &token)
        .env("RECO_DATA_DIR", &data)
        .env("RECO_SECRETS", secrets_json())
        .env("RECO_PARENT", "app")
        .stdin(std::process::Stdio::piped()) // the runner exits when this pipe closes (app quit)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
    {
        Ok(child) => {
            *r = RunnerProc { child: Some(child), port, token, error: None };
        }
        Err(e) => r.error = Some(format!("Couldn't start the Reco runner: {e}")),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RunnerInfo {
    url: Option<String>,
    token: Option<String>,
    error: Option<String>,
}

#[tauri::command]
fn runner_info() -> RunnerInfo {
    let r = RUNNER.lock().unwrap();
    if r.child.is_some() {
        RunnerInfo { url: Some(format!("http://127.0.0.1:{}", r.port)), token: Some(r.token.clone()), error: None }
    } else {
        RunnerInfo { url: None, token: None, error: r.error.clone() }
    }
}

/// Where cases, files and memory live, for "Show in Finder".
#[tauri::command]
fn data_dir(app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    app.path().app_data_dir().map(|p| p.to_string_lossy().to_string()).map_err(|e| e.to_string())
}

/// Restart with fresh keys after the user adds or removes one.
#[tauri::command]
fn restart_runner(app: tauri::AppHandle) -> RunnerInfo {
    start_runner(&app);
    runner_info()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            start_runner(app.handle());
            if cfg!(debug_assertions) {
                app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_models,
            save_provider,
            list_saved_providers,
            delete_provider,
            detect_opencode,
            save_vault_field,
            vault_status,
            runner_info,
            data_dir,
            restart_runner,
            opencode_models,
            save_service_key,
            service_key_status,
            delete_service_key
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_url_must_be_https_except_localhost() {
        assert!(validate_base("https://api.together.xyz/v1/").is_ok());
        assert_eq!(validate_base("https://api.together.xyz/v1/").unwrap(), "https://api.together.xyz/v1");
        assert!(validate_base("http://localhost:11434/v1").is_ok());
        assert!(validate_base("http://127.0.0.1:1234/v1").is_ok());
        assert!(validate_base("http://api.example.com/v1").is_err());
        assert!(validate_base("ftp://example.com").is_err());
        assert!(validate_base("not a url").is_err());
    }

    #[test]
    fn keys_in_urls_are_rejected() {
        assert!(validate_base("https://user:sk-secret@api.example.com/v1").is_err());
    }

    #[test]
    fn known_providers_have_fixed_endpoints() {
        assert_eq!(base_for("anthropic", None).unwrap(), "https://api.anthropic.com/v1");
        assert_eq!(base_for("openai", Some("https://evil.example")).unwrap(), "https://api.openai.com/v1");
        assert!(base_for("custom", None).is_err());
        assert!(base_for("nope", None).is_err());
    }

    #[test]
    fn last4_is_safe_for_short_and_unicode_keys() {
        assert_eq!(last4("sk-ant-abcdef1234"), "1234");
        assert_eq!(last4("ab"), "ab");
        assert_eq!(last4("ключ-ключ"), "ключ");
    }

    #[test]
    fn only_allowlisted_services_reach_the_keychain() {
        assert!(service_entry("tavily").is_ok());
        assert!(service_entry("composio").is_ok());
        assert!(service_entry("provider:anthropic").is_err());
        assert!(service_entry("../../etc").is_err());
    }

    /// Hits the real APIs with a fake key. Run with: cargo test -- --ignored
    #[test]
    #[ignore]
    fn live_services_reject_a_fake_key() {
        for s in SERVICES {
            let r = tauri::async_runtime::block_on(verify_service_key(s, "fake-key-0000000000000000"));
            assert!(r.is_err(), "{s} accepted a fake key");
        }
    }

    #[test]
    #[ignore]
    fn live_providers_reject_a_fake_key() {
        for p in ["anthropic", "openai"] {
            let base = base_for(p, None).unwrap();
            let r = tauri::async_runtime::block_on(fetch_models(p, &base, "sk-not-a-real-key-000000"));
            assert_eq!(r.err().as_deref(), Some("The provider rejected this API key"), "{p}");
        }
    }
}
