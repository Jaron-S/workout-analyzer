// Builds data/gymmane-exercise-map.json: Hevy exercise ID -> GymMane exercise ID,
// used when pushing a routine to GymMane. Exercises with no entry are sent as
// GymMane custom exercises instead.
//
// Usage: npm run build:gymmane-map [-- --tag v2.9.0] [-- --report]
//
// Reads GymMane's catalogue and aliases from its GitHub repository at a pinned
// tag, matches Hevy titles by name and alias, then applies the hand-checked
// data/gymmane-exercise-map.overrides.json. Only IDs are stored: none of
// GymMane's catalogue text is copied into this repository.

import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const TAG = args.includes("--tag") ? args[args.indexOf("--tag") + 1] : "v2.9.0";
const REPORT = args.includes("--report");
const RAW = `https://raw.githubusercontent.com/InlitX/GymMane/${TAG}/lib/catalog`;

const HEVY_PATH = new URL("../data/hevy-exercises.json", import.meta.url);
const OVERRIDES_PATH = new URL("../data/gymmane-exercise-map.overrides.json", import.meta.url);
const OUT_PATH = new URL("../data/gymmane-exercise-map.json", import.meta.url);

async function fetchText(name) {
	const res = await fetch(`${RAW}/${name}`);
	if (!res.ok) throw new Error(`GitHub ${res.status} for ${name} at ${TAG}`);
	return res.text();
}

const unquote = (s) => s.replace(/\\(.)/g, "$1");

/** { id: name } from exercise_catalog.dart. */
function parseCatalog(dart) {
	const out = {};
	for (const m of dart.matchAll(/id: '([^']+)',\s*name: '((?:[^'\\]|\\.)*)'/g)) out[m[1]] = unquote(m[2]);
	return out;
}

/** { canonical name: [alias, ...] } from exercise_aliases.dart. */
function parseAliases(dart) {
	const out = {};
	for (const m of dart.matchAll(/'((?:[^'\\]|\\.)*)': \[(.*?)\]/gs)) {
		out[unquote(m[1])] = [...m[2].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((a) => unquote(a[1]));
	}
	return out;
}

const norm = (s) =>
	s
		.toLowerCase()
		.replace(/pull[- ]up/g, "pullup")
		.replace(/push[- ]up/g, "pushup")
		.replace(/[^a-z0-9]/g, "");

const [catalogDart, aliasesDart] = await Promise.all([
	fetchText("exercise_catalog.dart"),
	fetchText("exercise_aliases.dart"),
]);
const catalog = parseCatalog(catalogDart);
const aliases = parseAliases(aliasesDart);
if (Object.keys(catalog).length < 100) throw new Error("GymMane catalogue looks wrong: too few exercises parsed.");

const byName = new Map();
for (const [id, name] of Object.entries(catalog)) byName.set(norm(name), id);
for (const [canonical, list] of Object.entries(aliases)) {
	const id = byName.get(norm(canonical));
	if (!id) continue;
	for (const alias of list) if (!byName.has(norm(alias))) byName.set(norm(alias), id);
}

const hevy = JSON.parse(readFileSync(HEVY_PATH, "utf8"));
const overrides = JSON.parse(readFileSync(OVERRIDES_PATH, "utf8")).map;
const hevyIds = new Set(hevy.map((h) => h.id));

const problems = [];
for (const [hevyId, gmId] of Object.entries(overrides)) {
	if (!hevyIds.has(hevyId)) problems.push(`override for unknown Hevy exercise ${hevyId}`);
	if (gmId !== null && !catalog[gmId]) problems.push(`override ${hevyId} -> ${gmId}: not in GymMane ${TAG}`);
}
if (problems.length) {
	console.error(problems.join("\n"));
	process.exit(1);
}

const map = {};
const sources = { name: 0, override: 0, custom: 0 };
for (const h of [...hevy].sort((a, b) => a.id.localeCompare(b.id))) {
	if (h.id in overrides) {
		if (overrides[h.id] === null) sources.custom++;
		else {
			map[h.id] = overrides[h.id];
			sources.override++;
		}
		continue;
	}
	const id = byName.get(norm(h.title));
	if (id) {
		map[h.id] = id;
		sources.name++;
	} else sources.custom++;
}

writeFileSync(OUT_PATH, JSON.stringify({ gymmaneVersion: TAG, map }, null, "\t") + "\n");
console.log(
	`GymMane ${TAG}: ${Object.keys(catalog).length} exercises. Mapped ${Object.keys(map).length}/${hevy.length} Hevy exercises ` +
		`(${sources.name} by name, ${sources.override} hand-checked); ${sources.custom} go as custom exercises.`
);
if (REPORT) {
	for (const h of hevy) {
		const id = map[h.id];
		console.log(`${id ? "  " : "--"} ${h.title.padEnd(44)} ${id ? `${catalog[id]} [${id}]` : ""}`);
	}
}
