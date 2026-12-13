// Built-in MCA & Computer Science academic knowledge base + optional online encyclopedia fallback.

const KNOWLEDGE_TOPICS = [
  {
    keywords: ['polymorphism', 'overloading', 'overriding', 'duck typing'],
    title: 'Polymorphism (Object-Oriented Programming)',
    body: `Polymorphism means "many forms" — the ability of the same function, method, or operator to behave differently depending on the object or data type.

• Compile-time (Static) Polymorphism: Achieved via method/operator overloading (e.g., '+' adds numbers or concatenates strings).
• Run-time (Dynamic) Polymorphism: Achieved via method overriding, where a child class provides its own implementation of a parent class method.
• Python Example:
  class Bird:
      def speak(self): return "Chirp"
  class Duck(Bird):
      def speak(self): return "Quack"
  for b in [Bird(), Duck()]: print(b.speak())`
  },
  {
    keywords: ['inheritance', 'superclass', 'subclass', 'base class', 'derived class', 'extends'],
    title: 'Inheritance (OOP)',
    body: `Inheritance allows a class (child/subclass) to acquire attributes and methods from another class (parent/superclass), promoting code reuse and hierarchical modeling.

• Types: Single, Multilevel, Multiple (supported in Python via MRO), Hierarchical, and Hybrid inheritance.
• Use super() to call parent constructors or methods cleanly.`
  },
  {
    keywords: ['encapsulation', 'data hiding', 'getter', 'setter', 'private', 'access modifier'],
    title: 'Encapsulation (OOP)',
    body: `Encapsulation bundles data (attributes) and methods that operate on that data inside a single class, restricting direct external access to internal state.

• Benefits: Protects invariants, simplifies maintenance, and hides implementation details.
• In Python, single underscore (_attr) signals protected and double underscore (__attr) triggers name mangling.`
  },
  {
    keywords: ['abstraction', 'abstract class', 'interface', 'abc'],
    title: 'Abstraction (OOP)',
    body: `Abstraction hides complex internal implementation details and exposes only essential features to the user.

• Achieved using abstract classes (e.g., Python's abc.ABC with @abstractmethod) and interfaces (Java interface).`
  },
  {
    keywords: ['oop', 'object oriented', 'class', 'object', 'constructor'],
    title: 'Object-Oriented Programming (OOP)',
    body: `OOP structures software around objects (instances of classes) that combine state (attributes) and behavior (methods).

• Four Pillars: Encapsulation, Abstraction, Inheritance, and Polymorphism.
• Class = blueprint; Object = runtime instance created via a constructor (__init__ in Python).`
  },
  {
    keywords: ['recursion', 'base case', 'recursive', 'factorial', 'fibonacci'],
    title: 'Recursion',
    body: `Recursion is a technique where a function calls itself to solve smaller subproblems of the same type.

• Two essentials: (1) Base case to stop recursion, (2) Recursive step moving toward the base case.
• Uses the call stack (O(depth) space); if the base case is missing, it causes a StackOverflow / RecursionError.`
  },
  {
    keywords: ['data structure', 'stack', 'queue', 'linked list', 'array', 'tree', 'bst', 'graph', 'hash'],
    title: 'Core Data Structures',
    body: `• Array: Contiguous memory, O(1) index access, O(n) middle insert/delete.
• Linked List: Nodes with pointers, O(1) head insert/delete, O(n) search.
• Stack (LIFO): push/pop/peek in O(1); used in function calls, undo, expression evaluation.
• Queue (FIFO): enqueue/dequeue in O(1); used in BFS, scheduling, buffering.
• Binary Search Tree (BST): Left < Root < Right; O(log n) average search/insert.
• Hash Table / Dict: Key-value mapping with O(1) average lookup via hashing.
• Graph: Vertices + edges; traversed with BFS (shortest unweighted path) or DFS.`
  },
  {
    keywords: ['sorting', 'binary search', 'algorithm', 'complexity', 'big o', 'quicksort', 'mergesort', 'dynamic programming'],
    title: 'Algorithms & Complexity',
    body: `• Binary Search: O(log n) on sorted arrays by halving the search interval.
• Merge Sort: O(n log n) worst-case, stable, divide-and-conquer, O(n) extra space.
• Quick Sort: O(n log n) average, O(n²) worst-case, in-place partitioning.
• Dynamic Programming (DP): Solves overlapping subproblems with optimal substructure using memoization (top-down) or tabulation (bottom-up).`
  },
  {
    keywords: ['dbms', 'database', 'sql', 'normalization', '1nf', '2nf', '3nf', 'bcnf', 'acid', 'transaction', 'join', 'primary key', 'foreign key'],
    title: 'Database Management Systems (DBMS) & SQL',
    body: `• Keys: Primary Key uniquely identifies each row; Foreign Key links to a Primary Key in another table.
• Normalization: 1NF (atomic values), 2NF (no partial dependency), 3NF (no transitive dependency), BCNF (every determinant is a candidate key).
• ACID Properties: Atomicity (all-or-nothing), Consistency (valid state transitions), Isolation (concurrent transactions don't interfere), Durability (committed data persists).
• SQL Joins: INNER JOIN (matching rows), LEFT JOIN (all left + matching right), RIGHT JOIN, FULL OUTER JOIN.`
  },
  {
    keywords: ['operating system', 'os', 'process', 'thread', 'deadlock', 'paging', 'virtual memory', 'scheduling', 'semaphore', 'mutex'],
    title: 'Operating Systems (OS)',
    body: `• Process vs Thread: A process has its own isolated memory space; threads share the parent process's memory and are lighter to context-switch.
• CPU Scheduling: FCFS, SJF, Round Robin (time quantum), Priority Scheduling.
• Deadlock Conditions (Coffman): Mutual Exclusion, Hold and Wait, No Preemption, Circular Wait.
• Virtual Memory & Paging: Divides memory into fixed-size pages/frames using a Page Table and TLB so programs can exceed physical RAM.`
  },
  {
    keywords: ['network', 'osi', 'tcp', 'udp', 'http', 'https', 'dns', 'ip', 'ip address', 'routing', 'subnet'],
    title: 'Computer Networks',
    body: `• OSI 7 Layers: Physical, Data Link, Network (IP), Transport (TCP/UDP), Session, Presentation, Application (HTTP/DNS/SMTP).
• TCP vs UDP: TCP is connection-oriented, reliable, ordered (3-way handshake); UDP is connectionless, faster, used for streaming/DNS/gaming.
• HTTP/HTTPS: Stateless web protocol; HTTPS encrypts traffic with TLS.
• DNS: Resolves human-readable domain names to IP addresses.`
  },
  {
    keywords: ['python', 'list', 'tuple', 'dictionary', 'set', 'generator', 'decorator', 'lambda'],
    title: 'Python Programming Fundamentals',
    body: `• List vs Tuple: Lists ([1, 2]) are mutable; Tuples ((1, 2)) are immutable and hashable.
• Dict & Set: Hash-based collections with O(1) average lookup.
• List Comprehension: [x*x for x in range(5)] creates lists concisely.
• Generators: Functions using 'yield' produce items lazily, saving memory.
• Decorators: Functions wrapping another function to extend behavior without modifying its source.`
  },
  {
    keywords: ['java', 'jvm', 'jdk', 'jre', 'spring', 'multithreading', 'exception'],
    title: 'Java Programming Fundamentals',
    body: `• JDK vs JRE vs JVM: JVM executes bytecode; JRE = JVM + core libraries; JDK = JRE + compiler (javac) and dev tools.
• Exception Handling: try / catch / finally blocks; checked exceptions (compile-time) vs unchecked RuntimeExceptions.
• Collections: List (ArrayList, LinkedList), Set (HashSet, TreeSet), Map (HashMap, TreeMap).`
  },
  {
    keywords: ['machine learning', 'ai', 'neural network', 'supervised', 'unsupervised', 'regression', 'classification', 'deep learning'],
    title: 'Artificial Intelligence & Machine Learning',
    body: `• Supervised Learning: Trains on labeled data (Regression for continuous values, Classification for categories).
• Unsupervised Learning: Finds patterns in unlabeled data (Clustering like K-Means, PCA dimensionality reduction).
• Overfitting vs Underfitting: Overfitting memorizes training noise (fix with regularization, dropout, more data); underfitting is too simple (increase model capacity).`
  },
  {
    keywords: ['sdlc', 'agile', 'scrum', 'software engineering', 'testing', 'unit test', 'git', 'mvc', 'rest', 'api'],
    title: 'Software Engineering & Web Architecture',
    body: `• SDLC Models: Waterfall (sequential), Agile/Scrum (iterative sprints with continuous feedback).
• REST API: Uses standard HTTP methods (GET, POST, PUT, PATCH, DELETE) with stateless JSON/resource endpoints.
• Testing Pyramid: Unit tests (fast, isolated), Integration tests (API/DB), End-to-End tests (full user flows).`
  }
];

export async function lookupAcademicKnowledge(question) {
  const q = String(question || '').toLowerCase();
  const matches = [];

  for (const entry of KNOWLEDGE_TOPICS) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (q.includes(kw)) score += kw.includes(' ') ? 4 : 2;
    }
    if (score > 0) matches.push({ score, entry });
  }

  matches.sort((a, b) => b.score - a.score);
  if (matches.length > 0) {
    return matches.slice(0, 2).map(m => `**${m.entry.title}**\n${m.entry.body}`).join('\n\n');
  }

  // Optional online Wikipedia summary lookup for any other general academic concept
  const cleanedTopic = String(question || '')
    .replace(/^(what is|explain|define|tell me about|how does|describe|write about)\s+/i, '')
    .replace(/[?!.]+$/, '')
    .trim();

  if (cleanedTopic.length >= 2 && cleanedTopic.length <= 80) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanedTopic)}`,
        { signal: controller.signal, headers: { 'User-Agent': 'MCA-EduVault-Assistant/1.0' } }
      );
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (data?.extract && data.type !== 'disambiguation') {
          return `**${data.title}**\n${data.extract}`;
        }
      }
    } catch {
      // Offline or timeout; fall through cleanly
    }
  }

  return null;
}
