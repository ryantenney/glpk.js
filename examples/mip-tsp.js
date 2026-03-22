/**
 * MIP example: Travelling Salesman Problem with MIP callback
 *
 * 15-city TSP using the Miller-Tucker-Zemlin (MTZ) formulation.
 * Demonstrates the MIP incumbent callback by showing each improving
 * integer feasible solution as the branch-and-bound solver progresses.
 *
 * - 210 binary variables (edges), 14 general integer variables (MTZ positions)
 * - ~212 constraints (degree + subtour elimination)
 * - Typically finds 5-8 incumbents before proving optimality
 *
 * @typedef {import('../dist/index.d.ts').GLPK} GLPK
 * @typedef {import('../dist/index.d.ts').LP} LP
 */

import GLPK from '../dist/index.js';

const N = 15;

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

(async () => {
    const glpk = await GLPK();

    const objEl = document.getElementById('objective');
    const gapEl = document.getElementById('gap');
    const incEl = document.getElementById('incumbents');
    const chartEl = document.getElementById('chart');
    const logEl = document.getElementById('log');
    const outEl = document.getElementById('out');

    outEl.textContent = 'Building TSP model...';

    await new Promise((r) => setTimeout(r, 50));

    // --- Build the TSP model ---

    const vars = [];
    const subjectTo = [];
    const bounds = [];
    const binaries = [];
    const generals = [];

    // x[i][j] binary: 1 if edge i->j is in the tour
    for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
            if (i === j) continue;
            const name = `x_${i}_${j}`;
            vars.push({ name, coef: dist(coords[i], coords[j]) });
            binaries.push(name);
        }
    }

    // u[i] general integer: position of city i in the tour (MTZ)
    for (let i = 1; i < N; i++) {
        const name = `u_${i}`;
        bounds.push({ name, type: glpk.GLP_DB, lb: 1, ub: N - 1 });
        generals.push(name);
    }

    // Each city is left exactly once
    for (let i = 0; i < N; i++) {
        const cv = [];
        for (let j = 0; j < N; j++) {
            if (i === j) continue;
            cv.push({ name: `x_${i}_${j}`, coef: 1 });
        }
        subjectTo.push({
            name: `leave_${i}`,
            vars: cv,
            bnds: { type: glpk.GLP_FX, lb: 1, ub: 1 }
        });
    }

    // Each city is entered exactly once
    for (let j = 0; j < N; j++) {
        const cv = [];
        for (let i = 0; i < N; i++) {
            if (i === j) continue;
            cv.push({ name: `x_${i}_${j}`, coef: 1 });
        }
        subjectTo.push({
            name: `enter_${j}`,
            vars: cv,
            bnds: { type: glpk.GLP_FX, lb: 1, ub: 1 }
        });
    }

    // MTZ subtour elimination: u[i] - u[j] + N * x[i][j] <= N - 1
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

    /** @type {LP} */
    const lp = {
        name: `TSP_${N}`,
        objective: { direction: glpk.GLP_MIN, name: 'tour_length', vars },
        subjectTo,
        bounds,
        binaries,
        generals
    };

    // --- Solve with MIP callback ---

    outEl.textContent = `Solving ${N}-city TSP...`;

    let count = 0;
    let maxZ = 0;

    const result = await glpk.solve(lp, {
        msglev: glpk.GLP_MSG_OFF,
        cb: {
            call: (res) => {
                count++;
                if (res.z > maxZ) maxZ = res.z;
                incEl.textContent = count;
                objEl.textContent = res.z;
                gapEl.textContent = (res.mipgap * 100).toFixed(1) + '%';

                // Add bar to chart (scaled relative to first incumbent)
                const bar = document.createElement('div');
                bar.className = 'bar';
                bar.style.height = Math.max(1, (res.z / maxZ) * 195) + 'px';
                chartEl.appendChild(bar);

                // Add row to log table
                const row = logEl.insertRow();
                row.insertCell().textContent = count;
                row.insertCell().textContent = res.z;
                row.insertCell().textContent = (res.mipgap * 100).toFixed(1) + '%';
            }
        }
    });

    gapEl.textContent = '0%';
    outEl.textContent = `Optimal tour: ${result.result.z} (${count} incumbent${count !== 1 ? 's' : ''} found)`;

    glpk.terminate();
})();
