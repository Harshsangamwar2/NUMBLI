import type { Difficulty, QuestionFormat, QuestionPayload, SubjectSlug, VerifiedQuestion } from './types.js';
import { DIFFICULTY_XP } from './constants.js';

// Deterministic Mulberry32 PRNG so server & client derive identical verified questions from a question ID!
function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffle<T>(rng: () => number, arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeMcqOptions(rng: () => number, correct: string, distractors: string[]) {
  const unique = Array.from(new Set([correct, ...distractors.filter((d) => d !== correct)])).slice(0, 4);
  const shuffled = shuffle(rng, unique);
  const keys = ['a', 'b', 'c', 'd'];
  const options = shuffled.map((text, idx) => ({ id: keys[idx], text }));
  const correctOptionId = options.find((o) => o.text === correct)!.id;
  return { options, correctOptionId };
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    [x, y] = [y, x % y];
  }
  return x || 1;
}

interface ConceptItem {
  topic: string;
  diff: Difficulty;
  prompt: string;
  correct: string;
  distractors: string[];
  explanation: string;
  tf?: boolean;
  tfStatement?: string;
}

// Verified static concepts (paired with procedural generators below for infinite verified scaling)
const PHYSICS_CONCEPTS: ConceptItem[] = [
  { topic: 'Mechanics', diff: 'easy', prompt: 'What is the SI unit of force?', correct: 'Newton (N)', distractors: ['Joule (J)', 'Watt (W)', 'Pascal (Pa)'], explanation: 'Force = mass × acceleration (kg·m/s²), defined as the Newton (N).' },
  { topic: 'Electricity', diff: 'easy', prompt: 'According to Ohm’s Law, voltage V equals:', correct: 'I × R', distractors: ['I / R', 'R / I', 'I² × R'], explanation: 'Ohm’s Law states V = IR, where I is current (A) and R is resistance (Ω).' },
  { topic: 'Optics', diff: 'easy', prompt: 'Which lens corrects myopia (nearsightedness)?', correct: 'Concave (diverging) lens', distractors: ['Convex (converging) lens', 'Cylindrical lens', 'Plano mirror'], explanation: 'A concave lens diverges incoming rays so the image focuses back onto the retina.' },
  { topic: 'Thermodynamics', diff: 'easy', prompt: 'The Zeroth Law of Thermodynamics defines which property?', correct: 'Temperature', distractors: ['Entropy', 'Internal energy', 'Pressure'], explanation: 'Thermal equilibrium is transitive, which establishes a consistent temperature scale.' },
  { topic: 'Electricity', diff: 'medium', prompt: 'Two resistors of 6 Ω and 3 Ω are connected in parallel. What is the equivalent resistance?', correct: '2 Ω', distractors: ['9 Ω', '4.5 Ω', '1.5 Ω'], explanation: '1/Req = 1/6 + 1/3 = 1/2, so Req = 2 Ω.' },
  { topic: 'Mechanics', diff: 'medium', prompt: 'An object moves in a circle of radius r at constant speed v. What is the direction of its acceleration?', correct: 'Toward the center', distractors: ['Tangent to the circle', 'Away from the center', 'Zero acceleration'], explanation: 'Uniform circular motion has centripetal acceleration a = v²/r directed radially inward.' },
  { topic: 'Optics', diff: 'medium', prompt: 'Total internal reflection occurs when light travels from:', correct: 'Denser to rarer medium above critical angle', distractors: ['Rarer to denser medium at any angle', 'Denser to rarer medium below critical angle', 'Vacuum into glass'], explanation: 'TIR requires n1 > n2 and angle of incidence θi > θc = arcsin(n2/n1).' },
  { topic: 'Thermodynamics', diff: 'hard', prompt: 'What is the maximum possible efficiency of a Carnot engine operating between 600 K and 300 K?', correct: '50%', distractors: ['25%', '66.7%', '100%'], explanation: 'Carnot efficiency η = 1 − T_cold / T_hot = 1 − 300/600 = 0.50 (50%).' },
  { topic: 'Mechanics', diff: 'hard', prompt: 'If kinetic energy doubles for a constant mass, its linear momentum scales by:', correct: '√2', distractors: ['2', '4', '1/√2'], explanation: 'Since KE = p²/(2m), p = √(2m·KE). Doubling KE multiplies p by √2.' },
  { topic: 'Electricity', diff: 'hard', prompt: 'Inside a hollow charged conducting sphere in electrostatic equilibrium, the electric field is:', correct: 'Zero everywhere inside', distractors: ['Constant and non-zero', 'Proportional to r', 'Inversely proportional to r²'], explanation: 'By Gauss’s Law, enclosed charge inside the conductor cavity is zero, so E = 0.' },
  { topic: 'Formulas', diff: 'medium', prompt: 'Which formula gives gravitational potential energy near Earth’s surface?', correct: 'mgh', distractors: ['½mv²', 'mv', 'F/A'], explanation: 'Potential energy relative to a reference height h is U = mgh.' },
  { topic: 'Reasoning', diff: 'hard', prompt: 'True or false: Doubling the frequency of a photon doubles its energy.', correct: 'True', distractors: ['False'], explanation: 'Photon energy E = h·f is directly proportional to frequency f.', tf: true },
];

