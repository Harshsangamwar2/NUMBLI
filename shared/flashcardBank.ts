import type { Difficulty, SubjectSlug } from './types.js';

export interface FlashcardSeed {
  id: string;
  subject: SubjectSlug;
  topic: string;
  difficulty: Difficulty;
  front: string;
  back: string;
}

export const FLASHCARD_SEED: FlashcardSeed[] = [
  // Mathematics
  { id: 'fc_math_1', subject: 'math', topic: 'Algebra', difficulty: 'easy', front: 'Quadratic Formula for ax² + bx + c = 0', back: 'x = (−b ± √(b² − 4ac)) / (2a). Discriminant Δ = b² − 4ac tells root nature.' },
  { id: 'fc_math_2', subject: 'math', topic: 'Calculus', difficulty: 'medium', front: 'Derivative of ln(x) and e^(kx)', back: 'd/dx [ln(x)] = 1/x (for x > 0)\nd/dx [e^(kx)] = k·e^(kx)' },
  { id: 'fc_math_3', subject: 'math', topic: 'Probability', difficulty: 'medium', front: 'Bayes’ Theorem', back: 'P(A|B) = [P(B|A) · P(A)] / P(B)\nUpdates prior belief given new evidence B.' },
  { id: 'fc_math_4', subject: 'math', topic: 'Statistics', difficulty: 'hard', front: 'Chebyshev’s Inequality', back: 'At least 1 − 1/k² of any distribution lies within k standard deviations of the mean (k > 1).' },
  { id: 'fc_math_5', subject: 'math', topic: 'Geometry', difficulty: 'easy', front: 'Pythagorean Theorem & Distance Formula', back: 'a² + b² = c²\nd = √((x₂ − x₁)² + (y₂ − y₁)²)' },
  // Physics
  { id: 'fc_phys_1', subject: 'physics', topic: 'Mechanics', difficulty: 'easy', front: 'Three Kinematic Equations (constant a)', back: '1) v = u + at\n2) s = ut + ½at²\n3) v² = u² + 2as' },
  { id: 'fc_phys_2', subject: 'physics', topic: 'Electricity', difficulty: 'medium', front: 'Resistors in Series vs Parallel', back: 'Series: R = R₁ + R₂\nParallel: 1/R = 1/R₁ + 1/R₂' },
  { id: 'fc_phys_3', subject: 'physics', topic: 'Optics', difficulty: 'medium', front: 'Snell’s Law of Refraction', back: 'n₁ sin(θ₁) = n₂ sin(θ₂)\nCritical angle: sin(θc) = n₂/n₁ (n₁ > n₂).' },
  { id: 'fc_phys_4', subject: 'physics', topic: 'Thermodynamics', difficulty: 'hard', front: 'First Law of Thermodynamics', back: 'ΔU = Q − W\nChange in internal energy equals heat added minus work done by the system.' },
  { id: 'fc_phys_5', subject: 'physics', topic: 'Formulas', difficulty: 'easy', front: 'Kinetic vs Potential Energy', back: 'KE = ½mv²\nGravitational PE = mgh' },
  // Computer Science
  { id: 'fc_cs_1', subject: 'cs', topic: 'DSA', difficulty: 'easy', front: 'Master Theorem quick cases for T(n)=aT(n/b)+f(n)', back: 'Compare f(n) with n^(log_b a). Equal → multiply by log n; smaller → n^(log_b a); larger → f(n).' },
  { id: 'fc_cs_2', subject: 'cs', topic: 'Operating Systems', difficulty: 'medium', front: '4 Necessary Conditions for Deadlock (Coffman)', back: '1. Mutual Exclusion\n2. Hold and Wait\n3. No Preemption\n4. Circular Wait' },
  { id: 'fc_cs_3', subject: 'cs', topic: 'DBMS', difficulty: 'medium', front: 'ACID Properties of Transactions', back: 'Atomicity (all or nothing), Consistency (valid state), Isolation (concurrent safety), Durability (persisted).' },
  { id: 'fc_cs_4', subject: 'cs', topic: 'Networks', difficulty: 'easy', front: 'TCP vs UDP in one line', back: 'TCP: connection-oriented, reliable, ordered.\nUDP: connectionless, fast, best-effort.' },
  { id: 'fc_cs_5', subject: 'cs', topic: 'DSA', difficulty: 'hard', front: 'Dijkstra vs Bellman-Ford', back: 'Dijkstra: O((V+E)log V), non-negative weights only.\nBellman-Ford: O(VE), supports negative weights & cycle detection.' },
  // Programming
  { id: 'fc_prog_1', subject: 'programming', topic: 'Python', difficulty: 'easy', front: 'Mutable vs Immutable types in Python', back: 'Mutable: list, dict, set.\nImmutable: int, float, str, tuple, frozenset.' },
  { id: 'fc_prog_2', subject: 'programming', topic: 'C', difficulty: 'medium', front: 'Stack vs Heap memory', back: 'Stack: fast, automatic LIFO scope for locals.\nHeap: dynamic (`malloc`/`free`), manual lifetime.' },
  { id: 'fc_prog_3', subject: 'programming', topic: 'C++', difficulty: 'hard', front: 'RAII (Resource Acquisition Is Initialization)', back: 'Tie resource lifetime (memory, locks, sockets) to object scope so destructors release them automatically.' },
  { id: 'fc_prog_4', subject: 'programming', topic: 'Java', difficulty: 'medium', front: '`equals()` and `hashCode()` contract', back: 'If a.equals(b) is true, a.hashCode() == b.hashCode() MUST be true. Reverse need not hold.' },
  { id: 'fc_prog_5', subject: 'programming', topic: 'Logic', difficulty: 'medium', front: 'Bit trick: check if positive x is power of 2', back: 'x > 0 && (x & (x - 1)) === 0' },
  // Quant Finance
  { id: 'fc_quant_1', subject: 'quant', topic: 'Expected Value', difficulty: 'easy', front: 'Linearity of Expectation', back: 'E[X + Y] = E[X] + E[Y] ALWAYS holds, even when X and Y are dependent.' },
  { id: 'fc_quant_2', subject: 'quant', topic: 'Risk', difficulty: 'medium', front: 'Sharpe Ratio Formula', back: 'Sharpe = (E[Rp] − Rf) / σp\nMeasures excess return per unit of total volatility.' },
  { id: 'fc_quant_3', subject: 'quant', topic: 'Mental Arithmetic', difficulty: 'easy', front: 'Rule of 72 (Compound Doubling)', back: 'Years to double ≈ 72 / r (where r is annual percentage rate, e.g., 8% → ~9 years).' },
  { id: 'fc_quant_4', subject: 'quant', topic: 'Linear Algebra', difficulty: 'hard', front: 'Trace and Determinant via Eigenvalues', back: 'Trace(A) = Σ λᵢ\ndet(A) = Π λᵢ' },
  { id: 'fc_quant_5', subject: 'quant', topic: 'Risk', difficulty: 'hard', front: 'Put-Call Parity (European options)', back: 'C − P = S − K · e^(−rT)\nNo-arbitrage link between call C, put P, spot S, strike K.' },
];
