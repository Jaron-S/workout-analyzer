// Pure helpers for the Setsmith -> GymMane bridge: no I/O, no dependencies.

const DEVICE = "setsmith";
export const FILE_PREFIX = `gymmane-auto-${DEVICE}-`;
// GymMane's ledger path separator: `.routines` + SEP + `#id:<id>`.
const SEP = "\u001f";

const two = (n) => String(n).padStart(2, "0");

/** GymMane's sync file name for a moment, in UTC: gymmane-auto-setsmith-2026-12-16-144108.zip */
export function fileName(at) {
	const d = `${at.getUTCFullYear()}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}`;
	const t = `${two(at.getUTCHours())}${two(at.getUTCMinutes())}${two(at.getUTCSeconds())}`;
	return `${FILE_PREFIX}${d}-${t}.zip`;
}

/**
 * The ledger GymMane reads from sync.json: every routine and custom exercise in
 * the file stamped `at`, so GymMane takes these over any older copy.
 */
export function ledger(state, at) {
	const s = {};
	for (const r of state.routines ?? []) s[`.routines${SEP}#id:${r.id}`] = at;
	for (const c of state.custom ?? []) s[`.custom${SEP}#id:${c.id}`] = at;
	return { v: 1, s, g: {} };
}

// --- A minimal zip writer (stored, no compression): the files are a few KB. ---

const CRC_TABLE = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();

export function crc32(bytes) {
	let c = 0xffffffff;
	for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

/** files: [{ name, data: Uint8Array }] -> zip bytes. */
export function zip(files, at = new Date()) {
	const dosTime = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1);
	const dosDate = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
	const enc = new TextEncoder();
	const locals = [];
	const centrals = [];
	let offset = 0;
	for (const f of files) {
		const name = enc.encode(f.name);
		const crc = crc32(f.data);
		const local = new DataView(new ArrayBuffer(30));
		local.setUint32(0, 0x04034b50, true);
		local.setUint16(4, 20, true);
		local.setUint16(8, 0, true); // stored
		local.setUint16(10, dosTime, true);
		local.setUint16(12, dosDate, true);
		local.setUint32(14, crc, true);
		local.setUint32(18, f.data.length, true);
		local.setUint32(22, f.data.length, true);
		local.setUint16(26, name.length, true);
		locals.push(new Uint8Array(local.buffer), name, f.data);

		const central = new DataView(new ArrayBuffer(46));
		central.setUint32(0, 0x02014b50, true);
		central.setUint16(4, 20, true);
		central.setUint16(6, 20, true);
		central.setUint16(10, 0, true);
		central.setUint16(12, dosTime, true);
		central.setUint16(14, dosDate, true);
		central.setUint32(16, crc, true);
		central.setUint32(20, f.data.length, true);
		central.setUint32(24, f.data.length, true);
		central.setUint16(28, name.length, true);
		central.setUint32(42, offset, true);
		centrals.push(new Uint8Array(central.buffer), name);
		offset += 30 + name.length + f.data.length;
	}
	const cdSize = centrals.reduce((n, b) => n + b.length, 0);
	const end = new DataView(new ArrayBuffer(22));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, files.length, true);
	end.setUint16(10, files.length, true);
	end.setUint32(12, cdSize, true);
	end.setUint32(16, offset, true);
	const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
	const out = new Uint8Array(parts.reduce((n, b) => n + b.length, 0));
	let at2 = 0;
	for (const p of parts) {
		out.set(p, at2);
		at2 += p.length;
	}
	return out;
}

/** The sync file for a push's state, stamped `at`. */
export function syncFile(state, at = new Date()) {
	const enc = new TextEncoder();
	const bytes = zip(
		[
			{ name: "gymmane.json", data: enc.encode(JSON.stringify(state)) },
			{ name: "sync.json", data: enc.encode(JSON.stringify(ledger(state, at.getTime()))) },
		],
		at
	);
	return { name: fileName(at), bytes };
}

// --- Firestore REST values ---

export function decode(value) {
	if (!value || "nullValue" in value) return null;
	if ("booleanValue" in value) return value.booleanValue;
	if ("integerValue" in value) return Number(value.integerValue);
	if ("doubleValue" in value) return value.doubleValue;
	if ("stringValue" in value) return value.stringValue;
	if ("timestampValue" in value) return value.timestampValue;
	if ("arrayValue" in value) return (value.arrayValue.values ?? []).map(decode);
	if ("mapValue" in value) return decodeFields(value.mapValue.fields ?? {});
	return null;
}

export const decodeFields = (fields) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]));

export function encode(value) {
	if (value === null || value === undefined) return { nullValue: null };
	if (typeof value === "boolean") return { booleanValue: value };
	if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
	if (typeof value === "string") return { stringValue: value };
	if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
	return { mapValue: { fields: Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encode(v)])) } };
}
