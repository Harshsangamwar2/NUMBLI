import type { Difficulty, QuestionFormat, QuestionPayload, SubjectSlug, VerifiedQuestion } from './types.js';
import { DIFFICULTY_XP } from './constants.js';

// Deterministic Mulberry32 PRNG so server & client derive identical verified questions from a question ID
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
  format?: 'mcq' | 'true_false';
  tfCorrect?: boolean;
}

// ════════════════════════════════════════════════════════════════════════════
// MATHEMATICS — Concept bank (supplements procedural Easy/Medium/Hard engine)
// ════════════════════════════════════════════════════════════════════════════
const MATH_CONCEPTS: ConceptItem[] = [
  // EASY (Beginner definitions, basic facts)
  { topic: 'Geometry', diff: 'easy', prompt: 'How many sides does a hexagon have?', correct: '6', distractors: ['5', '7', '8'], explanation: 'A hexagon is a polygon with 6 straight sides and 6 angles.' },
  { topic: 'Geometry', diff: 'easy', prompt: 'What is the sum of angles inside a triangle?', correct: '180°', distractors: ['90°', '270°', '360°'], explanation: 'The interior angles of any Euclidean triangle always add up to 180°.' },
  { topic: 'Statistics', diff: 'easy', prompt: 'What is the mode of the data set: 2, 4, 4, 5, 7?', correct: '4', distractors: ['2', '5', '4.4'], explanation: 'The mode is the value that appears most often. Here 4 appears twice.' },
  { topic: 'Probability', diff: 'easy', prompt: 'What is the probability of getting Heads on a fair coin flip?', correct: '1/2', distractors: ['1/4', '1', '0'], explanation: 'A fair coin has 2 equally likely outcomes (Heads, Tails), so P(Heads) = 1/2.' },
  { topic: 'Percentages', diff: 'easy', prompt: 'True or False: 50% is equal to the fraction 1/2.', correct: 'True', distractors: ['False'], explanation: '50% means 50 out of 100, which simplifies to 1/2.', format: 'true_false', tfCorrect: true },
  { topic: 'Ratios', diff: 'easy', prompt: 'Simplify the ratio 4 : 8.', correct: '1 : 2', distractors: ['2 : 1', '1 : 4', '4 : 1'], explanation: 'Divide both sides by their greatest common divisor (4): 4÷4 : 8÷4 = 1 : 2.' },
  { topic: 'Algebra', diff: 'easy', prompt: 'True or False: In 3x + 5, the variable is x.', correct: 'True', distractors: ['False'], explanation: 'A variable represents an unknown value; here x is the variable and 3 is its coefficient.', format: 'true_false', tfCorrect: true },
  { topic: 'Calculus', diff: 'easy', prompt: 'What is the derivative of a constant number like 5?', correct: '0', distractors: ['1', '5', 'x'], explanation: 'A constant never changes, so its rate of change (derivative) is 0.' },
  { topic: 'Calculus', diff: 'easy', prompt: 'What is the derivative of x with respect to x?', correct: '1', distractors: ['0', 'x', '2x'], explanation: 'The slope of the line y = x is 1 everywhere, so d/dx(x) = 1.' },
  // MEDIUM
  { topic: 'Geometry', diff: 'medium', prompt: 'What is the sum of interior angles of a pentagon (5 sides)?', correct: '540°', distractors: ['360°', '450°', '720°'], explanation: 'Use (n − 2) × 180° = (5 − 2) × 180° = 540°.' },
  { topic: 'Calculus', diff: 'medium', prompt: 'What is the derivative of sin(x)?', correct: 'cos(x)', distractors: ['−cos(x)', '−sin(x)', 'tan(x)'], explanation: 'The standard trigonometric derivative is d/dx[sin(x)] = cos(x).' },
  { topic: 'Statistics', diff: 'medium', prompt: 'True or False: The median is less affected by extreme outliers than the mean.', correct: 'True', distractors: ['False'], explanation: 'The median depends only on the middle position, so huge outliers do not pull it.', format: 'true_false', tfCorrect: true },
  // HARD
  { topic: 'Calculus', diff: 'hard', prompt: 'What is the derivative of ln(x²) for x > 0?', correct: '2/x', distractors: ['1/x²', '2x', '1/x'], explanation: 'Since ln(x²) = 2 ln(x), its derivative is 2/x.' },
  { topic: 'Probability', diff: 'hard', prompt: 'If P(A) = 0.4, P(B) = 0.5, and A, B are independent, what is P(A ∪ B)?', correct: '0.7', distractors: ['0.9', '0.2', '0.6'], explanation: 'P(A ∩ B) = 0.4 × 0.5 = 0.2. So P(A ∪ B) = 0.4 + 0.5 − 0.2 = 0.7.' },
];

