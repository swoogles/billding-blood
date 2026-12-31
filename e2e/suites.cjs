// Shared by the browser runner and the registration check in tools/apps.mjs.
// Suites named after an app whose new page has become its main app (tools/switched.mjs) are gone: the canvas client is being
// removed, and apps/<app>/tests/*.cjs carries the app's promises (tools/apps.mjs, "Site and suites" check).
module.exports = [
  'home', 'at_once', 'install', 'highway',
  'physics', 'mcp', 'discuss_making',
  'school_read',
  'alias_domain', 'mcp_openspaces',
  'multipart', 'vault_clips',
]
