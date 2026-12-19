---
'@tanstack/svelte-virtual': patch
---

Keep `setOptions` from restarting scroll and resize observers after the last Svelte store subscriber unsubscribes. The next subscription uses the updated options.