// ════════════════════════════════════════════════════════════════════════════
// PHYSICS — Strictly tiered Easy / Medium / Hard across ALL 6 topics
// ════════════════════════════════════════════════════════════════════════════
const PHYSICS_CONCEPTS: ConceptItem[] = [
  // EASY (Beginner definitions, SI units, basic laws, simple facts)
  { topic: 'Mechanics', diff: 'easy', prompt: 'What is the SI unit of force?', correct: 'Newton (N)', distractors: ['Joule (J)', 'Watt (W)', 'Pascal (Pa)'], explanation: 'Force is measured in Newtons (N), where 1 N = 1 kg·m/s².' },
  { topic: 'Mechanics', diff: 'easy', prompt: 'What is the formula for average speed?', correct: 'Distance ÷ Time', distractors: ['Distance × Time', 'Time ÷ Distance', 'Mass × Acceleration'], explanation: 'Speed measures how fast distance is covered: speed = distance / time.' },
  { topic: 'Mechanics', diff: 'easy', prompt: 'What happens to an object at rest when no net force acts on it?', correct: 'It stays at rest', distractors: ['It speeds up', 'It slows down', 'It moves in a circle'], explanation: 'By Newton’s First Law (inertia), an object at rest stays at rest unless acted on by a net force.' },
  { topic: 'Mechanics', diff: 'easy', prompt: 'What is the SI unit of mass?', correct: 'Kilogram (kg)', distractors: ['Gram (g)', 'Newton (N)', 'Meter (m)'], explanation: 'The base SI unit for mass is the kilogram (kg).' },
  { topic: 'Electricity', diff: 'easy', prompt: 'What is the SI unit of electric current?', correct: 'Ampere (A)', distractors: ['Volt (V)', 'Ohm (Ω)', 'Watt (W)'], explanation: 'Electric current (rate of charge flow) is measured in Amperes (A).' },
  { topic: 'Electricity', diff: 'easy', prompt: 'What is the SI unit of electric voltage (potential difference)?', correct: 'Volt (V)', distractors: ['Ampere (A)', 'Ohm (Ω)', 'Coulomb (C)'], explanation: 'Voltage is measured in Volts (V).' },
  { topic: 'Electricity', diff: 'easy', prompt: 'Which material is a good conductor of electricity?', correct: 'Copper', distractors: ['Rubber', 'Glass', 'Dry wood'], explanation: 'Metals like copper have free electrons that allow electric current to flow easily.' },
  { topic: 'Electricity', diff: 'easy', prompt: 'According to Ohm’s Law, voltage (V) equals:', correct: 'I × R', distractors: ['I ÷ R', 'R ÷ I', 'I + R'], explanation: 'Ohm’s Law states V = I × R (current times resistance).' },
  { topic: 'Optics', diff: 'easy', prompt: 'What is the bouncing back of light from a smooth surface called?', correct: 'Reflection', distractors: ['Refraction', 'Diffraction', 'Absorption'], explanation: 'Reflection happens when light strikes a surface like a mirror and bounces back.' },
  { topic: 'Optics', diff: 'easy', prompt: 'What is the bending of light as it passes from air into water called?', correct: 'Refraction', distractors: ['Reflection', 'Dispersion', 'Polarization'], explanation: 'Light changes speed in different media, causing it to bend (refract).' },
  { topic: 'Optics', diff: 'easy', prompt: 'Which color of visible light bends the least in a glass prism?', correct: 'Red', distractors: ['Violet', 'Blue', 'Green'], explanation: 'Red has the longest wavelength, so it travels fastest in glass and bends the least.' },
  { topic: 'Optics', diff: 'easy', prompt: 'True or False: Light travels faster than sound.', correct: 'True', distractors: ['False'], explanation: 'Light travels at ~3×10⁸ m/s in air, while sound travels at only ~343 m/s.', format: 'true_false', tfCorrect: true },
  { topic: 'Thermodynamics', diff: 'easy', prompt: 'What is the freezing point of pure water at sea level?', correct: '0 °C', distractors: ['32 °C', '100 °C', '−10 °C'], explanation: 'Water freezes at 0 °C (32 °F, 273.15 K) under standard pressure.' },
  { topic: 'Thermodynamics', diff: 'easy', prompt: 'Which direction does heat naturally flow?', correct: 'From hotter to colder body', distractors: ['From colder to hotter body', 'Only downward', 'It never moves'], explanation: 'Heat always flows spontaneously from higher temperature to lower temperature.' },
  { topic: 'Thermodynamics', diff: 'easy', prompt: 'What is the SI unit of temperature?', correct: 'Kelvin (K)', distractors: ['Celsius (°C)', 'Fahrenheit (°F)', 'Joule (J)'], explanation: 'The SI base unit of temperature is Kelvin (K).' },
  { topic: 'Formulas', diff: 'easy', prompt: 'What is the SI unit of energy and work?', correct: 'Joule (J)', distractors: ['Newton (N)', 'Watt (W)', 'Volt (V)'], explanation: 'Both work and energy are measured in Joules (J).' },
  { topic: 'Formulas', diff: 'easy', prompt: 'What is the SI unit of power?', correct: 'Watt (W)', distractors: ['Joule (J)', 'Newton (N)', 'Ampere (A)'], explanation: 'Power is energy per second (J/s), known as the Watt (W).' },
  { topic: 'Reasoning', diff: 'easy', prompt: 'True or False: Pushing against a brick wall that does not move does zero mechanical work.', correct: 'True', distractors: ['False'], explanation: 'Work = Force × displacement. Because displacement is 0, mechanical work is 0.', format: 'true_false', tfCorrect: true },
  { topic: 'Reasoning', diff: 'easy', prompt: 'Why do astronauts float inside a space station orbiting Earth?', correct: 'They are in continuous free fall', distractors: ['There is zero gravity in orbit', 'Air pressure pushes them up', 'They have no mass'], explanation: 'Gravity is still strong in low Earth orbit; astronauts and the station fall together around Earth.' },

  // MEDIUM (Two-step concepts, applying formulas, understanding)
  { topic: 'Mechanics', diff: 'medium', prompt: 'An object moves in a circle at constant speed. What is the direction of its acceleration?', correct: 'Toward the center', distractors: ['Tangent to the circle', 'Away from the center', 'Zero acceleration'], explanation: 'Uniform circular motion has centripetal acceleration a = v²/r directed radially inward.' },
  { topic: 'Mechanics', diff: 'medium', prompt: 'What happens to gravitational force between two masses if the distance between them doubles?', correct: 'Becomes one-fourth', distractors: ['Halves', 'Doubles', 'Stays the same'], explanation: 'By Newton’s inverse-square law (F ∝ 1/r²), doubling r divides force by 2² = 4.' },
  { topic: 'Electricity', diff: 'medium', prompt: 'Two resistors of 6 Ω and 3 Ω are connected in parallel. Equivalent resistance?', correct: '2 Ω', distractors: ['9 Ω', '4.5 Ω', '1.5 Ω'], explanation: '1/Req = 1/6 + 1/3 = 3/6 = 1/2, so Req = 2 Ω.' },
  { topic: 'Electricity', diff: 'medium', prompt: 'Three 4 Ω resistors are connected in series. What is total resistance?', correct: '12 Ω', distractors: ['4/3 Ω', '8 Ω', '16 Ω'], explanation: 'In series, resistances add directly: 4 + 4 + 4 = 12 Ω.' },
  { topic: 'Optics', diff: 'medium', prompt: 'Which lens corrects myopia (nearsightedness)?', correct: 'Concave (diverging) lens', distractors: ['Convex (converging) lens', 'Plano mirror', 'Prism'], explanation: 'A concave lens diverges incoming light so the image focuses back onto the retina.' },
  { topic: 'Optics', diff: 'medium', prompt: 'Total internal reflection happens when light travels from:', correct: 'Denser to rarer medium above critical angle', distractors: ['Rarer to denser medium at any angle', 'Denser to rarer medium below critical angle', 'Vacuum into glass'], explanation: 'TIR requires n₁ > n₂ and incidence angle θᵢ > θc = arcsin(n₂/n₁).' },
  { topic: 'Thermodynamics', diff: 'medium', prompt: 'The Zeroth Law of Thermodynamics establishes the concept of:', correct: 'Temperature', distractors: ['Entropy', 'Momentum', 'Charge'], explanation: 'Transitivity of thermal equilibrium allows defining temperature consistently.' },
  { topic: 'Thermodynamics', diff: 'medium', prompt: 'During melting of ice at 0 °C, the temperature of the ice-water mix:', correct: 'Stays constant', distractors: ['Drops rapidly', 'Rises steadily', 'Doubles'], explanation: 'Added heat goes into latent heat of fusion (breaking bonds) rather than raising kinetic energy.' },
  { topic: 'Formulas', diff: 'medium', prompt: 'Which formula gives gravitational potential energy near Earth’s surface?', correct: 'mgh', distractors: ['½mv²', 'mv', 'F/A'], explanation: 'Gravitational potential energy relative to height h is U = mgh.' },
  { topic: 'Reasoning', diff: 'medium', prompt: 'A hammer and feather dropped together in a vacuum hit the ground:', correct: 'At the same time', distractors: ['Hammer much earlier', 'Feather earlier', 'Neither falls'], explanation: 'Without air resistance, all objects accelerate equally under gravity (g ≈ 9.8 m/s²).' },

  // HARD (Multi-step, advanced laws, analytical reasoning)
  { topic: 'Thermodynamics', diff: 'hard', prompt: 'Maximum efficiency of a Carnot engine operating between 600 K and 300 K?', correct: '50%', distractors: ['25%', '66.7%', '100%'], explanation: 'Carnot efficiency η = 1 − T_cold/T_hot = 1 − 300/600 = 50%.' },
  { topic: 'Mechanics', diff: 'hard', prompt: 'If kinetic energy doubles for a constant mass, linear momentum multiplies by:', correct: '√2', distractors: ['2', '4', '1/√2'], explanation: 'Since p = √(2m·KE), doubling KE scales p by √2.' },
  { topic: 'Electricity', diff: 'hard', prompt: 'Inside a hollow charged conducting sphere in electrostatic equilibrium, electric field E is:', correct: 'Zero everywhere inside', distractors: ['Constant and non-zero', 'Proportional to r', 'Inversely proportional to r²'], explanation: 'By Gauss’s Law, enclosed charge inside the conductor cavity is zero, so E = 0.' },
  { topic: 'Optics', diff: 'hard', prompt: 'In Young’s double-slit experiment, doubling slit separation d does what to fringe width?', correct: 'Halves it', distractors: ['Doubles it', 'Quadruples it', 'No change'], explanation: 'Fringe width β = λD/d, which is inversely proportional to slit separation d.' },
  { topic: 'Formulas', diff: 'hard', prompt: 'The de Broglie wavelength of a particle is inversely proportional to its:', correct: 'Linear momentum', distractors: ['Kinetic energy', 'Acceleration', 'Position'], explanation: 'λ = h / p, where p = mv is the particle’s momentum.' },
  { topic: 'Reasoning', diff: 'hard', prompt: 'True or False: Doubling a photon’s frequency doubles its energy.', correct: 'True', distractors: ['False'], explanation: 'Photon energy E = h·f is directly proportional to frequency f.', format: 'true_false', tfCorrect: true },
  { topic: 'Thermodynamics', diff: 'hard', prompt: 'In an adiabatic expansion of an ideal gas, no heat is exchanged (Q = 0). What happens to temperature?', correct: 'It decreases', distractors: ['It increases', 'It stays constant', 'It becomes zero instantly'], explanation: 'Since ΔU = −W and the gas does positive work expanding, internal energy and temperature drop.' },
];