const CS_CONCEPTS: ConceptItem[] = [
  { topic: 'DSA', diff: 'easy', prompt: 'What is the worst-case time complexity of binary search on a sorted array of n elements?', correct: 'O(log n)', distractors: ['O(n)', 'O(n log n)', 'O(1)'], explanation: 'Binary search halves the search interval on every comparison, yielding O(log₂ n).' },
  { topic: 'DSA', diff: 'easy', prompt: 'Which data structure follows the FIFO (First In, First Out) principle?', correct: 'Queue', distractors: ['Stack', 'Heap', 'Binary Search Tree'], explanation: 'A queue dequeues elements in the exact order they were enqueued.' },
  { topic: 'Operating Systems', diff: 'easy', prompt: 'Which OS component selects which ready process runs next on the CPU?', correct: 'Scheduler', distractors: ['Linker', 'Assembler', 'Bootloader'], explanation: 'The CPU scheduler decides process execution order using policies like Round Robin or MLFQ.' },
  { topic: 'DBMS', diff: 'easy', prompt: 'In SQL, which clause filters grouped aggregate results?', correct: 'HAVING', distractors: ['WHERE', 'ORDER BY', 'DISTINCT'], explanation: 'WHERE filters rows before aggregation; HAVING filters groups after GROUP BY.' },
  { topic: 'Networks', diff: 'easy', prompt: 'Which protocol guarantees reliable, ordered byte-stream delivery?', correct: 'TCP', distractors: ['UDP', 'ICMP', 'ARP'], explanation: 'TCP uses sequence numbers, ACKs, and retransmission to guarantee ordered reliable delivery.' },
  { topic: 'DSA', diff: 'medium', prompt: 'What is the average-case time complexity of hash table lookup?', correct: 'O(1)', distractors: ['O(log n)', 'O(n)', 'O(n²)'], explanation: 'With a good hash function and low load factor, bucket lookup runs in constant time on average.' },
  { topic: 'Operating Systems', diff: 'medium', prompt: 'Which condition is NOT one of Coffman’s four necessary conditions for deadlock?', correct: 'Preemption', distractors: ['Mutual Exclusion', 'Hold and Wait', 'Circular Wait'], explanation: 'Deadlock requires NO preemption alongside Mutual Exclusion, Hold & Wait, and Circular Wait.' },
  { topic: 'DBMS', diff: 'medium', prompt: 'In ACID properties, what does the "I" stand for?', correct: 'Isolation', distractors: ['Integrity', 'Indexing', 'Immutability'], explanation: 'Isolation ensures concurrent transactions do not interfere with one another.' },
  { topic: 'Networks', diff: 'medium', prompt: 'At which OSI layer does an IP router primarily operate?', correct: 'Layer 3 (Network)', distractors: ['Layer 2 (Data Link)', 'Layer 4 (Transport)', 'Layer 7 (Application)'], explanation: 'Routers inspect IP addresses and forward packets at the Network layer (Layer 3).' },
  { topic: 'DSA', diff: 'hard', prompt: 'Which algorithm finds shortest paths in a graph with negative edge weights (no negative cycles)?', correct: 'Bellman-Ford', distractors: ['Dijkstra', 'Prim', 'Kruskal'], explanation: 'Bellman-Ford relaxes all edges V−1 times and handles negative weights safely (and detects negative cycles).' },
  { topic: 'Operating Systems', diff: 'hard', prompt: 'What happens during Thrashing in a virtual memory system?', correct: 'CPU spends more time paging than executing', distractors: ['Cache hit rate reaches 100%', 'Processes never block on I/O', 'TLB size doubles automatically'], explanation: 'When the working set exceeds RAM, excessive page faults stall progress.' },
  { topic: 'DBMS', diff: 'hard', prompt: 'Which normal form eliminates transitive dependencies of non-key attributes?', correct: '3NF', distractors: ['1NF', '2NF', 'UNF'], explanation: 'Third Normal Form (3NF) removes transitive functional dependencies on candidate keys.' },
];

