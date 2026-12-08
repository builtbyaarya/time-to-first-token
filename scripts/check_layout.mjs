// Fails (exit 1) if any two footprints on the site plan intersect, in any combination of choices.
import { siteLayout, checkLayout, allConfigs } from "../js/layout.js";
let bad = 0, n = 0;
for (const cfg of allConfigs()) { n++; const f = checkLayout(siteLayout(cfg)); if (f.length) { bad++; console.log(JSON.stringify(cfg), f.slice(0, 6)); } }
console.log(`${n} site plans checked, ${bad} with overlaps`);
process.exit(bad ? 1 : 0);
