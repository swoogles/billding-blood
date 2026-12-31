// Shared by the browser runner and the registration check in tools/apps.mjs.
// The server's suites, and those of the pages that aren't an app's blood-web one (Home, Physics, Traffic's highway). Each app's own
// are in apps/<app>/tests (tools/apps.mjs checks both).
module.exports = [
  'home', 'at_once', 'install', 'highway',
  'physics', 'mcp', 'discuss_making',
  'school_read',
  'alias_domain', 'mcp_openspaces',
  'multipart', 'vault_clips', 'page_trouble', 'vault_server',
]

// U3 partial build: U21 removes. Suites that open an app's page and read what it draws, so the runner (e2e/affected.cjs) runs each
// only once every app it needs is ported (in workspace.blood's members). The rest are the server's own, and always run.
module.exports.REQUIRES = {
  home: ['lines', 'list', 'school', 'sayings'],
  install: ['lines', 'list'],
  alias_domain: ['list'],
  page_trouble: ['school'],
  highway: ['traffic'],
}