const PROGRAMMING_CONCEPTS: ConceptItem[] = [
  { topic: 'Python', diff: 'easy', prompt: 'What is the output of `len([1, 2, [3, 4]])` in Python?', correct: '3', distractors: ['4', '2', '5'], explanation: 'The inner list `[3, 4]` counts as a single element, so the outer list has length 3.' },
  { topic: 'C', diff: 'easy', prompt: 'Which operator gets the memory address of a variable in C?', correct: '&', distractors: ['*', '->', '%'], explanation: 'The unary `&` (address-of) operator yields a pointer to the variable.' },
  { topic: 'Java', diff: 'easy', prompt: 'Which keyword prevents a class from being subclassed in Java?', correct: 'final', distractors: ['static', 'private', 'abstract'], explanation: 'Declaring a class `final` prevents inheritance by any other class.' },
  { topic: 'C++', diff: 'medium', prompt: 'Why should a polymorphic base class in C++ declare its destructor `virtual`?', correct: 'To run derived destructors when deleting via base pointer', distractors: ['To speed up stack allocation', 'To allow multiple constructors', 'To disable copy semantics'], explanation: 'Without a virtual destructor, deleting a derived object through a base pointer causes undefined behavior and leaks.' },
  { topic: 'Python', diff: 'medium', prompt: 'What is the output of `[x*x for x in range(4) if x % 2 == 1]`?', correct: '[1, 9]', distractors: ['[0, 4]', '[1, 4, 9]', '[9]'], explanation: 'Odd values in range(4) are 1 and 3; their squares are 1 and 9.' },
  { topic: 'C', diff: 'medium', prompt: 'In C, what does `sizeof(char)` always evaluate to?', correct: '1', distractors: ['2', '4', 'Platform-dependent'], explanation: 'By the C standard, `sizeof(char)` is guaranteed to be exactly 1 byte.' },
  { topic: 'Java', diff: 'medium', prompt: 'What is the time complexity of `HashMap.get()` in Java 8+ in the worst case with high collisions?', correct: 'O(log n)', distractors: ['O(n²)', 'O(n)', 'O(1)'], explanation: 'Java 8 treeifies long collision buckets into red-black trees, improving worst case to O(log n).' },
  { topic: 'Logic', diff: 'hard', prompt: 'What does `x & (x - 1)` equal for a positive integer `x` that is a power of 2?', correct: '0', distractors: ['1', 'x / 2', '-1'], explanation: 'A power of 2 has exactly one set bit; subtracting 1 flips it and sets lower bits, so the AND is 0.' },
  { topic: 'C++', diff: 'hard', prompt: 'Which C++ smart pointer expresses exclusive ownership with zero reference-count overhead?', correct: 'std::unique_ptr', distractors: ['std::shared_ptr', 'std::weak_ptr', 'std::auto_ptr'], explanation: '`std::unique_ptr` enforces unique ownership at compile time and cannot be copied, only moved.' },
  { topic: 'Problem Solving', diff: 'hard', prompt: 'What is the space complexity of iterative in-order reversal of a singly linked list?', correct: 'O(1)', distractors: ['O(log n)', 'O(n)', 'O(n²)'], explanation: 'Only three pointers (`prev`, `curr`, `next`) are needed regardless of list length.' },
  { topic: 'Python', diff: 'hard', prompt: 'In Python, what is the difference between `is` and `==`?', correct: '`is` checks object identity; `==` checks value equality', distractors: ['They are identical', '`is` checks types only', '`==` compares memory addresses'], explanation: '`is` evaluates `id(a) == id(b)`, whereas `==` invokes `__eq__`.' },
];

const QUANT_CONCEPTS: ConceptItem[] = [
  { topic: 'Expected Value', diff: 'easy', prompt: 'A fair 6-sided die pays its face value in dollars. What is the expected payout?', correct: '$3.50', distractors: ['$3.00', '$4.00', '$2.50'], explanation: 'E[X] = (1+2+3+4+5+6)/6 = 21/6 = 3.5.' },
  { topic: 'Probability', diff: 'easy', prompt: 'Two fair coins are tossed. What is the probability of getting at least one Head?', correct: '3/4', distractors: ['1/2', '1/4', '2/3'], explanation: 'Only TT fails (1/4), so P(≥1 Head) = 1 − 1/4 = 3/4.' },
  { topic: 'Risk', diff: 'medium', prompt: 'Which metric measures excess return per unit of total volatility (standard deviation)?', correct: 'Sharpe Ratio', distractors: ['Beta', 'Alpha', 'Value at Risk'], explanation: 'Sharpe = (E[R] − Rf) / σ.' },
  { topic: 'Linear Algebra', diff: 'medium', prompt: 'What is the determinant of a 2×2 matrix [[a, b], [c, d]]?', correct: 'ad − bc', distractors: ['ab − cd', 'ac − bd', 'a + d'], explanation: 'det([[a,b],[c,d]]) = ad − bc.' },
  { topic: 'Statistics', diff: 'medium', prompt: 'For independent random variables X and Y, Var(X + Y) equals:', correct: 'Var(X) + Var(Y)', distractors: ['Var(X) − Var(Y)', 'Var(X) · Var(Y)', '√(Var(X) + Var(Y))'], explanation: 'When Cov(X, Y) = 0, variances add linearly: Var(X+Y) = Var(X) + Var(Y).' },
  { topic: 'Probability', diff: 'hard', prompt: 'What is the expected number of fair coin flips until you see the first Head?', correct: '2', distractors: ['1', '1.5', '3'], explanation: 'Geometric(p = 0.5) has expected value 1/p = 2 flips.' },
  { topic: 'Linear Algebra', diff: 'hard', prompt: 'If a square matrix A has an eigenvalue λ = 0, then A must be:', correct: 'Singular (non-invertible)', distractors: ['Orthogonal', 'Positive definite', 'Identity'], explanation: 'det(A) equals the product of eigenvalues; if one is 0, det(A) = 0 so A is not invertible.' },
  { topic: 'Risk', diff: 'hard', prompt: 'If a portfolio gains +50% on day 1 and loses −50% on day 2, what is the net return?', correct: '−25%', distractors: ['0%', '−10%', '+12.5%'], explanation: '1.5 × 0.5 = 0.75, which is a 25% net loss (volatility drag).' },
];

