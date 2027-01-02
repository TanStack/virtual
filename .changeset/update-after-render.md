---
'@tanstack/solid-virtual': patch
'@tanstack/svelte-virtual': patch
---

Fix blank Solid and Svelte lists after older items are prepended to an `anchorTo: 'end'` list that is scrolled to the end, and Svelte lists with `paddingEnd` leaving the end when the last item grows
