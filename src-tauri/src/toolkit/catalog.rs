use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Debug, Clone, Deserialize)]
pub struct CatalogParam {
    pub key: String,
    pub label: String,
    #[serde(rename = "type")]
    pub param_type: String,
    pub required: bool,
    #[serde(default)]
    pub choices: Option<Vec<String>>,
    #[serde(default)]
    pub default: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[allow(dead_code)]
pub struct CatalogSection {
    pub id: String,
    pub title: String,
}

#[derive(Debug, Clone, Deserialize)]
#[allow(dead_code)]
pub struct CatalogModule {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub summary: String,
    pub sections: Vec<CatalogSection>,
}

#[derive(Debug, Clone, Deserialize)]
#[allow(dead_code)]
pub struct CatalogTool {
    pub id: String,
    pub module: String,
    pub section: String,
    pub name: String,
    pub plain: String,
    pub technical: String,
    pub effect: String,
    pub os: Vec<String>,
    pub admin: bool,
    pub est_seconds: u64,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub params: Vec<CatalogParam>,
    #[serde(default)]
    pub confirm_template: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[allow(dead_code)]
pub struct Catalog {
    pub version: u32,
    pub modules: Vec<CatalogModule>,
    pub tools: Vec<CatalogTool>,
}

static CATALOG_JSON: &str = include_str!("../../../src/data/toolkit/catalog.json");
static PARSED_CATALOG: OnceLock<Catalog> = OnceLock::new();

pub fn get_catalog() -> &'static Catalog {
    PARSED_CATALOG.get_or_init(|| {
        serde_json::from_str::<Catalog>(CATALOG_JSON)
            .expect("Embedded src/data/toolkit/catalog.json must be valid JSON")
    })
}

pub fn get_tool(id: &str) -> Option<&'static CatalogTool> {
    get_catalog().tools.iter().find(|t| t.id == id)
}

pub fn current_os_name() -> &'static str {
    std::env::consts::OS
}

pub fn tool_supports_current_os(tool: &CatalogTool) -> bool {
    let os = current_os_name();
    tool.os.iter().any(|o| o.eq_ignore_ascii_case(os))
}