// ════════════════════════════════════════════════════════════════════════════
// COMPUTER SCIENCE — Truly beginner Easy through advanced Hard
// ════════════════════════════════════════════════════════════════════════════
const CS_CONCEPTS: ConceptItem[] = [
  // EASY (Beginner definitions & fundamentals)
  { topic: 'Fundamentals', diff: 'easy', prompt: 'What does CPU stand for?', correct: 'Central Processing Unit', distractors: ['Computer Power Unit', 'Central Program Utility', 'Core Processing User'], explanation: 'The CPU is the primary processor that executes instructions in a computer.' },
  { topic: 'Fundamentals', diff: 'easy', prompt: 'What is RAM mainly used for?', correct: 'Temporary working memory for running programs', distractors: ['Permanent photo storage', 'Connecting to Wi-Fi', 'Cooling the processor'], explanation: 'RAM (Random Access Memory) holds active programs and data while powered on; it clears on shutdown.' },
  { topic: 'Fundamentals', diff: 'easy', prompt: 'Which number system do computers use internally?', correct: 'Binary (base 2)', distractors: ['Decimal (base 10)', 'Hexadecimal (base 16)', 'Octal (base 8)'], explanation: 'Digital circuits represent data as two voltage states: 0 and 1 (binary).' },
  { topic: 'Fundamentals', diff: 'easy', prompt: 'How many bits are in 1 byte?', correct: '8 bits', distractors: ['4 bits', '16 bits', '32 bits'], explanation: 'A standard byte consists of exactly 8 bits.' },
  { topic: 'Fundamentals', diff: 'easy', prompt: 'True or False: An SSD stores data permanently even when power is turned off.', correct: 'True', distractors: ['False'], explanation: 'SSDs use non-volatile flash memory, keeping files after shutdown.', format: 'true_false', tfCorrect: true },
  { topic: 'DSA', diff: 'easy', prompt: 'Which data structure follows FIFO (First In, First Out)?', correct: 'Queue', distractors: ['Stack', 'Tree', 'Graph'], explanation: 'Like a line of people, the first item added to a queue is the first removed.' },
  { topic: 'DSA', diff: 'easy', prompt: 'Which data structure follows LIFO (Last In, First Out)?', correct: 'Stack', distractors: ['Queue', 'Array', 'Hash Table'], explanation: 'Like a stack of plates, the last item pushed is the first item popped.' },
  { topic: 'DSA', diff: 'easy', prompt: 'In a 0-indexed array, what is the index of the first element?', correct: '0', distractors: ['1', '−1', '2'], explanation: 'Most languages start array indexing at 0.' },
  { topic: 'DSA', diff: 'easy', prompt: 'Which algorithm checks every item one by one from start to end?', correct: 'Linear Search', distractors: ['Binary Search', 'Merge Sort', 'Dijkstra'], explanation: 'Linear search scans elements sequentially until it finds the target or reaches the end.' },
  { topic: 'Operating Systems', diff: 'easy', prompt: 'Which of these is an operating system?', correct: 'Linux', distractors: ['Python', 'HTML', 'MySQL'], explanation: 'Linux is an operating system that manages hardware and runs applications.' },
  { topic: 'Operating Systems', diff: 'easy', prompt: 'What is the main job of an operating system?', correct: 'Manage hardware and software resources', distractors: ['Design web pages', 'Compile C++ only', 'Increase screen brightness automatically'], explanation: 'The OS coordinates CPU, memory, storage, I/O devices, and user applications.' },
  { topic: 'Operating Systems', diff: 'easy', prompt: 'True or False: A folder (directory) is used to organize files.', correct: 'True', distractors: ['False'], explanation: 'File systems group files hierarchically inside directories.', format: 'true_false', tfCorrect: true },
  { topic: 'DBMS', diff: 'easy', prompt: 'What does SQL stand for?', correct: 'Structured Query Language', distractors: ['Simple Question List', 'System Quick Logic', 'Sequential Query Link'], explanation: 'SQL is the standard language for querying and managing relational databases.' },
  { topic: 'DBMS', diff: 'easy', prompt: 'In a database table, a single row is also called a:', correct: 'Record (tuple)', distractors: ['Column', 'Schema', 'Index'], explanation: 'Rows hold individual records; columns hold attributes (fields).' },
  { topic: 'DBMS', diff: 'easy', prompt: 'Which SQL command retrieves data from a table?', correct: 'SELECT', distractors: ['DELETE', 'DROP', 'CREATE'], explanation: '`SELECT` reads rows from one or more database tables.' },
  { topic: 'DBMS', diff: 'easy', prompt: 'What uniquely identifies each row in a relational table?', correct: 'Primary Key', distractors: ['Foreign Key', 'Duplicate Key', 'Text Field'], explanation: 'A Primary Key ensures every record has a unique, non-null identifier.' },
  { topic: 'Networks', diff: 'easy', prompt: 'What does URL stand for?', correct: 'Uniform Resource Locator', distractors: ['Universal Radio Link', 'User Remote Login', 'Unified Routing Layer'], explanation: 'A URL is the web address of a resource on the internet.' },
  { topic: 'Networks', diff: 'easy', prompt: 'Which protocol is used for secure encrypted websites?', correct: 'HTTPS', distractors: ['HTTP', 'FTP', 'SMTP'], explanation: 'HTTPS wraps HTTP inside TLS encryption to protect data in transit.' },
  { topic: 'Networks', diff: 'easy', prompt: 'What does DNS do when you type a website name?', correct: 'Translates domain names into IP addresses', distractors: ['Encrypts passwords', 'Stores browser cookies', 'Compresses images'], explanation: 'DNS acts like the internet’s phonebook, mapping names like example.com to IP addresses.' },
  { topic: 'Networks', diff: 'easy', prompt: 'True or False: Wi-Fi lets devices connect to a network wirelessly.', correct: 'True', distractors: ['False'], explanation: 'Wi-Fi uses radio waves (IEEE 802.11) for wireless local networking.', format: 'true_false', tfCorrect: true },

  // MEDIUM (Intermediate concepts & reasoning)
  { topic: 'DSA', diff: 'medium', prompt: 'Worst-case time complexity of binary search on a sorted array of n items?', correct: 'O(log n)', distractors: ['O(n)', 'O(n log n)', 'O(1)'], explanation: 'Binary search halves the remaining search space at each step.' },
  { topic: 'DSA', diff: 'medium', prompt: 'Average-case lookup time in a hash table with low collisions?', correct: 'O(1)', distractors: ['O(log n)', 'O(n)', 'O(n²)'], explanation: 'Hash functions map keys directly to buckets for constant-time average access.' },
  { topic: 'DSA', diff: 'medium', prompt: 'Which traversal of a Binary Search Tree outputs keys in sorted order?', correct: 'Inorder', distractors: ['Preorder', 'Postorder', 'Level-order'], explanation: 'Inorder visits Left → Root → Right, yielding ascending order in a BST.' },
  { topic: 'Operating Systems', diff: 'medium', prompt: 'Which component picks which ready process gets the CPU next?', correct: 'CPU Scheduler', distractors: ['Linker', 'Compiler', 'Loader'], explanation: 'The scheduler assigns CPU time using policies such as Round Robin or MLFQ.' },
  { topic: 'Operating Systems', diff: 'medium', prompt: 'Which is NOT one of Coffman’s four deadlock conditions?', correct: 'Preemption', distractors: ['Mutual Exclusion', 'Hold and Wait', 'Circular Wait'], explanation: 'Deadlock requires NO preemption alongside Mutual Exclusion, Hold & Wait, and Circular Wait.' },
  { topic: 'DBMS', diff: 'medium', prompt: 'Which SQL clause filters groups AFTER aggregation with GROUP BY?', correct: 'HAVING', distractors: ['WHERE', 'ORDER BY', 'LIMIT'], explanation: 'WHERE filters rows before grouping; HAVING filters aggregated groups.' },
  { topic: 'DBMS', diff: 'medium', prompt: 'In ACID database transactions, what does "I" stand for?', correct: 'Isolation', distractors: ['Integrity', 'Indexing', 'Immutability'], explanation: 'Isolation keeps concurrent transactions from seeing each other’s partial updates.' },
  { topic: 'Networks', diff: 'medium', prompt: 'Which transport protocol guarantees reliable, ordered delivery?', correct: 'TCP', distractors: ['UDP', 'ICMP', 'ARP'], explanation: 'TCP uses sequence numbers, ACKs, and retransmission for reliability.' },
  { topic: 'Networks', diff: 'medium', prompt: 'At which OSI layer does an IP router operate?', correct: 'Layer 3 (Network)', distractors: ['Layer 2 (Data Link)', 'Layer 4 (Transport)', 'Layer 7 (Application)'], explanation: 'Routers inspect IP addresses to forward packets across networks at Layer 3.' },
  { topic: 'Fundamentals', diff: 'medium', prompt: 'What is the decimal value of the binary number 1011?', correct: '11', distractors: ['9', '13', '10'], explanation: '8 + 0 + 2 + 1 = 11.' },

  // HARD (Advanced algorithms & systems)
  { topic: 'DSA', diff: 'hard', prompt: 'Which shortest-path algorithm supports negative edge weights (no negative cycles)?', correct: 'Bellman-Ford', distractors: ['Dijkstra', 'Prim', 'BFS'], explanation: 'Bellman-Ford relaxes all edges V−1 times and can detect negative cycles.' },
  { topic: 'DSA', diff: 'hard', prompt: 'What is the worst-case time complexity of Merge Sort?', correct: 'O(n log n)', distractors: ['O(n²)', 'O(n)', 'O(log n)'], explanation: 'Merge Sort always splits in half (log n levels) and merges linearly (n per level).' },
  { topic: 'Operating Systems', diff: 'hard', prompt: 'What is Thrashing in virtual memory systems?', correct: 'CPU spends more time swapping pages than executing', distractors: ['Cache hit rate hits 100%', 'Threads run with zero context switches', 'RAM doubles automatically'], explanation: 'When the active working set exceeds physical RAM, constant page faults stall execution.' },
  { topic: 'DBMS', diff: 'hard', prompt: 'Which normal form eliminates transitive dependencies of non-key attributes?', correct: '3NF', distractors: ['1NF', '2NF', 'UNF'], explanation: 'Third Normal Form removes dependencies between non-key columns.' },
  { topic: 'Networks', diff: 'hard', prompt: 'How many messages are exchanged in the TCP connection-establishment handshake?', correct: '3 (SYN, SYN-ACK, ACK)', distractors: ['2', '4', '1'], explanation: 'TCP uses a three-way handshake to synchronize sequence numbers on both sides.' },
  { topic: 'Fundamentals', diff: 'hard', prompt: 'Which technique lets a CPU execute multiple instruction stages simultaneously?', correct: 'Pipelining', distractors: ['Defragmentation', 'Virtualization', 'Paging'], explanation: 'Instruction pipelining overlaps fetch, decode, execute, and write-back stages across cycles.' },
];

