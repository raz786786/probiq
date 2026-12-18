use rand::Rng;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolPlan {
    pub token: String,
    pub id: String,
    pub preview: Vec<String>,
    pub confirm_phrase: String,
    pub blocked_reason: Option<String>,
}

#[derive(Debug, Clone)]
struct StoredPlan {
    id: String,
    params: BTreeMap<String, String>,
    confirm_phrase: String,
    created_at: Instant,
    ttl: Duration,
}

#[derive(Clone, Default)]
pub struct PlanStore {
    plans: Arc<Mutex<HashMap<String, StoredPlan>>>,
}

fn canonical_params(params: &HashMap<String, String>) -> BTreeMap<String, String> {
    params
        .iter()
        .map(|(k, v)| (k.clone(), v.trim().to_string()))
        .collect()
}

fn gen_token() -> String {
    let mut rng = rand::thread_rng();
    let bytes: [u8; 16] = rng.gen();
    hex::encode(bytes)
}

impl PlanStore {
    pub fn create_plan(
        &self,
        id: &str,
        params: &HashMap<String, String>,
        preview: Vec<String>,
        confirm_phrase: String,
        blocked_reason: Option<String>,
    ) -> ToolPlan {
        self.create_plan_with_ttl(
            id,
            params,
            preview,
            confirm_phrase,
            blocked_reason,
            Duration::from_secs(300),
        )
    }

    pub fn create_plan_with_ttl(
        &self,
        id: &str,
        params: &HashMap<String, String>,
        preview: Vec<String>,
        confirm_phrase: String,
        blocked_reason: Option<String>,
        ttl: Duration,
    ) -> ToolPlan {
        let token = if blocked_reason.is_some() {
            String::new()
        } else {
            gen_token()
        };

        if blocked_reason.is_none() {
            let mut map = self.plans.lock().expect("PlanStore lock poisoned");
            map.retain(|_, v| v.created_at.elapsed() < v.ttl);
            map.insert(
                token.clone(),
                StoredPlan {
                    id: id.to_string(),
                    params: canonical_params(params),
                    confirm_phrase: confirm_phrase.clone(),
                    created_at: Instant::now(),
                    ttl,
                },
            );
        }

        ToolPlan {
            token,
            id: id.to_string(),
            preview,
            confirm_phrase,
            blocked_reason,
        }
    }

    pub fn consume(
        &self,
        token: &str,
        id: &str,
        params: &HashMap<String, String>,
        confirm: &str,
    ) -> Result<(), String> {
        if token.trim().is_empty() {
            return Err("Missing preview plan token. Re-preview before applying.".to_string());
        }
        let mut map = self.plans.lock().expect("PlanStore lock poisoned");
        let Some(stored) = map.get(token).cloned() else {
            return Err("Plan token not found or already used. Re-preview the change.".to_string());
        };
        if stored.created_at.elapsed() >= stored.ttl {
            map.remove(token);
            return Err("Preview plan expired (> 5 minutes old). Please preview again.".to_string());
        }
        if stored.id != id {
            return Err("Plan token belongs to a different tool.".to_string());
        }
        if stored.params != canonical_params(params) {
            return Err("Parameters changed after preview. Please preview again.".to_string());
        }
        if confirm != stored.confirm_phrase {
            return Err(format!(
                "Confirmation text mismatch. Must type exact phrase '{}'.",
                stored.confirm_phrase
            ));
        }
        map.remove(token);
        Ok(())
    }
}

pub fn render_confirm_phrase(template: &str, params: &HashMap<String, String>) -> String {
    let mut out = template.to_string();
    for (k, v) in params {
        let placeholder = format!("{{{}}}", k);
        let replacement = if k == "letter" || k == "new_letter" {
            v.trim().trim_end_matches([':', '\\', '/']).to_ascii_uppercase()
        } else {
            v.trim().to_string()
        };
        out = out.replace(&placeholder, &replacement);
    }
    out
}
