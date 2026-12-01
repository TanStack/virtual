---
'@tanstack/virtual-core': patch
---

Read a row's index attribute in a microtask when `measureElement` gets a row that is not attached yet and has no index. Solid calls the ref before its render effects set `data-index`, so the row was skipped with a "Missing attribute" warning and never measured. The warning is still logged when the attribute is missing after that.