const MATCHING_BANK: Record<SubjectSlug, { topic: string; diff: Difficulty; prompt: string; pairs: [string, string][]; explanation: string }[]> = {
  math: [
    { topic: 'Calculus', diff: 'medium', prompt: 'Match each function with its derivative.', pairs: [['x²', '2x'], ['sin(x)', 'cos(x)'], ['eˣ', 'eˣ'], ['ln(x)', '1/x']], explanation: 'Standard differentiation rules: power, trig, exponential, and natural log.' },
    { topic: 'Geometry', diff: 'easy', prompt: 'Match each 2D shape with its area formula.', pairs: [['Triangle', '½bh'], ['Circle', 'πr²'], ['Rectangle', 'lw'], ['Square', 's²']], explanation: 'Fundamental planar area formulas.' },
  ],
  physics: [
    { topic: 'Formulas', diff: 'easy', prompt: 'Match each physical quantity with its SI unit.', pairs: [['Force', 'Newton'], ['Energy', 'Joule'], ['Power', 'Watt'], ['Pressure', 'Pascal']], explanation: 'Core derived SI units in mechanics.' },
    { topic: 'Electricity', diff: 'medium', prompt: 'Match each electrical law/quantity with its formula.', pairs: [['Ohm’s Law', 'V = IR'], ['Power', 'P = VI'], ['Charge', 'Q = It'], ['Capacitor', 'C = Q/V']], explanation: 'Fundamental DC circuit relationships.' },
  ],
  cs: [
    { topic: 'DSA', diff: 'medium', prompt: 'Match each algorithm with its average time complexity.', pairs: [['Binary Search', 'O(log n)'], ['Merge Sort', 'O(n log n)'], ['Linear Scan', 'O(n)'], ['Bubble Sort', 'O(n²)']], explanation: 'Standard asymptotic average-case complexities.' },
    { topic: 'Networks', diff: 'easy', prompt: 'Match each protocol with its default port.', pairs: [['HTTP', '80'], ['HTTPS', '443'], ['SSH', '22'], ['DNS', '53']], explanation: 'Well-known IANA transport ports.' },
  ],
  programming: [
    { topic: 'Python', diff: 'easy', prompt: 'Match each Python type with its example literal.', pairs: [['list', '[1, 2]'], ['tuple', '(1, 2)'], ['dict', '{"a": 1}'], ['set', '{1, 2}']], explanation: 'Core built-in Python collection literals.' },
    { topic: 'C', diff: 'medium', prompt: 'Match each C concept with its role.', pairs: [['malloc', 'Heap allocation'], ['free', 'Release heap memory'], ['sizeof', 'Byte size at compile time'], ['const', 'Read-only qualifier']], explanation: 'Key memory management and type qualifiers in C.' },
  ],
  quant: [
    { topic: 'Risk', diff: 'medium', prompt: 'Match each quant term with what it measures.', pairs: [['Variance', 'Squared spread'], ['Sharpe', 'Risk-adjusted return'], ['Beta', 'Market sensitivity'], ['Covariance', 'Joint linear movement']], explanation: 'Foundational portfolio and statistical risk metrics.' },
    { topic: 'Probability', diff: 'easy', prompt: 'Match each distribution with its typical use.', pairs: [['Bernoulli', 'Single yes/no trial'], ['Binomial', 'Count of successes in n trials'], ['Poisson', 'Rare event arrival count'], ['Normal', 'Symmetric bell curve']], explanation: 'Core probability distributions used in quantitative finance.' },
  ],
};

