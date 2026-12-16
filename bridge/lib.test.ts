import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { crc32, decodeFields, encode, fileName, ledger, syncFile } from "./lib.mjs";

const state = {
	routines: [{ id: "setsmith-r1-d1", n: "Upper", ex: ["EIeI8Vf", "EIeI8Vf#2"], s: { EIeI8Vf: 3, "EIeI8Vf#2": 2 }, p: { EIeI8Vf: [{ r: 6, rm: 10 }] }, g: "Upper/Lower" }],
	custom: [{ id: "setsmith-1006DF48", n: "Seated Palms Up Wrist Curl", p: "forearm", e: "Dumbbell", d: "Beginner" }],
};
const AT = new Date("2026-12-16T14:41:08.586Z");

describe("bridge lib", () => {
	it("names files like GymMane's devices do", () => {
		expect(fileName(AT)).toBe("gymmane-auto-setsmith-2026-12-16-144108.zip");
	});

	it("computes standard CRC-32", () => {
		expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
	});

	it("stamps every routine and custom exercise", () => {
		expect(ledger(state, 5)).toEqual({
			v: 1,
			s: { ".routines\u001f#id:setsmith-r1-d1": 5, ".custom\u001f#id:setsmith-1006DF48": 5 },
			g: {},
		});
	});

	it("writes a zip any reader can open, with the state and the ledger", () => {
		const file = syncFile(state, AT);
		expect(file.name).toBe(fileName(AT));
		const files = unzipSync(file.bytes);
		expect(JSON.parse(strFromU8(files["gymmane.json"]))).toEqual(state);
		expect(JSON.parse(strFromU8(files["sync.json"]))).toEqual(ledger(state, AT.getTime()));
	});

	it("round-trips Firestore values, as the app stores the push", () => {
		const doc = encode({ value: { id: "p1", state, delivered: null } }).mapValue.fields;
		expect(decodeFields(doc)).toEqual({ value: { id: "p1", state, delivered: null } });
	});
});