// ════════════════════════════════════════════════════════════════════════════
// PROGRAMMING — Truly beginner Easy through advanced Hard
// ════════════════════════════════════════════════════════════════════════════
const PROGRAMMING_CONCEPTS: ConceptItem[] = [
  // EASY (Beginner syntax, variables, loops, print)
  { topic: 'Logic', diff: 'easy', prompt: 'What is a variable in programming?', correct: 'A named container that stores a value', distractors: ['A type of monitor', 'An internet cable', 'A permanent error'], explanation: 'Variables label data in memory so a program can read and update it.' },
  { topic: 'Logic', diff: 'easy', prompt: 'Which loop repeats code while a condition stays true?', correct: 'while loop', distractors: ['if statement', 'import', 'return'], explanation: 'A `while` loop runs its body repeatedly as long as its condition evaluates to true.' },
  { topic: 'Logic', diff: 'easy', prompt: 'What is a "bug" in software?', correct: 'An error that causes wrong behavior or crashes', distractors: ['A fast computer chip', 'A keyboard shortcut', 'A backup copy'], explanation: 'Debugging is the process of finding and fixing errors in code.' },
  { topic: 'Logic', diff: 'easy', prompt: 'True or False: Comments in code are ignored by the computer when running the program.', correct: 'True', distractors: ['False'], explanation: 'Comments exist solely to explain code to humans.', format: 'true_false', tfCorrect: true },
  { topic: 'Python', diff: 'easy', prompt: 'Which Python function displays output on the screen?', correct: 'print()', distractors: ['show()', 'echo()', 'display()'], explanation: '`print(...)` writes text or values to standard output in Python.' },
  { topic: 'Python', diff: 'easy', prompt: 'What is the output of `print(2 + 3)` in Python?', correct: '5', distractors: ['23', '2 + 3', 'Error'], explanation: '`2 + 3` adds two integers, printing `5`.' },
  { topic: 'Python', diff: 'easy', prompt: 'Which symbol starts a single-line comment in Python?', correct: '#', distractors: ['//', '/*', '--'], explanation: 'Python treats everything after `#` on a line as a comment.' },
  { topic: 'Python', diff: 'easy', prompt: 'What data type is `"hello"` in Python?', correct: 'str (string)', distractors: ['int (integer)', 'bool (boolean)', 'float'], explanation: 'Text enclosed in quotes is a string (`str`).' },
  { topic: 'C', diff: 'easy', prompt: 'Which function is the starting point of every C program?', correct: 'main()', distractors: ['start()', 'run()', 'init()'], explanation: 'Program execution in C always begins inside `main()`.' },
  { topic: 'C', diff: 'easy', prompt: 'Which character ends most statements in C?', correct: '; (semicolon)', distractors: [': (colon)', '. (period)', ', (comma)'], explanation: 'C uses semicolons to terminate statements.' },
  { topic: 'C', diff: 'easy', prompt: 'Which C data type stores whole numbers like 42?', correct: 'int', distractors: ['char', 'float', 'void'], explanation: '`int` stores integer (whole) values.' },
  { topic: 'C++', diff: 'easy', prompt: 'Which object prints text to the console in C++?', correct: 'std::cout', distractors: ['std::cin', 'print()', 'console.log'], explanation: '`std::cout << "Hello";` writes output to standard output in C++.' },
  { topic: 'C++', diff: 'easy', prompt: 'True or False: `//` starts a single-line comment in both C and C++.', correct: 'True', distractors: ['False'], explanation: 'Both C++ and modern C (C99+) support `//` single-line comments.', format: 'true_false', tfCorrect: true },
  { topic: 'Java', diff: 'easy', prompt: 'Which statement prints a line in Java?', correct: 'System.out.println()', distractors: ['print()', 'cout <<', 'echo()'], explanation: '`System.out.println(...)` outputs text followed by a newline in Java.' },
  { topic: 'Java', diff: 'easy', prompt: 'Which data type stores true or false values in Java?', correct: 'boolean', distractors: ['int', 'String', 'char'], explanation: 'In Java, `boolean` holds only `true` or `false`.' },
  { topic: 'Problem Solving', diff: 'easy', prompt: 'To check if an integer `n` is even, which condition is correct?', correct: 'n % 2 == 0', distractors: ['n / 2 == 0', 'n + 2 == 0', 'n * 2 == 0'], explanation: 'The modulo operator `%` gives the remainder; even numbers leave remainder 0 when divided by 2.' },
  { topic: 'Problem Solving', diff: 'easy', prompt: 'What is the output of `x = 4; x = x + 1`?', correct: '5', distractors: ['4', '1', '41'], explanation: 'First `x + 1` computes 5, then that value is stored back into `x`.' },

  // MEDIUM (Intermediate concepts, tracing, data structures in languages)
  { topic: 'Python', diff: 'medium', prompt: 'What is the output of `len([1, 2, [3, 4]])` in Python?', correct: '3', distractors: ['4', '2', '5'], explanation: 'The inner list `[3, 4]` counts as one single element of the outer list.' },
  { topic: 'Python', diff: 'medium', prompt: 'What is the output of `[x*x for x in range(4) if x % 2 == 1]`?', correct: '[1, 9]', distractors: ['[0, 4]', '[1, 4, 9]', '[9]'], explanation: 'Odd values in range(4) are 1 and 3; squaring them produces `[1, 9]`.' },
  { topic: 'C', diff: 'medium', prompt: 'Which operator gets the memory address of a variable in C?', correct: '&', distractors: ['*', '->', '%'], explanation: 'Unary `&` (address-of) returns a pointer to the variable.' },
  { topic: 'C', diff: 'medium', prompt: 'What does `sizeof(char)` always evaluate to in C?', correct: '1', distractors: ['2', '4', '8'], explanation: 'By the C standard, `sizeof(char)` is guaranteed to be 1 byte.' },
  { topic: 'C++', diff: 'medium', prompt: 'Why should a polymorphic base class declare its destructor `virtual`?', correct: 'So deleting via base pointer runs derived destructor', distractors: ['To speed up loops', 'To prevent variables', 'To allow two main() functions'], explanation: 'Without a virtual destructor, derived cleanup is skipped, causing leaks/UB.' },
  { topic: 'Java', diff: 'medium', prompt: 'Which keyword prevents a class from being inherited in Java?', correct: 'final', distractors: ['static', 'private', 'void'], explanation: 'A `final` class cannot be subclassed.' },
  { topic: 'Java', diff: 'medium', prompt: 'In Java, which operator checks value equality for Strings safely?', correct: '.equals()', distractors: ['==', '=', '!='], explanation: '`==` compares object references; `.equals()` compares actual characters.' },
  { topic: 'Logic', diff: 'medium', prompt: 'What is the output of a recursive function that has no base case?', correct: 'Stack overflow / infinite recursion', distractors: ['Returns 0', 'Runs once', 'Skips automatically'], explanation: 'Every recursive function needs a base case to terminate the call stack.' },
  { topic: 'Problem Solving', diff: 'medium', prompt: 'What is the time complexity of reversing an array of length n in place?', correct: 'O(n)', distractors: ['O(1)', 'O(log n)', 'O(n²)'], explanation: 'Two pointers swap elements from both ends toward the center in n/2 steps.' },

  // HARD (Advanced internals, memory, complexity, bit manipulation)
  { topic: 'Logic', diff: 'hard', prompt: 'For a positive power-of-two integer `x`, what does `x & (x - 1)` equal?', correct: '0', distractors: ['1', 'x / 2', '−1'], explanation: 'A power of 2 has a single 1-bit; subtracting 1 flips it and sets lower bits, so AND gives 0.' },
  { topic: 'C++', diff: 'hard', prompt: 'Which C++ smart pointer gives exclusive ownership with zero ref-count overhead?', correct: 'std::unique_ptr', distractors: ['std::shared_ptr', 'std::weak_ptr', 'raw void*'], explanation: '`std::unique_ptr` is move-only and automatically frees memory on scope exit.' },
  { topic: 'Problem Solving', diff: 'hard', prompt: 'Extra space complexity of iterative singly linked list reversal?', correct: 'O(1)', distractors: ['O(log n)', 'O(n)', 'O(n²)'], explanation: 'Only three pointers (`prev`, `curr`, `next`) are required.' },
  { topic: 'Python', diff: 'hard', prompt: 'In Python, what is the difference between `is` and `==`?', correct: '`is` checks identity; `==` checks value equality', distractors: ['They are identical', '`is` compares lengths', '`==` compares addresses'], explanation: '`is` compares `id(a) == id(b)`, while `==` invokes `__eq__`.' },
  { topic: 'Java', diff: 'hard', prompt: 'Worst-case lookup time of `HashMap.get()` in Java 8+ when a bucket treeifies?', correct: 'O(log n)', distractors: ['O(n²)', 'O(n)', 'O(1)'], explanation: 'Java 8 converts oversized hash buckets into red-black trees.' },
  { topic: 'C', diff: 'hard', prompt: 'What is undefined behavior if you use memory after calling `free(ptr)`?', correct: 'Use-after-free', distractors: ['Automatic garbage collection', 'Safe zeroing', 'Compile-time guarantee'], explanation: 'Accessing freed heap memory (a dangling pointer) causes memory corruption or crashes.' },
];