function generateMathQuestion(id: string, rng: () => number, difficulty: Difficulty, preferFormat?: QuestionFormat): VerifiedQuestion {
  const xpReward = DIFFICULTY_XP[difficulty];
  if (preferFormat === 'matching') {
    const bank = MATCHING_BANK.math;
    const item = pick(rng, bank);
    const correctPairs = Object.fromEntries(item.pairs);
    return {
      id,
      subject: 'math',
      topic: item.topic,
      difficulty,
      format: 'matching',
      prompt: item.prompt,
      matchLeft: item.pairs.map((p) => p[0]),
      matchRight: shuffle(rng, item.pairs.map((p) => p[1])),
      correctPairs,
      explanation: item.explanation,
      xpReward,
    };
  }

  const mode = Math.floor(rng() * 6);
  if (difficulty === 'easy') {
    if (mode === 0) {
      const a = randInt(rng, 14, 98);
      const b = randInt(rng, 12, 89);
      const ans = a + b;
      const { options, correctOptionId } = makeMcqOptions(rng, String(ans), [String(ans + 10), String(ans - 10), String(ans + 2), String(ans - 3)]);
      return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: preferFormat === 'numerical' ? 'numerical' : 'mcq', prompt: `Compute: ${a} + ${b}`, options, correctOptionId, correctNumeric: ans, numericTolerance: 0, explanation: `${a} + ${b} = ${ans}.`, xpReward };
    }
    if (mode === 1) {
      const a = randInt(rng, 6, 19);
      const b = randInt(rng, 4, 15);
      const ans = a * b;
      return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: 'numerical', prompt: `Calculate ${a} × ${b}`, correctNumeric: ans, numericTolerance: 0, explanation: `${a} × ${b} = ${a} × 10 + ${a} × ${b - 10} = ${ans}.`, xpReward };
    }
    if (mode === 2) {
      const pct = pick(rng, [10, 15, 20, 25, 30, 40, 50]);
      const base = pick(rng, [80, 120, 160, 200, 240, 300, 400, 500]);
      const ans = (pct * base) / 100;
      const { options, correctOptionId } = makeMcqOptions(rng, String(ans), [String(ans + 10), String(ans - 5), String(Math.round(ans * 1.5)), String(ans + 20)]);
      return { id, subject: 'math', topic: 'Percentages', difficulty, format: 'mcq', prompt: `What is ${pct}% of ${base}?`, options, correctOptionId, explanation: `${pct}% of ${base} = (${pct}/100) × ${base} = ${ans}.`, xpReward };
    }
    if (mode === 3) {
      const x = randInt(rng, 2, 15);
      const m = randInt(rng, 2, 9);
      const c = randInt(rng, 1, 20);
      const rhs = m * x + c;
      return { id, subject: 'math', topic: 'Algebra', difficulty, format: 'numerical', prompt: `Solve for x: ${m}x + ${c} = ${rhs}`, correctNumeric: x, numericTolerance: 0, explanation: `${m}x = ${rhs - c} ⇒ x = ${rhs - c}/${m} = ${x}.`, xpReward };
    }
    if (mode === 4) {
      const n = randInt(rng, 4, 25);
      const claim = rng() > 0.5 ? n * n : n * n + pick(rng, [1, 2, -1]);
      const isTrue = claim === n * n;
      return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: 'true_false', prompt: `True or False: ${n}² = ${claim}`, correctBoolean: isTrue, explanation: `${n} × ${n} = ${n * n}, so the statement is ${isTrue ? 'True' : 'False'}.`, xpReward };
    }
    const r = randInt(rng, 2, 8);
    const area = Math.round(Math.PI * r * r * 10) / 10;
    const { options, correctOptionId } = makeMcqOptions(rng, `${r * r}π`, [`${2 * r}π`, `${r * r * 2}π`, `${r + r}π`, `${(r + 1) * (r + 1)}π`]);
    return { id, subject: 'math', topic: 'Geometry', difficulty, format: 'mcq', prompt: `What is the exact area of a circle with radius ${r}?`, options, correctOptionId, explanation: `Area = πr² = π × ${r}² = ${r * r}π (≈ ${area}).`, xpReward };
  }

  if (difficulty === 'medium') {
    if (mode === 0) {
      const r1 = randInt(rng, 2, 12);
      const r2 = randInt(rng, 2, 12);
      const b = r1 + r2;
      const c = r1 * r2;
      const ans = Math.max(r1, r2);
      return { id, subject: 'math', topic: 'Algebra', difficulty, format: 'numerical', prompt: `Find the larger root of x² − ${b}x + ${c} = 0`, correctNumeric: ans, numericTolerance: 0, explanation: `Factoring gives (x − ${r1})(x − ${r2}) = 0. Roots are ${r1} and ${r2}; the larger is ${ans}.`, xpReward };
    }
    if (mode === 1) {
      const a = randInt(rng, 2, 7);
      const n = randInt(rng, 2, 5);
      const x = randInt(rng, 1, 4);
      const ans = a * n * Math.pow(x, n - 1);
      const { options, correctOptionId } = makeMcqOptions(rng, String(ans), [String(a * Math.pow(x, n - 1)), String(ans + a), String(ans - n), String(a * n * Math.pow(x, n))]);
      return { id, subject: 'math', topic: 'Calculus', difficulty, format: 'mcq', prompt: `If f(x) = ${a}x^${n}, what is f′(${x})?`, options, correctOptionId, explanation: `f′(x) = ${a * n}x^${n - 1}. At x = ${x}, f′(${x}) = ${ans}.`, xpReward };
    }
    if (mode === 2) {
      const k = randInt(rng, 2, 9);
      const p = randInt(rng, 2, 5);
      const q = randInt(rng, 3, 7);
      const total = k * (p + q);
      const ans = k * p;
      return { id, subject: 'math', topic: 'Ratios', difficulty, format: 'numerical', prompt: `Split ${total} in the ratio ${p}:${q}. What is the first share?`, correctNumeric: ans, numericTolerance: 0, explanation: `One part = ${total}/(${p}+${q}) = ${k}. First share = ${k} × ${p} = ${ans}.`, xpReward };
    }
    if (mode === 3) {
      const total = pick(rng, [20, 24, 30, 36]);
      const red = randInt(rng, 3, 9);
      const g = gcd(red, total);
      const frac = `${red / g}/${total / g}`;
      const { options, correctOptionId } = makeMcqOptions(rng, frac, [`${red + 1}/${total}`, `${Math.max(1, red - 1)}/${total}`, `${total - red}/${total}`]);
      return { id, subject: 'math', topic: 'Probability', difficulty, format: 'mcq', prompt: `A bag has ${total} balls and ${red} are purple. Probability of picking purple?`, options, correctOptionId, explanation: `P = ${red}/${total}, simplified by gcd(${red},${total})=${g} gives ${frac}.`, xpReward };
    }
    if (mode === 4) {
      const nums = [randInt(rng, 4, 20), randInt(rng, 8, 28), randInt(rng, 10, 34), randInt(rng, 6, 22), randInt(rng, 12, 30)];
      const mean = nums.reduce((s, v) => s + v, 0) / nums.length;
      return { id, subject: 'math', topic: 'Statistics', difficulty, format: 'numerical', prompt: `Find the mean of: ${nums.join(', ')}`, correctNumeric: mean, numericTolerance: 0.05, explanation: `Sum = ${nums.reduce((s, v) => s + v, 0)}; divided by 5 = ${mean}.`, xpReward };
    }
    const base = randInt(rng, 12, 35);
    const mult = randInt(rng, 11, 19);
    const ans = base * mult;
    return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: 'numerical', prompt: `Mental multiply: ${base} × ${mult}`, correctNumeric: ans, numericTolerance: 0, explanation: `${base} × ${mult} = ${base} × 10 + ${base} × ${mult - 10} = ${ans}.`, xpReward };
  }

  // Hard
  if (mode === 0) {
    const a = randInt(rng, 2, 6);
    const b = randInt(rng, 1, 5);
    const upper = randInt(rng, 2, 4);
    const ans = a * (upper ** 3) / 3 + b * upper;
    const rounded = Math.round(ans * 100) / 100;
    const isInt = Number.isInteger(ans);
    if (isInt) {
      return { id, subject: 'math', topic: 'Calculus', difficulty, format: 'numerical', prompt: `Evaluate ∫₀^${upper} (${a}x² + ${b}) dx`, correctNumeric: ans, numericTolerance: 0.02, explanation: `Antiderivative is (${a}/3)x³ + ${b}x. From 0 to ${upper}: ${rounded}.`, xpReward };
    }
    const fracNum = a * upper ** 3 + 3 * b * upper;
    const g = gcd(fracNum, 3);
    const correctStr = g === 3 ? String(fracNum / 3) : `${fracNum / g}/3`;
    const { options, correctOptionId } = makeMcqOptions(rng, correctStr, [`${fracNum + 2}/3`, `${Math.max(1, fracNum - 3)}/3`, String(Math.round(ans) + 2)]);
    return { id, subject: 'math', topic: 'Calculus', difficulty, format: 'mcq', prompt: `Evaluate ∫₀^${upper} (${a}x² + ${b}) dx`, options, correctOptionId, explanation: `(${a}/3)·${upper}³ + ${b}·${upper} = ${correctStr}.`, xpReward };
  }
  if (mode === 1) {
    const base = pick(rng, [2, 3, 5, 7]);
    const exp = randInt(rng, 20, 99);
    const mod = pick(rng, [5, 7, 11]);
    // Compute base^exp mod m safely
    let ans = 1;
    let b = base % mod;
    let e = exp;
    while (e > 0) {
      if (e & 1) ans = (ans * b) % mod;
      b = (b * b) % mod;
      e >>= 1;
    }
    const { options, correctOptionId } = makeMcqOptions(rng, String(ans), [String((ans + 1) % mod), String((ans + 2) % mod), String((ans + 3) % mod)]);
    return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: 'mcq', prompt: `What is ${base}^${exp} mod ${mod}?`, options, correctOptionId, explanation: `Using modular exponentiation (and Fermat’s Little Theorem where applicable), ${base}^${exp} ≡ ${ans} (mod ${mod}).`, xpReward };
  }
  if (mode === 2) {
    const n = randInt(rng, 5, 8);
    const k = randInt(rng, 2, 3);
    const fact = (m: number): number => (m <= 1 ? 1 : m * fact(m - 1));
    const ans = fact(n) / (fact(k) * fact(n - k));
    return { id, subject: 'math', topic: 'Probability', difficulty, format: 'numerical', prompt: `Compute the binomial coefficient C(${n}, ${k})`, correctNumeric: ans, numericTolerance: 0, explanation: `${n}! / (${k}! · ${n - k}!) = ${ans}.`, xpReward };
  }
  if (mode === 3) {
    const a1 = randInt(rng, 2, 5);
    const d = randInt(rng, 3, 7);
    const n = randInt(rng, 10, 20);
    const sum = (n / 2) * (2 * a1 + (n - 1) * d);
    return { id, subject: 'math', topic: 'Algebra', difficulty, format: 'numerical', prompt: `Sum of first ${n} terms of arithmetic series starting at ${a1} with common difference ${d}:`, correctNumeric: sum, numericTolerance: 0, explanation: `Sₙ = n/2 · (2a + (n−1)d) = ${n}/2 · (${2 * a1} + ${(n - 1) * d}) = ${sum}.`, xpReward };
  }
  const a = randInt(rng, 2, 6);
  const b = randInt(rng, 1, 5);
  const c = randInt(rng, 2, 6);
  const d = randInt(rng, 1, 5);
  const det = a * d - b * c;
  return { id, subject: 'math', topic: 'Algebra', difficulty, format: 'numerical', prompt: `Compute determinant of [[${a}, ${b}], [${c}, ${d}]]`, correctNumeric: det, numericTolerance: 0, explanation: `det = (${a})(${d}) − (${b})(${c}) = ${a * d} − ${b * c} = ${det}.`, xpReward };
}

