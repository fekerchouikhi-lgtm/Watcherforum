import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache: every page is rendered on demand from PostgreSQL, so
// an R2 bucket is not required. Add r2IncrementalCache here if static caching
// is enabled later.
export default defineCloudflareConfig({});