// ════════════════════════════════════════════════════════════════════════════
// QUANTITATIVE FINANCE — Easy mental math & basics through Hard risk/linalg
// ════════════════════════════════════════════════════════════════════════════
const QUANT_CONCEPTS: ConceptItem[] = [
  // EASY (Beginner money, profit, percentage, coin flips)
  { topic: 'Mental Arithmetic', diff: 'easy', prompt: 'What does "profit" mean in simple terms?', correct: 'Selling price minus cost price', distractors: ['Total money spent', 'Taxes owed', 'Money borrowed'], explanation: 'Profit is positive gain: Revenue (or Selling Price) − Cost.' },
  { topic: 'Mental Arithmetic', diff: 'easy', prompt: 'If you invest ₹100 and earn ₹10, what is your total amount?', correct: '₹110', distractors: ['₹90', '₹10', '₹1000'], explanation: 'Total = Principal + Profit = ₹100 + ₹10 = ₹110.' },
  { topic: 'Probability', diff: 'easy', prompt: 'Probability of an impossible event is:', correct: '0', distractors: ['1', '0.5', '−1'], explanation: 'Probabilities range from 0 (impossible) to 1 (certain).' },
  { topic: 'Probability', diff: 'easy', prompt: 'If chance of rain is 30%, what is the chance it does NOT rain?', correct: '70%', distractors: ['30%', '50%', '130%'], explanation: 'Complementary probability = 100% − 30% = 70%.' },
  { topic: 'Statistics', diff: 'easy', prompt: 'What is the average (mean) of 10 and 20?', correct: '15', distractors: ['10', '20', '30'], explanation: '(10 + 20) ÷ 2 = 15.' },
  { topic: 'Risk', diff: 'easy', prompt: 'True or False: Higher potential return usually comes with higher risk.', correct: 'True', distractors: ['False'], explanation: 'Investors demand higher expected return to compensate for greater uncertainty.', format: 'true_false', tfCorrect: true },
  { topic: 'Risk', diff: 'easy', prompt: 'What does diversifying a portfolio mean?', correct: 'Spreading money across different assets', distractors: ['Putting all money in one stock', 'Borrowing extra cash', 'Selling everything daily'], explanation: 'Diversification reduces exposure to any single asset failing.' },
  { topic: 'Expected Value', diff: 'easy', prompt: 'You flip a fair coin: win ₹10 on Heads, ₹0 on Tails. Expected payout?', correct: '₹5', distractors: ['₹10', '₹0', '₹2'], explanation: 'EV = 0.5 × 10 + 0.5 × 0 = ₹5.' },
  { topic: 'Linear Algebra', diff: 'easy', prompt: 'How many rows and columns does a 2×3 matrix have?', correct: '2 rows, 3 columns', distractors: ['3 rows, 2 columns', '6 rows', '5 columns'], explanation: 'Matrix dimensions are always written as Rows × Columns.' },

  // MEDIUM
  { topic: 'Expected Value', diff: 'medium', prompt: 'A fair 6-sided die pays its face value in ₹. Expected payout?', correct: '₹3.50', distractors: ['₹3.00', '₹4.00', '₹2.50'], explanation: 'E[X] = (1+2+3+4+5+6)/6 = 21/6 = 3.5.' },
  { topic: 'Probability', diff: 'medium', prompt: 'Two fair coins are tossed. Probability of at least one Head?', correct: '3/4', distractors: ['1/2', '1/4', '2/3'], explanation: 'Only TT fails (1/4), so P(≥1 Head) = 1 − 1/4 = 3/4.' },
  { topic: 'Risk', diff: 'medium', prompt: 'Which ratio measures excess return per unit of total volatility?', correct: 'Sharpe Ratio', distractors: ['Beta', 'Alpha', 'Volume'], explanation: 'Sharpe = (E[R] − Rf) / σ.' },
  { topic: 'Linear Algebra', diff: 'medium', prompt: 'What is the determinant of [[a, b], [c, d]]?', correct: 'ad − bc', distractors: ['ab − cd', 'ac − bd', 'a + d'], explanation: 'det([[a,b],[c,d]]) = ad − bc.' },
  { topic: 'Statistics', diff: 'medium', prompt: 'For independent random variables X and Y, Var(X + Y) equals:', correct: 'Var(X) + Var(Y)', distractors: ['Var(X) − Var(Y)', 'Var(X) · Var(Y)', '0'], explanation: 'Zero covariance means variances add linearly.' },

  // HARD
  { topic: 'Probability', diff: 'hard', prompt: 'Expected number of fair coin flips until you see the first Head?', correct: '2', distractors: ['1', '1.5', '3'], explanation: 'Geometric(p = 0.5) has expected value 1/p = 2.' },
  { topic: 'Linear Algebra', diff: 'hard', prompt: 'If a square matrix A has an eigenvalue λ = 0, then A must be:', correct: 'Singular (non-invertible)', distractors: ['Orthogonal', 'Positive definite', 'Identity'], explanation: 'det(A) equals the product of eigenvalues; if one is 0, det(A) = 0.' },
  { topic: 'Risk', diff: 'hard', prompt: 'If a portfolio gains +50% on day 1 and loses −50% on day 2, net return is:', correct: '−25%', distractors: ['0%', '−10%', '+12.5%'], explanation: '1.5 × 0.5 = 0.75 → net loss of 25% (volatility drag).' },
  { topic: 'Expected Value', diff: 'hard', prompt: 'Fair coin tossed until 2 Heads appear in total. Expected flips?', correct: '4', distractors: ['2', '3', '6'], explanation: 'Negative Binomial / sum of two Geometric(0.5): 2 + 2 = 4 flips.' },
];

