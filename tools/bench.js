// Deterministic synthetic corpus. Compare to a fair alternative which
// independently selects a start on the same grid at zero compensation.
const A = require("../web/core");
console.log("source,seed,selected_worst_db,same_start_plain_db,best_plain_worst_db,gain,start_frame");
for (const type of ["shore", "hiss", "tone", "drone"])
  for (let seed = 1; seed <= 8; seed++) {
    const sr = 12000,
      L = sr * 8,
      F = sr * 0.8;
    let k = seed;
    const noise = () => {
      k = (Math.imul(k, 1664525) + 1013904223) >>> 0;
      return k / 2147483648 - 1;
    };
    const ch =
      type === "shore"
        ? A.demo(sr, seed)
        : [0, 1].map((c) =>
            Float32Array.from({ length: sr * 14 }, (_, i) => {
              const t = i / sr,
                f = 110 + seed * 0.016;
              const tone = 0.17 * Math.sin(2 * Math.PI * f * t + c * 0.5);
              if (type === "tone") return tone;
              if (type === "hiss") return noise() * 0.13;
              return (
                tone + noise() * 0.05 + 0.12 * Math.sin(2 * Math.PI * 1.5 * f * t + c + Math.sin(2 * t))
              );
            }),
          );
    const r = A.search(ch, { L, F, keep: [sr * 6, sr * 7.9] });
    const row = r.grid[r.best.i],
      o = row.options[r.best.j],
      plain = row.options[1];
    const bestPlain = r.grid.map((p) => p.options[1]).sort((a, b) => a.score - b.score)[0];
    console.log([type, seed, o.worst, plain.worst, bestPlain.worst, o.a, row.s].join(","));
  }
