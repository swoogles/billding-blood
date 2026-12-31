# blood-web's browser runtime, for the blood-web apps (`apps/*`)

From [anomalyco/blood-web](https://github.com/anomalyco/blood-web) at
`6c5bf35a295272aa863b7b6f11ff21ebdbd56eaa` (MIT, `LICENSE`), the commit each `apps/*/client`
locks `pkg/web` to. The runtime and the Blood package must come from the same commit: they share
the `BWOP` wire format. These are the readable sources, not the `.min.js` bundles, so the build
needs no bundler.

| File | SHA-256 (`js/<file>` at that commit) | Here |
| --- | --- | --- |
| `blood-boot.js` | `f192224ef624128052734b35ac41cff0bef251a92820b5874f5d3d6f43a9792f` | unchanged |
| `blood-core.js` | `949a33fc86fee3eee91c9133655086981dee14d918fad5084cc869cc1e5f22e9` | unchanged |
| `blood-net.js` | `b75feb89fe9d69cd1bcd8125952f59a20cb3b9302bdb8d436464a046969daf42` | unchanged |
| `blood-motion.js` | `b4cb918ecf16dac2a6aaaa8d1c877f64074f80cb63029a4e744d6a27f0734ead` | unchanged |
| `blood-host.js` | `5db842365b9648ddb27ad10125ad2cb6be9e983c547b3da68a334f22488ded89` | unchanged |

`blood-core.js` imports each of the other four lazily, when the island first asks: `blood-net.js`
for fetches, timers and routes, `blood-motion.js` for springs, `blood-host.js` for browser hooks
(dialogs, focus, scroll, title, storage, clipboard, downloads, and the rest). The island's
`data-bw-feat` names which to load (`net`, `motion`, `host`), so `blood-boot.js` preloads them
beside the WASM. `blood-host.js` is new in `6c5bf35`; every app's release carries all five, and the
service worker keeps them offline. `blood-motion.js` and `blood-host.js` run only if the island asks
for them.

`blood-boot.js` also gained the `data-bw-boot` attribute (`eager`, `visible`, `idle`, `interact`,
`manual`) for when an island hydrates, and a click/form replay so a press before hydration still
lands in Blood.

To move to another commit: change `rev` in every `apps/*/client/package.blood` and `apps/asked`, copy these five files from
it unchanged, update the table, and run `apps/highlights/tests/runtime_smoke.cjs` and each app's suites.