// ════════════════════════════════════════════════════════════════════════════
// MATCHING BANK — Strictly tiered by difficulty!
// ════════════════════════════════════════════════════════════════════════════
const MATCHING_BANK: Record<SubjectSlug, { topic: string; diff: Difficulty; prompt: string; pairs: [string, string][]; explanation: string }[]> = {
  math: [
    { topic: 'Geometry', diff: 'easy', prompt: 'Match each shape with its number of sides.', pairs: [['Triangle', '3'], ['Square', '4'], ['Pentagon', '5'], ['Hexagon', '6']], explanation: 'Basic polygon side counts.' },
    { topic: 'Calculus', diff: 'medium', prompt: 'Match each function with its derivative.', pairs: [['x²', '2x'], ['sin(x)', 'cos(x)'], ['eˣ', 'eˣ'], ['ln(x)', '1/x']], explanation: 'Standard differentiation rules.' },
    { topic: 'Geometry', diff: 'hard', prompt: 'Match each 3D solid with its volume formula.', pairs: [['Cube', 's³'], ['Sphere', '⁴⁄₃πr³'], ['Cylinder', 'πr²h'], ['Cone', '⅓πr²h']], explanation: 'Standard 3D volume formulas.' },
  ],
  physics: [
    { topic: 'Formulas', diff: 'easy', prompt: 'Match each quantity with its SI unit.', pairs: [['Force', 'Newton'], ['Mass', 'Kilogram'], ['Time', 'Second'], ['Energy', 'Joule']], explanation: 'Basic SI units used in physics.' },
    { topic: 'Electricity', diff: 'medium', prompt: 'Match each electrical relation with its formula.', pairs: [['Ohm’s Law', 'V = IR'], ['Power', 'P = VI'], ['Charge', 'Q = It'], ['Capacitance', 'C = Q/V']], explanation: 'Fundamental DC circuit formulas.' },
    { topic: 'Thermodynamics', diff: 'hard', prompt: 'Match each thermodynamic process with what stays constant.', pairs: [['Isothermal', 'Temperature'], ['Isobaric', 'Pressure'], ['Isochoric', 'Volume'], ['Adiabatic', 'No heat transfer']], explanation: 'Four classic ideal-gas processes.' },
  ],
  cs: [
    { topic: 'Fundamentals', diff: 'easy', prompt: 'Match each computer part with its basic role.', pairs: [['CPU', 'Processes instructions'], ['RAM', 'Temporary memory'], ['SSD', 'Permanent storage'], ['GPU', 'Graphics processing']], explanation: 'Core hardware components of a computer.' },
    { topic: 'Networks', diff: 'medium', prompt: 'Match each protocol with its default port.', pairs: [['HTTP', '80'], ['HTTPS', '443'], ['SSH', '22'], ['DNS', '53']], explanation: 'Well-known transport ports.' },
    { topic: 'DSA', diff: 'hard', prompt: 'Match each algorithm with its worst-case time complexity.', pairs: [['Binary Search', 'O(log n)'], ['Merge Sort', 'O(n log n)'], ['Bellman-Ford', 'O(VE)'], ['Bubble Sort', 'O(n²)']], explanation: 'Asymptotic worst-case complexities.' },
  ],
  programming: [
    { topic: 'Python', diff: 'easy', prompt: 'Match each basic Python item with its meaning.', pairs: [['print()', 'Display output'], ['#', 'Comment'], ['int', 'Whole number'], ['str', 'Text value']], explanation: 'First-day Python fundamentals.' },
    { topic: 'Python', diff: 'medium', prompt: 'Match each Python collection with its literal.', pairs: [['list', '[1, 2]'], ['tuple', '(1, 2)'], ['dict', '{"a": 1}'], ['set', '{1, 2}']], explanation: 'Core Python data structures.' },
    { topic: 'C', diff: 'hard', prompt: 'Match each C memory keyword/function with its role.', pairs: [['malloc', 'Allocate heap'], ['free', 'Release heap'], ['sizeof', 'Compile-time bytes'], ['const', 'Read-only']], explanation: 'Key C memory concepts.' },
  ],
  quant: [
    { topic: 'Mental Arithmetic', diff: 'easy', prompt: 'Match each finance term with its simple meaning.', pairs: [['Profit', 'Gain earned'], ['Loss', 'Money lost'], ['Principal', 'Starting amount'], ['Revenue', 'Total sales']], explanation: 'Basic financial vocabulary.' },
    { topic: 'Risk', diff: 'medium', prompt: 'Match each metric with what it measures.', pairs: [['Variance', 'Squared spread'], ['Sharpe', 'Risk-adjusted return'], ['Beta', 'Market sensitivity'], ['Covariance', 'Joint movement']], explanation: 'Portfolio risk metrics.' },
    { topic: 'Probability', diff: 'hard', prompt: 'Match each distribution with its model use.', pairs: [['Bernoulli', 'Single trial'], ['Binomial', 'Successes in n'], ['Poisson', 'Rare counts'], ['Normal', 'Bell curve']], explanation: 'Core probability distributions.' },
  ],
};

// ── Subject Generators (strict difficulty isolation!) ──
function makeConceptQ(id: string, rng: () => number, subject: SubjectSlug, difficulty: Difficulty, item: ConceptItem): VerifiedQuestion {
  const xpReward = DIFFICULTY_XP[difficulty];
  if (item.format === 'true_false') {
    return {
      id,
      subject,
      topic: item.topic,
      difficulty,
      format: 'true_false',
      prompt: item.prompt,
      correctBoolean: item.tfCorrect ?? item.correct === 'True',
      explanation: item.explanation,
      xpReward,
    };
  }
  const { options, correctOptionId } = makeMcqOptions(rng, item.correct, item.distractors);
  return { id, subject, topic: item.topic, difficulty, format: 'mcq', prompt: item.prompt, options, correctOptionId, explanation: item.explanation, xpReward };
}

function makeMatchingQ(id: string, rng: () => number, subject: SubjectSlug, difficulty: Difficulty): VerifiedQuestion {
  const pool = MATCHING_BANK[subject].filter((m) => m.diff === difficulty);
  const item = pool.length ? pick(rng, pool) : MATCHING_BANK[subject][0];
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
    xpReward: DIFFICULTY_XP[difficulty],
  };
}

