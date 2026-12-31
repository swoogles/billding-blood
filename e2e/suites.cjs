// Shared by the browser runner and the registration check in tools/apps.mjs.
// Suites named after an app whose new page has become its main app (tools/switched.mjs) are gone: the canvas client is being
// removed, and apps/<app>/tests/*.cjs carries the app's promises (tools/apps.mjs, "Site and suites" check).
module.exports = [
  'home', 'help',
  'dance_music', 'dance', 'dance_film',
  'dance_film_song', 'dance_google', 'dance_crew', 'discuss', 'at_once',
  'stage', 'stage_play', 'stage_paths', 'stage_names', 'stage_start', 'stage_3d',
  'stage_live', 'stage_coach', 'install', 'traffic', 'highway',
  'physics', 'mcp', 'discuss_making',
  'school_read',
  'alias_domain', 'dance_film_medley', 'mcp_openspaces', 'versions',
  'vault', 'multipart', 'switch', 'vault_clips',
]