function generatePhysicsProcedural(id: string, rng: () => number, difficulty: Difficulty): VerifiedQuestion {
  const xpReward = DIFFICULTY_XP[difficulty];
  const roll = rng();
  if (roll < 0.45) {
    // Concept bank
    const pool = PHYSICS_CONCEPTS.filter((c) => c.diff === difficulty);
    const item = pick(rng, pool.length ? pool : PHYSICS_CONCEPTS);
    if (item.tf) {
      return { id, subject: 'physics', topic: item.topic, difficulty, format: 'true_false', prompt: item.prompt, correctBoolean: item.correct === 'True', explanation: item.explanation, xpReward };
    }
    const { options, correctOptionId } = makeMcqOptions(rng, item.correct, item.distractors);
    return { id, subject: 'physics', topic: item.topic, difficulty, format: 'mcq', prompt: item.prompt, options, correctOptionId, explanation: item.explanation, xpReward };
  }
  if (difficulty === 'easy') {
    const m = randInt(rng, 2, 15);
    const a = randInt(rng, 2, 10);
    return { id, subject: 'physics', topic: 'Mechanics', difficulty, format: 'numerical', prompt: `A ${m} kg mass accelerates at ${a} m/s². Net force (N)?`, correctNumeric: m * a, numericTolerance: 0, explanation: `F = m·a = ${m} × ${a} = ${m * a} N.`, xpReward };
  }
  if (difficulty === 'medium') {
    const m = randInt(rng, 2, 10) * 2;
    const v = randInt(rng, 3, 12);
    const ke = 0.5 * m * v * v;
    return { id, subject: 'physics', topic: 'Mechanics', difficulty, format: 'numerical', prompt: `Kinetic energy (J) of a ${m} kg body moving at ${v} m/s?`, correctNumeric: ke, numericTolerance: 0, explanation: `KE = ½mv² = 0.5 × ${m} × ${v}² = ${ke} J.`, xpReward };
  }
  const r1 = pick(rng, [4, 6, 12, 20]);
  const r2 = r1;
  const v = pick(rng, [12, 24, 36, 48]);
  const power = (v * v) / (r1 / 2);
  return { id, subject: 'physics', topic: 'Electricity', difficulty, format: 'numerical', prompt: `Two ${r1} Ω resistors in parallel connect across ${v} V. Total power dissipated (W)?`, correctNumeric: power, numericTolerance: 0.1, explanation: `Req = ${r1}/2 = ${r1 / 2} Ω. Power P = V²/Req = ${v * v}/${r1 / 2} = ${power} W.`, xpReward };
}

