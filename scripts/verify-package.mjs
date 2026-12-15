#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const allowedFiles = new Set([
  "package.json",
  "bin/intellite.mjs",
  "README.md",
  "LICENSE",
  "package-lock.json",
  "SECURITY.md",
  ".gitignore",
  ".gitattributes",
  ".github/dependabot.yml",
  ".github/workflows/ci.yml",
  ".github/workflows/codeql.yml",
  ".github/workflows/publish.yml"
]);
const requiredPackageFields = [
  "name",
  "version",
  "description",
  "bin",
  "files",
  "license",
  "repository",
  "engines",
  "publishConfig"
];
// Official endpoints the published CLI must default to. At a platform rename,
// change these together with PRODUCTION_BASE_URL / STAGING_BASE_URL in bin/intellite.mjs.
const OFFICIAL_PRODUCTION_BASE_URL = "https://intellite.app";
const OFFICIAL_STAGING_BASE_URL = "https://intellite-staging.intellite.workers.dev";
const forbiddenPatterns = [
  /cfat_[A-Za-z0-9_-]+/g,
  /CLOUDFLARE_API_TOKEN\s*=/g,
  /SESSION_SECRET\s*=/g,
  /TURNSTILE_SECRET_KEY\s*=/g,
  /AUTH_EMAIL_API_TOKEN\s*=/g,
  /BROWSER_RUN_API_TOKEN\s*=/g,
  /INTELLITE_TOKEN\s*=/g,
  new RegExp("INTELLITE_" + "BASIC_AUTH", "g"),
  new RegExp("INTELLITE_" + "API_BASE_URL", "g"),
  new RegExp("m-" + "ohyama", "gi")
];

function fail(message) {
  console.error(`verify-package: ${message}`);
  process.exit(1);
}

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), "utf8"));
}

function walk(dir) {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...walk(fullPath));
    else result.push(fullPath);
  }
  return result;
}

const packageJson = readJson("package.json");
const packageLock = readJson("package-lock.json");

for (const field of requiredPackageFields) {
  if (!(field in packageJson)) fail(`package.json is missing ${field}.`);
}
if (packageJson.private) fail("package.json must not be private when publishing.");
if (packageJson.name !== "intellite") fail("package name must be intellite.");
if (packageJson.bin?.intellite !== "bin/intellite.mjs") fail("bin.intellite must point to bin/intellite.mjs.");
if (packageJson.license !== "SEE LICENSE IN LICENSE") fail("license must reference LICENSE.");
if (packageJson.repository?.url !== "git+https://github.com/Any010/intellite-cli.git") {
  fail("repository.url must match the GitHub repository used for npm trusted publishing.");
}
if (packageJson.publishConfig?.access !== "public") fail("publishConfig.access must be public.");
if (packageLock.version !== packageJson.version || packageLock.packages?.[""]?.version !== packageJson.version) {
  fail("package.json and package-lock.json versions must match.");
}

const files = walk(root).map((file) => path.relative(root, file).replace(/\\/g, "/"));
for (const file of files) {
  if (file.startsWith("scripts/")) continue;
  if (!allowedFiles.has(file)) fail(`unexpected file in CLI package directory: ${file}`);
}

for (const file of [...allowedFiles, "scripts/verify-package.mjs"]) {
  const fullPath = path.join(root, file);
  if (!fs.existsSync(fullPath)) fail(`required file is missing: ${file}`);
  const content = fs.readFileSync(fullPath, "utf8");
  for (const pattern of forbiddenPatterns) {
    pattern.lastIndex = 0;
    if (pattern.test(content)) fail(`forbidden secret-like pattern found in ${file}: ${pattern}`);
  }
}

