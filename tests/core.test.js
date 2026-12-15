const { test } = require("node:test");
const assert = require("node:assert/strict");
const A = require("../web/core");
const stereo = A.demo(12000);
test("feasible window covers exactly all legal starts", () => {
  for (let a = 1; a < 110; a += 4)
    for (let b = a + 1; b < 115; b += 5) {
      const legal = Array.from({ length: 120 }, (_, s) => s).filter(
        (s) => s + 16 <= a && s + 50 >= b && s + 66 <= 120,
      );
      if (!legal.length) assert.throws(() => A.domain(120, 50, 16, [a, b]));
      else assert.deepEqual(A.domain(120, 50, 16, [a, b]), { first: legal[0], last: legal.at(-1) });
    }
  assert.throws(() => A.domain(160, 65, 34, null));
});
test("direct rendered block powers match quadratic scoring for all curves", () => {
  const L = 60000,
    F = 2117,
    s = 690;
  const { options } = A.profile(stereo, L, F, s, A.ramp(F));
  const get = (c, k, i) => (k < 2 ? c[k][i] : (c[0][i] + c[1][i]) * 0.5);
  for (const o of options) {
    const out = A.render(stereo, { s, F, L, a: o.a });
    for (let k = 0; k < 3; k++)
      for (let j = 0; j < 12; j++) {
        let actual = 0,
          ideal = 0;
        for (let i = Math.ceil((F * j) / 12); i < Math.ceil((F * (j + 1)) / 12); i++) {
          const t = i / (F - 1),
            w = t * t * (3 - 2 * t);
          ideal += (1 - w) * get(stereo, k, s + L + i) ** 2 + w * get(stereo, k, s + i) ** 2 + 1e-7;
          actual += get(out, k, i) ** 2 + 1e-7;
        }
        const diff = 10 * Math.log10(actual / ideal);
        assert.ok(Math.abs(diff - o.db[k][j]) < 1e-5);
      }
  }
});
test("seam wraps across consecutive source samples and preserves every protected frame", () => {
  const L = 96000,
    F = 9600,
    keep = [72000, 94800];
  const r = A.search(stereo, { L, F, keep });
  const { i, j } = r.best,
    row = r.grid[i],
    s = row.s,
    a = row.options[j].a;
  const out = A.render(stereo, { s, L, F, a });
  for (let k = 0; k < 2; k++) {
    assert.equal(out[k].length, L);
    assert.equal(out[k].at(-1), stereo[k][s + L - 1]);
    assert.equal(out[k][0], stereo[k][s + L]);
    assert.equal(out[k][F - 1], stereo[k][s + F - 1]);
    assert.deepEqual(out[k].slice(keep[0] - s, keep[1] - s), stereo[k].slice(...keep));
  }
  assert.ok(row.options[j].worst < row.options[1].worst);
  assert.equal(
    r.best.score,
    Math.min(...r.grid.flatMap((p) => p.options.filter(Boolean).map((x) => x.score))),
  );
});
test("anti-phase cancellation is exposed and clipping candidates disabled", () => {
  const loud = new Float32Array(96).fill(1),
    L = 64,
    F = 32;
  const q = A.search([loud], { L, F });
  assert.equal(q.grid.length, 1);
  assert.equal(q.best.a, 0);
  assert.equal(q.grid[0].options[4], null);
  loud.fill(-1, L);
  const inv = A.search([loud], { L, F });
  assert.ok(inv.grid[0].options[1].worst > 10);
});
test("silence, mono and invalid data", () => {
  const mono = new Float32Array(150);
  const r = A.search([mono], { L: 90, F: 24 });
  assert.equal(r.best.score, 0);
  assert.equal(r.best.a, 0);
  assert.throws(() => A.validate([mono, [1, 2]]));
  assert.throws(() => A.validate([[NaN]]));
  assert.throws(() => A.validate([[1.1]]));
});
test("WAV format, size, frame count and stereo interleaving", () => {
  const b = A.wav(stereo, 12000),
    v = new DataView(b);
  assert.equal(Buffer.from(b).subarray(0, 4).toString(), "RIFF");
  assert.equal(v.getUint32(4, true) + 8, b.byteLength);
  assert.equal(v.getUint16(20, true), 3);
  assert.equal(v.getUint16(22, true), 2);
  assert.equal(v.getUint32(24, true), 12000);
  assert.equal(v.getUint32(44, true), stereo[0].length);
  assert.equal(v.getUint32(52, true) + 56, b.byteLength);
  for (let i = 0; i < stereo[0].length; i++)
    for (let k = 0; k < 2; k++) assert.equal(v.getFloat32(56 + 8 * i + 4 * k, true), stereo[k][i]);
});