function generateQuantProcedural(id: string, rng: () => number, difficulty: Difficulty): VerifiedQuestion {
  const xpReward = DIFFICULTY_XP[difficulty];
  const roll = rng();
  if (roll < 0.4) {
    const pool = QUANT_CONCEPTS.filter((c) => c.diff === difficulty);
    const item = pick(rng, pool.length ? pool : QUANT_CONCEPTS);
    const { options, correctOptionId } = makeMcqOptions(rng, item.correct, item.distractors);
    return { id, subject: 'quant', topic: item.topic, difficulty, format: 'mcq', prompt: item.prompt, options, correctOptionId, explanation: item.explanation, xpReward };
  }
  if (difficulty === 'easy') {
    const a = randInt(rng, 12, 49);
    const b = randInt(rng, 11, 25);
    return { id, subject: 'quant', topic: 'Mental Arithmetic', difficulty, format: 'numerical', prompt: `Speed calc: ${a} × ${b}`, correctNumeric: a * b, numericTolerance: 0, explanation: `${a} × ${b} = ${a * b}.`, xpReward };
  }
  if (difficulty === 'medium') {
    const pWin = pick(rng, [20, 25, 40, 50, 60]);
    const gain = randInt(rng, 40, 120);
    const loss = randInt(rng, 20, 60);
    const ev = (pWin / 100) * gain - ((100 - pWin) / 100) * loss;
    const rounded = Math.round(ev * 100) / 100;
    return { id, subject: 'quant', topic: 'Expected Value', difficulty, format: 'numerical', prompt: `Game pays +${gain} with ${pWin}% prob, else −${loss}. Expected value?`, correctNumeric: rounded, numericTolerance: 0.05, explanation: `EV = ${pWin / 100}(${gain}) − ${(100 - pWin) / 100}(${loss}) = ${rounded}.`, xpReward };
  }
  const up = pick(rng, [10, 20, 25, 40, 50]);
  const reqDown = Math.round((1 - 1 / (1 + up / 100)) * 1000) / 10;
  const { options, correctOptionId } = makeMcqOptions(rng, `${reqDown}%`, [`${up}%`, `${Math.round(reqDown + 5)}%`, `${Math.round(reqDown / 2)}%`]);
  return { id, subject: 'quant', topic: 'Risk', difficulty, format: 'mcq', prompt: `An asset rises +${up}%. What percentage drop brings it back to break-even?`, options, correctOptionId, explanation: `Drop = 1 − 1/${(1 + up / 100).toFixed(2)} = ${reqDown}%.`, xpReward };
}

function generateConceptQuestion(
  id: string,
  rng: () => number,
  subject: 'cs' | 'programming',
  difficulty: Difficulty,
  preferFormat?: QuestionFormat
): VerifiedQuestion {
  const xpReward = DIFFICULTY_XP[difficulty];
  if (preferFormat === 'matching') {
    const item = pick(rng, MATCHING_BANK[subject]);
    return {
      id,
      subject,
      topic: item.topic,
      difficulty,
      format: 'matching',
      prompt: item.prompt,
      matchLeft: item.pairs.map((p) => p[0]),
      matchRight: shuffle(rng, item.pairs.map((p) => p[1])),
      correctPairs: Object.fromEntries(item.pairs),
      explanation: item.explanation,
      xpReward,
    };
  }
  const bank = subject === 'cs' ? CS_CONCEPTS : PROGRAMMING_CONCEPTS;
  const pool = bank.filter((c) => c.diff === difficulty);
  const item = pick(rng, pool.length ? pool : bank);
  if (preferFormat === 'true_false') {
    const truthy = rng() > 0.45;
    const shown = truthy ? item.correct : pick(rng, item.distractors);
    return {
      id,
      subject,
      topic: item.topic,
      difficulty,
      format: 'true_false',
      prompt: `True or False: For "${item.prompt}" — the correct answer is "${shown}".`,
      correctBoolean: truthy,
      explanation: item.explanation,
      xpReward,
    };
  }
  const { options, correctOptionId } = makeMcqOptions(rng, item.correct, item.distractors);
  return { id, subject, topic: item.topic, difficulty, format: 'mcq', prompt: item.prompt, options, correctOptionId, explanation: item.explanation, xpReward };
}

