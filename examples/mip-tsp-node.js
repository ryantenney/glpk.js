/**
 * MIP example: Travelling Salesman Problem with MIP callback (Node.js)
 *
 * Demonstrates the MIP incumbent callback by logging each improving
 * integer feasible solution as the branch-and-bound solver progresses.
 *
 * Usage:
 *   node examples/mip-tsp-node.js        # 15 cities (default)
 *   node examples/mip-tsp-node.js 20     # 20 cities (~1s)
 *   node examples/mip-tsp-node.js 25     # 25 cities (~90s)
 */

import GLPK from '../dist/glpk.js';

const N = parseInt(process.argv[2], 10) || 15;

/**
 * Simple seeded PRNG (mulberry32) for reproducible city coordinates
 */
function mulberry32(seed) {
    return function () {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const rng = mulberry32(42);
const coords = Array.from({ length: N }, () => [rng() * 100, rng() * 100]);
const dist = (a, b) => Math.round(Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2));

const glpk = await GLPK();

// --- Build the TSP model (MTZ formulation) ---

const vars = [];
const subjectTo = [];
const bounds = [];
const binaries = [];
const generals = [];

for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
        if (i === j) continue;
        const name = `x_${i}_${j}`;
        vars.push({ name, coef: dist(coords[i], coords[j]) });
        binaries.push(name);
    }
}

for (let i = 1; i < N; i++) {
    const name = `u_${i}`;
    bounds.push({ name, type: glpk.GLP_DB, lb: 1, ub: N - 1 });
    generals.push(name);
}

for (let i = 0; i < N; i++) {
    const leave = [];
    const enter = [];
    for (let j = 0; j < N; j++) {
        if (i === j) continue;
        leave.push({ name: `x_${i}_${j}`, coef: 1 });
        enter.push({ name: `x_${j}_${i}`, coef: 1 });
    }
    subjectTo.push({
        name: `leave_${i}`,
        vars: leave,
        bnds: { type: glpk.GLP_FX, lb: 1, ub: 1 }
    });
    subjectTo.push({
        name: `enter_${i}`,
        vars: enter,
        bnds: { type: glpk.GLP_FX, lb: 1, ub: 1 }
    });
}

for (let i = 1; i < N; i++) {
    for (let j = 1; j < N; j++) {
        if (i === j) continue;
        subjectTo.push({
            name: `mtz_${i}_${j}`,
            vars: [
                { name: `u_${i}`, coef: 1 },
                { name: `u_${j}`, coef: -1 },
                { name: `x_${i}_${j}`, coef: N }
            ],
            bnds: { type: glpk.GLP_UP, lb: 0, ub: N - 1 }
        });
    }
}

const lp = {
    name: `TSP_${N}`,
    objective: { direction: glpk.GLP_MIN, name: 'tour_length', vars },
    subjectTo,
    bounds,
    binaries,
    generals
};

console.log(`TSP with ${N} cities: ${binaries.length} binary + ${generals.length} integer vars, ${subjectTo.length} constraints`);
console.log('Solving...\n');

// --- Solve with MIP callback ---

const start = Date.now();
let count = 0;

const result = glpk.solve(lp, {
    msglev: glpk.GLP_MSG_OFF,
    cb: {
        call: (res) => {
            count++;
            const elapsed = ((Date.now() - start) / 1000).toFixed(2);
            console.log(
                `  Incumbent #${count}: tour = ${res.z}  gap = ${(res.mipgap * 100).toFixed(1)}%  t = ${elapsed}s`
            );
        }
    }
});

const elapsed = ((Date.now() - start) / 1000).toFixed(2);
console.log(`\nOptimal tour: ${result.result.z}`);
console.log(`Found ${count} incumbent(s) in ${elapsed}s`);
