// Shared by the browser runner and the registration check in tools/apps.mjs.
// The server's suites, and those of the pages that aren't an app's blood-web one (Home, Physics, Traffic's highway). Each app's own
// are in apps/<app>/tests (tools/apps.mjs checks both).
module.exports = [
  'home', 'at_once', 'install', 'highway',
  'physics', 'mcp', 'discuss_making',
  'school_read',
  'alias_domain', 'mcp_openspaces',
  'multipart', 'bucket_transfer', 'local_media', 'media_transfer', 'vault_clips', 'page_trouble', 'vault_server',
]