/**
 * Derive a deterministic verified question from an encoded ID:
 * Format: gen:<subject>:<difficulty>:<seed>[:<format>]
 */
export function buildVerifiedQuestion(id: string): VerifiedQuestion {
  const parts = id.split(':');
  const subject = (parts[1] || 'math') as SubjectSlug;
  const difficulty = (parts[2] || 'easy') as Difficulty;
  const preferFormat = parts[4] as QuestionFormat | undefined;
  const rng = mulberry32(hashString(id));

  switch (subject) {
    case 'math':
      return generateMathQuestion(id, rng, difficulty, preferFormat);
    case 'physics':
      if (preferFormat === 'matching') {
        const item = pick(rng, MATCHING_BANK.physics);
        return { id, subject, topic: item.topic, difficulty, format: 'matching', prompt: item.prompt, matchLeft: item.pairs.map((p) => p[0]), matchRight: shuffle(rng, item.pairs.map((p) => p[1])), correctPairs: Object.fromEntries(item.pairs), explanation: item.explanation, xpReward: DIFFICULTY_XP[difficulty] };
      }
      return generatePhysicsProcedural(id, rng, difficulty);
    case 'cs':
      return generateConceptQuestion(id, rng, 'cs', difficulty, preferFormat);
    case 'programming':
      return generateConceptQuestion(id, rng, 'programming', difficulty, preferFormat);
    case 'quant':
      if (preferFormat === 'matching') {
        const item = pick(rng, MATCHING_BANK.quant);
        return { id, subject, topic: item.topic, difficulty, format: 'matching', prompt: item.prompt, matchLeft: item.pairs.map((p) => p[0]), matchRight: shuffle(rng, item.pairs.map((p) => p[1])), correctPairs: Object.fromEntries(item.pairs), explanation: item.explanation, xpReward: DIFFICULTY_XP[difficulty] };
      }
      return generateQuantProcedural(id, rng, difficulty);
    default:
      return generateMathQuestion(id, rng, difficulty, preferFormat);
  }
}

export function stripAnswer(q: VerifiedQuestion): QuestionPayload {
  return {
    id: q.id,
    subject: q.subject,
    topic: q.topic,
    difficulty: q.difficulty,
    format: q.format,
    prompt: q.prompt,
    options: q.options,
    matchLeft: q.matchLeft,
    matchRight: q.matchRight,
    xpReward: q.xpReward,
    hint: q.hint,
  };
}

export function generateSessionQuestions(
  subject: SubjectSlug | 'all',
  difficulty: Difficulty,
  count: number,
  seedPrefix: string = Date.now().toString(36),
  includeMatching = true
): VerifiedQuestion[] {
  const subjects: SubjectSlug[] = subject === 'all' ? ['math', 'physics', 'cs', 'programming', 'quant'] : [subject];
  const list: VerifiedQuestion[] = [];
  for (let i = 0; i < count; i++) {
    const s = subjects[i % subjects.length];
    let fmt = '';
    if (includeMatching && i === count - 1) fmt = ':matching';
    else if (i === Math.floor(count / 2) && (s === 'cs' || s === 'programming')) fmt = ':true_false';
    const id = `gen:${s}:${difficulty}:${seedPrefix}-${i}${fmt}`;
    list.push(buildVerifiedQuestion(id));
  }
  return list;
}

export function gradeVerifiedAnswer(
  q: VerifiedQuestion,
  response: unknown
): { correct: boolean; correctDisplay: string; normalizedResponse: string } {
  if (q.format === 'mcq') {
    const val = String(response ?? '').trim().toLowerCase();
    const correctOpt = q.options?.find((o) => o.id === q.correctOptionId);
    return {
      correct: val === q.correctOptionId,
      correctDisplay: correctOpt ? `${correctOpt.text}` : String(q.correctOptionId ?? ''),
      normalizedResponse: val,
    };
  }
  if (q.format === 'numerical') {
    const cleaned = String(response ?? '').replace(/[^0-9.\-]/g, '');
    const num = Number(cleaned);
    const tol = q.numericTolerance ?? 0.05;
    const ok = cleaned.length > 0 && Number.isFinite(num) && Math.abs(num - (q.correctNumeric ?? 0)) <= tol;
    return {
      correct: ok,
      correctDisplay: String(q.correctNumeric ?? ''),
      normalizedResponse: cleaned,
    };
  }
  if (q.format === 'true_false') {
    const s = String(response ?? '').trim().toLowerCase();
    const boolVal = s === 'true' || s === '1' || s === 'yes';
    const isValid = s === 'true' || s === 'false' || s === '1' || s === '0';
    return {
      correct: isValid && boolVal === q.correctBoolean,
      correctDisplay: q.correctBoolean ? 'True' : 'False',
      normalizedResponse: s,
    };
  }
  // matching
  const pairs = typeof response === 'object' && response !== null ? (response as Record<string, string>) : {};
  const expected = q.correctPairs ?? {};
  const keys = Object.keys(expected);
  const allMatch = keys.length > 0 && keys.every((k) => pairs[k] === expected[k]);
  return {
    correct: allMatch,
    correctDisplay: keys.map((k) => `${k} → ${expected[k]}`).join(', '),
    normalizedResponse: JSON.stringify(pairs),
  };
}