function generateMath(id: string, rng: () => number, difficulty: Difficulty, preferFormat?: QuestionFormat): VerifiedQuestion {
  const xpReward = DIFFICULTY_XP[difficulty];
  if (preferFormat === 'matching') return makeMatchingQ(id, rng, 'math', difficulty);

  // Mix concept questions with procedural math (strictly same difficulty)
  const concepts = MATH_CONCEPTS.filter((c) => c.diff === difficulty);
  if (concepts.length && preferFormat !== 'numerical' && rng() < 0.25) {
    return makeConceptQ(id, rng, 'math', difficulty, pick(rng, concepts));
  }

  const mode = Math.floor(rng() * 5);
  if (difficulty === 'easy') {
    if (mode === 0) {
      const a = randInt(rng, 5, 45);
      const b = randInt(rng, 5, 35);
      const ans = a + b;
      const { options, correctOptionId } = makeMcqOptions(rng, String(ans), [String(ans + 10), String(ans - 5), String(ans + 2)]);
      return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: 'mcq', prompt: `What is ${a} + ${b}?`, options, correctOptionId, explanation: `${a} + ${b} = ${ans}.`, xpReward };
    }
    if (mode === 1) {
      const a = randInt(rng, 2, 12);
      const b = randInt(rng, 2, 10);
      return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: 'numerical', prompt: `Calculate: ${a} × ${b}`, correctNumeric: a * b, numericTolerance: 0, explanation: `${a} × ${b} = ${a * b}.`, xpReward };
    }
    if (mode === 2) {
      const pct = pick(rng, [10, 20, 25, 50]);
      const base = pick(rng, [40, 80, 100, 200, 400]);
      const ans = (pct * base) / 100;
      const { options, correctOptionId } = makeMcqOptions(rng, String(ans), [String(ans + 10), String(Math.max(1, ans - 5)), String(ans * 2)]);
      return { id, subject: 'math', topic: 'Percentages', difficulty, format: 'mcq', prompt: `What is ${pct}% of ${base}?`, options, correctOptionId, explanation: `${pct}% of ${base} = (${pct}/100) × ${base} = ${ans}.`, xpReward };
    }
    if (mode === 3) {
      const x = randInt(rng, 2, 15);
      const c = randInt(rng, 2, 12);
      return { id, subject: 'math', topic: 'Algebra', difficulty, format: 'numerical', prompt: `Solve for x: x + ${c} = ${x + c}`, correctNumeric: x, numericTolerance: 0, explanation: `Subtract ${c} from both sides: x = ${x + c} − ${c} = ${x}.`, xpReward };
    }
    const n = randInt(rng, 2, 12);
    const claim = rng() > 0.45 ? n * n : n * n + pick(rng, [1, 2, -1]);
    return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: 'true_false', prompt: `True or False: ${n}² = ${claim}`, correctBoolean: claim === n * n, explanation: `${n} × ${n} = ${n * n}.`, xpReward };
  }

  if (difficulty === 'medium') {
    if (mode === 0) {
      const r1 = randInt(rng, 2, 9);
      const r2 = randInt(rng, 2, 9);
      const b = r1 + r2;
      const c = r1 * r2;
      return { id, subject: 'math', topic: 'Algebra', difficulty, format: 'numerical', prompt: `Find the larger root of x² − ${b}x + ${c} = 0`, correctNumeric: Math.max(r1, r2), numericTolerance: 0, explanation: `(x − ${r1})(x − ${r2}) = 0 → roots ${r1} and ${r2}.`, xpReward };
    }
    if (mode === 1) {
      const a = randInt(rng, 2, 6);
      const n = randInt(rng, 2, 4);
      const x = randInt(rng, 1, 3);
      const ans = a * n * Math.pow(x, n - 1);
      const { options, correctOptionId } = makeMcqOptions(rng, String(ans), [String(a * Math.pow(x, n - 1)), String(ans + a), String(Math.max(1, ans - n))]);
      return { id, subject: 'math', topic: 'Calculus', difficulty, format: 'mcq', prompt: `If f(x) = ${a}x^${n}, what is f′(${x})?`, options, correctOptionId, explanation: `f′(x) = ${a * n}x^${n - 1}. At x = ${x}, f′(${x}) = ${ans}.`, xpReward };
    }
    if (mode === 2) {
      const k = randInt(rng, 2, 9);
      const p = randInt(rng, 2, 5);
      const q = randInt(rng, 3, 6);
      return { id, subject: 'math', topic: 'Ratios', difficulty, format: 'numerical', prompt: `Split ${k * (p + q)} in the ratio ${p}:${q}. First share?`, correctNumeric: k * p, numericTolerance: 0, explanation: `One part = ${k}. First share = ${k} × ${p} = ${k * p}.`, xpReward };
    }
    if (mode === 3) {
      const nums = [randInt(rng, 4, 18), randInt(rng, 6, 22), randInt(rng, 8, 26), randInt(rng, 10, 28), randInt(rng, 12, 30)];
      const mean = nums.reduce((s, v) => s + v, 0) / nums.length;
      return { id, subject: 'math', topic: 'Statistics', difficulty, format: 'numerical', prompt: `Find the mean of: ${nums.join(', ')}`, correctNumeric: mean, numericTolerance: 0.05, explanation: `Sum = ${nums.reduce((s, v) => s + v, 0)}; divided by 5 = ${mean}.`, xpReward };
    }
    const base = randInt(rng, 12, 29);
    const mult = randInt(rng, 11, 18);
    return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: 'numerical', prompt: `Compute: ${base} × ${mult}`, correctNumeric: base * mult, numericTolerance: 0, explanation: `${base} × ${mult} = ${base * mult}.`, xpReward };
  }

  // HARD
  if (mode === 0) {
    const a = randInt(rng, 2, 6);
    const b = randInt(rng, 1, 5);
    const upper = randInt(rng, 2, 3);
    const fracNum = a * upper ** 3 + 3 * b * upper;
    const g = gcd(fracNum, 3);
    const correctStr = g === 3 ? String(fracNum / 3) : `${fracNum / g}/3`;
    const { options, correctOptionId } = makeMcqOptions(rng, correctStr, [`${fracNum + 2}/3`, `${Math.max(1, fracNum - 3)}/3`, String(Math.round(fracNum / 3) + 2)]);
    return { id, subject: 'math', topic: 'Calculus', difficulty, format: 'mcq', prompt: `Evaluate ∫₀^${upper} (${a}x² + ${b}) dx`, options, correctOptionId, explanation: `[(${a}/3)x³ + ${b}x] from 0 to ${upper} = ${correctStr}.`, xpReward };
  }
  if (mode === 1) {
    const base = pick(rng, [2, 3, 5, 7]);
    const exp = randInt(rng, 21, 95);
    const mod = pick(rng, [5, 7, 11]);
    let ans = 1, b = base % mod, e = exp;
    while (e > 0) {
      if (e & 1) ans = (ans * b) % mod;
      b = (b * b) % mod;
      e >>= 1;
    }
    const { options, correctOptionId } = makeMcqOptions(rng, String(ans), [String((ans + 1) % mod), String((ans + 2) % mod), String((ans + 3) % mod)]);
    return { id, subject: 'math', topic: 'Arithmetic', difficulty, format: 'mcq', prompt: `What is ${base}^${exp} mod ${mod}?`, options, correctOptionId, explanation: `By modular exponentiation, ${base}^${exp} ≡ ${ans} (mod ${mod}).`, xpReward };
  }
  if (mode === 2) {
    const n = randInt(rng, 5, 8);
    const k = randInt(rng, 2, 3);
    const fact = (m: number): number => (m <= 1 ? 1 : m * fact(m - 1));
    const ans = fact(n) / (fact(k) * fact(n - k));
    return { id, subject: 'math', topic: 'Probability', difficulty, format: 'numerical', prompt: `Compute the binomial coefficient C(${n}, ${k})`, correctNumeric: ans, numericTolerance: 0, explanation: `${n}! / (${k}! · ${n - k}!) = ${ans}.`, xpReward };
  }
  const a = randInt(rng, 2, 7), b = randInt(rng, 1, 6), c = randInt(rng, 2, 7), d = randInt(rng, 1, 6);
  const det = a * d - b * c;
  return { id, subject: 'math', topic: 'Algebra', difficulty, format: 'numerical', prompt: `Determinant of [[${a}, ${b}], [${c}, ${d}]]?`, correctNumeric: det, numericTolerance: 0, explanation: `det = (${a})(${d}) − (${b})(${c}) = ${det}.`, xpReward };
}