const cli = fs.readFileSync(path.join(root, "bin/intellite.mjs"), "utf8");
if (!cli.startsWith("#!/usr/bin/env node")) fail("CLI file must start with a node shebang.");
if (!cli.includes(`const PRODUCTION_BASE_URL = "${OFFICIAL_PRODUCTION_BASE_URL}";`)) fail("CLI default base URL must be the official production endpoint.");
if (!cli.includes(`const STAGING_BASE_URL = "${OFFICIAL_STAGING_BASE_URL}";`)) fail("CLI staging environment must point to the official staging endpoint.");
if (!cli.includes("environment.officialBaseUrls.includes(normalized)")) fail("CLI endpoint overrides must be limited to the official endpoint list.");
if (cli.includes("http://127.0.0.1:3200")) fail("CLI must not default to local development URL.");
if (cli.includes("\"cmd\"") || cli.includes("\"/c\", \"start\"")) fail("CLI must not open URLs through cmd start.");
if (cli.includes("process.env." + "INTELLITE_" + "API_BASE_URL")) fail("Public CLI must not support environment-selected API endpoints.");
if (cli.includes("process.env." + "INTELLITE_" + "BASIC_AUTH")) fail("Public CLI must not support Basic Auth gate credentials.");
if (!cli.includes("safeOutputFileName")) fail("CLI must sanitize server-provided output file names.");
if (!cli.includes("storeLocalToken")) fail("CLI must use the local credential storage abstraction.");
if (!cli.includes("windows-dpapi")) fail("CLI must support Windows DPAPI token storage.");
if (!cli.includes("macos-keychain")) fail("CLI must support macOS Keychain token storage.");
if (!cli.includes("linux-secret-service")) fail("CLI must support Linux Secret Service token storage.");
if (!cli.includes("INTELLITE_TOKEN_STORE=secure")) fail("CLI must document strict secure token storage mode.");
if (!cli.includes("INTELLITE_STAGING_TOKEN")) fail("CLI must support staging token override.");
if (!cli.includes("INTELLITE_AGENT_SKILLS_DIRS")) fail("CLI must support syncing additional local agent skill directories.");
if (!cli.includes("INTELLITE_SYNC_CODEX_SKILLS")) fail("CLI must support explicit Codex skill sync control.");
if (!cli.includes("config.staging.json")) fail("CLI must separate staging config from production config.");
if (!cli.includes("skills-staging")) fail("CLI must separate staging skills from production skills.");
if (!cli.includes("agent context")) fail("CLI must expose the current local agent context command.");
if (!cli.includes("app request-production-review")) fail("CLI must expose the production review request command.");
if (!cli.includes("app adopt")) fail("CLI must expose the existing-app adoption command.");
if (!cli.includes("app probe")) fail("CLI must expose the signed runtime probe command.");
if (!cli.includes("app refresh [FILE]")) fail("CLI must expose the project-local guidance refresh command.");
if (!cli.includes("app doctor [FILE]")) fail("CLI must expose the local app doctor command.");
if (!cli.includes("schemaVersion: 2")) fail("CLI app init must scaffold the current manifest schema.");
if (!cli.includes("APP_GUIDANCE_VERSION")) fail("CLI must version project-local app guidance.");
if (!cli.includes("APP_AI_ENTRYPOINT")) fail("CLI must expose one project-local AI implementation entrypoint.");
if (!cli.includes("integration-requirements.json")) fail("CLI must generate a machine-readable integration completion contract.");
if (!cli.includes('Implement ${PLATFORM_NAME} in This Existing App')) fail("CLI must generate the complete existing-app AI implementation runbook.");
if (!cli.includes("storage-and-audit.md")) fail("CLI must generate durable storage, replay, and audit guidance.");
if (!cli.includes("framework-recipes.md")) fail("CLI must generate framework placement guidance.");
if (!cli.includes("manualReviewRequired")) fail("CLI must report production checks that static detection cannot prove.");
if (!cli.includes("doctorNextActions")) fail("CLI doctor must translate failed checks into concrete implementation actions.");
if (!cli.includes("guidance-lock.json")) fail("CLI must track generated guidance hashes.");
if (!cli.includes("Do not install it into global skill directories")) fail("CLI guidance must be project-local, not global skill sync.");
if (!cli.includes("unsafeProxyPathPatternReason")) fail("CLI must mirror server-side proxy regex safety checks.");
if (!cli.includes("project-values:replace-sample-app-id")) fail("CLI doctor must reject unedited app init sample values.");
if (!cli.includes("implementation:proxy-verifier-integrated")) fail("CLI doctor must inspect app-side proxy verification integration.");
if (!cli.includes("implementation:existing-app-role-acl")) fail("CLI doctor must require existing-app role and ACL integration.");
if (!cli.includes("authorizeIntelliteProxyRequest")) fail("CLI must generate stable-ID mapping and existing-app ACL authorization.");
if (!cli.includes("findOrganizationLink") || !cli.includes("findUserLink")) fail("CLI authorization adapter must require stable organization and user mappings.");
if (!cli.includes("authorizeLocalAccess")) fail("CLI authorization adapter must require existing-app authorization.");
if (!cli.includes('relativePath === "intellite/intellite-oauth.mjs"')) fail("CLI doctor must exclude generated OAuth code from implementation evidence.");
if (!cli.includes("revocation_failed")) fail("CLI OAuth adapter must fail closed when revocation fails.");
if (!cli.includes("/api/organization/developer/apps/probe")) fail("CLI probe must use the authoritative server-side runtime probe.");
if (!cli.includes("X-Intellite-Proxy-Algorithm")) fail("CLI guidance must use the external app signature algorithm contract.");
if (!cli.includes("ES256")) fail("CLI must generate ES256 verification guidance for external apps.");
if (!cli.includes("manifest.resources")) fail("CLI manifest validator must support schema v2 resources.");
if (!cli.includes("manifest.actions")) fail("CLI manifest validator must support schema v2 actions.");
if (!cli.includes("manifest.events")) fail("CLI manifest validator must support schema v2 events.");
if (!cli.includes("High-risk actions must require confirm or admin approval")) fail("CLI must reject automatic high-risk app actions.");
if (!cli.includes("APP_TICKET_HEADER_ALLOWLIST")) fail("CLI must preserve only allowed signed app-ticket headers.");
if (cli.includes("\"x-rpa-internal-api-call\"") || cli.includes("\"x-rpa-internal-user-email\"")) fail("CLI must not forward internal service headers from app-call tickets.");
if (cli.includes("command === \"quote\"") || cli.includes("command === \"evidence\"")) fail("Base Intellite CLI must not expose app-specific commands.");
if (cli.includes("quote calculate") || cli.includes("quote create") || cli.includes("evidence create")) fail("Base Intellite CLI help must stay app-neutral.");
if (JSON.stringify(packageJson.keywords ?? []).toLowerCase().includes("quote")) fail("package keywords must stay app-neutral.");

const declaredVersion = cli.match(/const CLI_VERSION = "([^"]+)"/)?.[1] ?? "";
if (declaredVersion !== packageJson.version) fail("CLI_VERSION must match package.json.");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
if (!readme.includes("keeps its current login, sessions, users, tenants, roles, and APIs")) {
  fail("README must preserve the existing app authentication and authorization boundary.");
}
if (!readme.includes("Generated adapter files are excluded from implementation evidence")) {
  fail("README must explain that generated files do not satisfy doctor integration checks.");
}
if (!readme.includes(".intellite/IMPLEMENT_INTELLITE.md") || !readme.includes(".intellite/integration-requirements.json")) {
  fail("README must document the project-local AI handoff files.");
}
if (!readme.includes("do not declare completion before `app doctor` and the staging probe pass")) {
  fail("README must give the AI an explicit production completion gate.");
}

console.log("verify-package: ok");
