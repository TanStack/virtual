---
'@tanstack/lit-virtual': patch
---

Stop a removed host from attaching its scroll and resize observers again. A host that updated after removal, or got new options through `setOptions` while detached, kept reacting to scroll events after it was removed.