function generatePhysics(id: string, rng: () => number, difficulty: Difficulty, preferFormat?: QuestionFormat): VerifiedQuestion {
  const xpReward = DIFFICULTY_XP[difficulty];
  if (preferFormat === 'matching') return makeMatchingQ(id, rng, 'physics', difficulty);

  // Concept questions strictly filtered by exact difficulty
  const pool = PHYSICS_CONCEPTS.filter((c) => c.diff === difficulty);
  if (preferFormat !== 'numerical' && rng() < 0.72) {
    return makeConceptQ(id, rng, 'physics', difficulty, pick(rng, pool));
  }

  if (difficulty === 'easy') {
    if (rng() < 0.5) {
      const d = randInt(rng, 2, 10) * 10;
      const t = pick(rng, [2, 4, 5, 10]);
      return { id, subject: 'physics', topic: 'Mechanics', difficulty, format: 'numerical', prompt: `A car travels ${d} m in ${t} s. What is its speed (m/s)?`, correctNumeric: d / t, numericTolerance: 0, explanation: `Speed = distance ÷ time = ${d} ÷ ${t} = ${d / t} m/s.`, xpReward };
    }
    const m = randInt(rng, 1, 10);
    const a = randInt(rng, 2, 6);
    return { id, subject: 'physics', topic: 'Mechanics', difficulty, format: 'numerical', prompt: `Force needed (N) to accelerate a ${m} kg mass at ${a} m/s²?`, correctNumeric: m * a, numericTolerance: 0, explanation: `F = m × a = ${m} × ${a} = ${m * a} N.`, xpReward };
  }
  if (difficulty === 'medium') {
    const m = randInt(rng, 2, 8) * 2;
    const v = randInt(rng, 3, 10);
    const ke = 0.5 * m * v * v;
    return { id, subject: 'physics', topic: 'Mechanics', difficulty, format: 'numerical', prompt: `Kinetic energy (J) of a ${m} kg mass moving at ${v} m/s?`, correctNumeric: ke, numericTolerance: 0, explanation: `KE = ½mv² = 0.5 × ${m} × ${v}² = ${ke} J.`, xpReward };
  }
  const r = pick(rng, [4, 6, 12, 20]);
  const v = pick(rng, [12, 24, 36, 48]);
  const power = (v * v) / (r / 2);
  return { id, subject: 'physics', topic: 'Electricity', difficulty, format: 'numerical', prompt: `Two ${r} Ω resistors in parallel across ${v} V. Total power (W)?`, correctNumeric: power, numericTolerance: 0.1, explanation: `Req = ${r / 2} Ω, so P = V² / Req = ${power} W.`, xpReward };
}

function generateQuant(id: string, rng: () => number, difficulty: Difficulty, preferFormat?: QuestionFormat): VerifiedQuestion {
  const xpReward = DIFFICULTY_XP[difficulty];
  if (preferFormat === 'matching') return makeMatchingQ(id, rng, 'quant', difficulty);

  const pool = QUANT_CONCEPTS.filter((c) => c.diff === difficulty);
  if (preferFormat !== 'numerical' && rng() < 0.65) {
    return makeConceptQ(id, rng, 'quant', difficulty, pick(rng, pool));
  }

  if (difficulty === 'easy') {
    const pct = pick(rng, [10, 20, 25, 50]);
    const base = pick(rng, [100, 200, 400, 500, 800]);
    const ans = (pct * base) / 100;
    return { id, subject: 'quant', topic: 'Mental Arithmetic', difficulty, format: 'numerical', prompt: `What is ${pct}% of ${base}?`, correctNumeric: ans, numericTolerance: 0, explanation: `${pct}% of ${base} = ${ans}.`, xpReward };
  }
  if (difficulty === 'medium') {
    const pWin = pick(rng, [25, 40, 50, 60]);
    const gain = randInt(rng, 40, 120);
    const loss = randInt(rng, 20, 60);
    const ev = Math.round(((pWin / 100) * gain - ((100 - pWin) / 100) * loss) * 100) / 100;
    return { id, subject: 'quant', topic: 'Expected Value', difficulty, format: 'numerical', prompt: `Game pays +${gain} (${pWin}% chance) or −${loss}. Expected value?`, correctNumeric: ev, numericTolerance: 0.05, explanation: `EV = ${pWin / 100}(${gain}) − ${(100 - pWin) / 100}(${loss}) = ${ev}.`, xpReward };
  }
  const up = pick(rng, [10, 20, 25, 40, 50]);
  const reqDown = Math.round((1 - 1 / (1 + up / 100)) * 1000) / 10;
  const { options, correctOptionId } = makeMcqOptions(rng, `${reqDown}%`, [`${up}%`, `${Math.round(reqDown + 5)}%`, `${Math.round(reqDown / 2)}%`]);
  return { id, subject: 'quant', topic: 'Risk', difficulty, format: 'mcq', prompt: `An asset rises +${up}%. What drop returns it to break-even?`, options, correctOptionId, explanation: `Required drop = 1 − 1/${(1 + up / 100).toFixed(2)} = ${reqDown}%.`, xpReward };
}

function generateConceptSubject(id: string, rng: () => number, subject: 'cs' | 'programming', difficulty: Difficulty, preferFormat?: QuestionFormat): VerifiedQuestion {
  if (preferFormat === 'matching') return makeMatchingQ(id, rng, subject, difficulty);
  const bank = subject === 'cs' ? CS_CONCEPTS : PROGRAMMING_CONCEPTS;
  const pool = bank.filter((c) => c.diff === difficulty);
  return makeConceptQ(id, rng, subject, difficulty, pick(rng, pool));
}

export function buildVerifiedQuestion(id: string): VerifiedQuestion {
  const parts = id.split(':');
  const subject = (parts[1] || 'math') as SubjectSlug;
  const difficulty = (parts[2] || 'easy') as Difficulty;
  const preferFormat = parts[4] as QuestionFormat | undefined;
  const rng = mulberry32(hashString(id));

  switch (subject) {
    case 'math':
      return generateMath(id, rng, difficulty, preferFormat);
    case 'physics':
      return generatePhysics(id, rng, difficulty, preferFormat);
    case 'cs':
      return generateConceptSubject(id, rng, 'cs', difficulty, preferFormat);
    case 'programming':
      return generateConceptSubject(id, rng, 'programming', difficulty, preferFormat);
    case 'quant':
      return generateQuant(id, rng, difficulty, preferFormat);
    default:
      return generateMath(id, rng, difficulty, preferFormat);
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

/**
 * Generates unique, deduplicated verified questions.
 * Supports explicit difficulty ('easy' | 'medium' | 'hard') or 'mixed' (40% Easy, 35% Medium, 25% Hard).
 */
export function generateSessionQuestions(
  subject: SubjectSlug | 'all',
  difficulty: Difficulty | 'mixed',
  count: number,
  seedPrefix: string = Date.now().toString(36),
  includeMatching = true
): VerifiedQuestion[] {
  const subjects: SubjectSlug[] = subject === 'all' ? ['math', 'physics', 'cs', 'programming', 'quant'] : [subject];
  const list: VerifiedQuestion[] = [];
  const seenPrompts = new Set<string>();

  const pickDiffForIdx = (i: number): Difficulty => {
    if (difficulty !== 'mixed') return difficulty;
    const ratio = i / Math.max(1, count);
    if (ratio < 0.4) return 'easy';
    if (ratio < 0.75) return 'medium';
    return 'hard';
  };

  let attempt = 0;
  for (let i = 0; i < count; i++) {
    const s = subjects[i % subjects.length];
    const diff = pickDiffForIdx(i);
    const wantMatch = includeMatching && i === count - 1;
    let chosen: VerifiedQuestion | null = null;

    // Retry up to 16 times to eliminate duplicate prompts within the same session
    for (let r = 0; r < 16; r++) {
      const id = `gen:${s}:${diff}:${seedPrefix}-${attempt++}${wantMatch ? ':matching' : ''}`;
      const cand = buildVerifiedQuestion(id);
      if (!seenPrompts.has(cand.prompt)) {
        chosen = cand;
        break;
      }
      chosen = cand;
    }
    if (chosen) {
      seenPrompts.add(chosen.prompt);
      list.push(chosen);
    }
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

/** Exports counts of curated concept items for automated auditing */
export function getQuestionBankAudit() {
  const summarize = (arr: ConceptItem[]) => ({
    easy: arr.filter((x) => x.diff === 'easy').length,
    medium: arr.filter((x) => x.diff === 'medium').length,
    hard: arr.filter((x) => x.diff === 'hard').length,
    total: arr.length,
  });
  return {
    math: summarize(MATH_CONCEPTS),
    physics: summarize(PHYSICS_CONCEPTS),
    cs: summarize(CS_CONCEPTS),
    programming: summarize(PROGRAMMING_CONCEPTS),
    quant: summarize(QUANT_CONCEPTS),
  };
}
