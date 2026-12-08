import type { AiRoadmap } from '@copilot/shared';

/**
 * Curated topic templates and learning resources for common learning areas.
 *
 * The Synopsis describes the roadmap module as "a large language model, guided by curated
 * topic templates". Templates give the model a reference syllabus for the student's area, so
 * even a small local model covers the topics a student actually needs. Resources are attached
 * by the server, not invented by the model: every link here was opened and checked when added,
 * and model-suggested links are kept only when they point at one of these trusted sites.
 */

export type AreaId = 'web' | 'dsa' | 'python' | 'ml' | 'databases' | 'java' | 'cpp' | 'cs' | 'mobile' | 'devops' | 'security';

interface Area {
  id: AreaId;
  label: string;
  /** Phrases in the goal, learning area or priority topics that select this area. */
  detect: RegExp;
  /** Reference syllabus: topic -> subtopics. */
  template: [string, string[]][];
}

export const AREAS: Area[] = [
  {
    id: 'web',
    label: 'Web development',
    detect: /\b(web|front[- ]?end|back[- ]?end|full[- ]?stack|html|css|javascript|js|react|next\.?js|node|express|mern|website)\b/i,
    template: [
      ['How the web works', ['HTTP requests and responses', 'URLs, DNS and hosting', 'Browsers and developer tools']],
      ['HTML', ['Document structure', 'Semantic elements', 'Links, images and media', 'Forms and validation', 'Accessibility basics']],
      ['CSS', ['Selectors and specificity', 'Box model', 'Flexbox', 'Grid', 'Responsive design and media queries', 'CSS variables']],
      ['JavaScript fundamentals', ['Variables and data types', 'Functions and scope', 'Arrays and objects', 'Loops and conditionals', 'ES modules']],
      ['JavaScript in the browser', ['DOM selection and manipulation', 'Events', 'Fetch API and JSON', 'async/await and promises', 'Local storage']],
      ['Git and GitHub', ['Commits and history', 'Branches and merging', 'Pull requests']],
      ['React', ['Components and JSX', 'Props and state', 'Hooks (useState, useEffect)', 'Lists and forms', 'Routing']],
      ['Backend with Node.js and Express', ['npm and modules', 'REST API design', 'Routing and middleware', 'Authentication basics', 'Connecting a SQL database']],
      ['Deployment', ['Production builds', 'Environment variables', 'Hosting a full-stack app']],
    ],
  },
  {
    id: 'dsa',
    label: 'Data structures and algorithms',
    detect: /\b(dsa|data structures?|algorithms?|leetcode|competitive programming|coding interviews?|problem solving)\b/i,
    template: [
      ['Complexity analysis', ['Big-O notation', 'Time vs space complexity', 'Analysing loops and recursion']],
      ['Arrays and strings', ['Two pointers', 'Sliding window', 'Prefix sums', 'String manipulation']],
      ['Hashing', ['Hash maps and sets', 'Frequency counting', 'Collision basics']],
      ['Recursion and backtracking', ['Base case and recursive case', 'Subsets and permutations', 'N-Queens style problems']],
      ['Sorting and searching', ['Merge sort and quick sort', 'Binary search', 'Binary search on answer']],
      ['Linked lists', ['Singly and doubly linked lists', 'Reversal', 'Fast and slow pointers']],
      ['Stacks and queues', ['Stack and queue operations', 'Monotonic stack', 'Deque problems']],
      ['Trees', ['Traversals (inorder, preorder, postorder, level order)', 'Binary search trees', 'Height, diameter and LCA']],
      ['Heaps', ['Priority queues', 'Top-K problems', 'Merging sorted lists']],
      ['Graphs', ['Representations', 'BFS and DFS', 'Topological sort', "Shortest paths (Dijkstra)", 'Union-find']],
      ['Dynamic programming', ['Memoisation vs tabulation', '1D DP', '2D DP on grids and strings', 'Knapsack patterns']],
      ['Greedy algorithms', ['Greedy choice property', 'Interval scheduling']],
    ],
  },
  {
    id: 'python',
    label: 'Python',
    detect: /\bpython\b/i,
    template: [
      ['Python basics', ['Variables and data types', 'Control flow', 'Functions', 'Modules and packages']],
      ['Data structures in Python', ['Lists and tuples', 'Dictionaries and sets', 'Comprehensions']],
      ['Files and errors', ['File handling', 'Exceptions', 'Virtual environments and pip']],
      ['Object-oriented Python', ['Classes and objects', 'Inheritance', 'Dunder methods']],
    ],
  },
  {
    id: 'ml',
    label: 'Machine learning and data science',
    detect: /\b(machine learning|ml|data science|deep learning|artificial intelligence|ai|data analysis|analytics)\b/i,
    template: [
      ['Maths for ML', ['Linear algebra basics', 'Probability and statistics', 'Gradients']],
      ['Data handling', ['NumPy arrays', 'pandas DataFrames', 'Cleaning and visualising data']],
      ['Supervised learning', ['Linear and logistic regression', 'Decision trees and random forests', 'Train/test split and cross-validation']],
      ['Model evaluation', ['Accuracy, precision, recall, F1', 'Overfitting and regularisation']],
      ['Unsupervised learning', ['k-means clustering', 'PCA']],
      ['Neural networks', ['Perceptrons and backpropagation', 'Training loops', 'CNN and sequence model basics']],
    ],
  },
  {
    id: 'databases',
    label: 'Databases and SQL',
    detect: /\b(sql|database|dbms|postgres(ql)?|mysql|mongodb)\b/i,
    template: [
      ['Relational model', ['Tables, keys and relationships', 'ER modelling', 'Normalisation']],
      ['SQL queries', ['SELECT, WHERE, ORDER BY', 'JOINs', 'GROUP BY and aggregates', 'Subqueries']],
      ['Database design and performance', ['Indexes', 'Transactions and ACID', 'Constraints']],
    ],
  },
  {
    id: 'java',
    label: 'Java',
    detect: /\bjava\b(?!script)/i,
    template: [
      ['Java basics', ['Syntax and types', 'Control flow', 'Methods']],
      ['Object-oriented Java', ['Classes and objects', 'Inheritance and polymorphism', 'Interfaces and abstract classes']],
      ['Core libraries', ['Collections framework', 'Exceptions', 'Generics', 'Streams']],
    ],
  },
  {
    id: 'cpp',
    label: 'C++',
    detect: /(\bc\+\+|\bcpp\b)/i,
    template: [
      ['C++ basics', ['Syntax and types', 'Functions', 'Pointers and references']],
      ['Object-oriented C++', ['Classes', 'Constructors and destructors', 'Inheritance']],
      ['STL', ['vector, map, set', 'Iterators', 'Algorithms (sort, lower_bound)']],
    ],
  },
  {
    id: 'cs',
    label: 'CS fundamentals',
    detect: /\b(operating systems?|os|computer networks?|networking|oops?|object[- ]oriented|cs fundamentals)\b/i,
    template: [
      ['Operating systems', ['Processes and threads', 'CPU scheduling', 'Deadlocks', 'Memory management and paging']],
      ['Computer networks', ['OSI and TCP/IP models', 'TCP vs UDP', 'HTTP and DNS']],
      ['Object-oriented programming', ['Encapsulation', 'Inheritance', 'Polymorphism', 'Abstraction']],
    ],
  },
  {
    id: 'mobile',
    label: 'Mobile development',
    detect: /\b(android|flutter|mobile apps?|ios|kotlin|react native)\b/i,
    template: [
      ['Mobile foundations', ['App lifecycle', 'Layouts and widgets', 'Navigation']],
      ['Data and state', ['State management', 'Calling REST APIs', 'Local storage']],
      ['Shipping an app', ['Testing on devices', 'Building a release']],
    ],
  },
  {
    id: 'devops',
    label: 'DevOps and cloud',
    detect: /\b(devops|docker|kubernetes|cloud|linux|ci\/cd|deployment)\b/i,
    template: [
      ['Linux and the shell', ['Files and permissions', 'Processes', 'Shell scripting']],
      ['Containers', ['Images and containers', 'Dockerfiles', 'Docker Compose']],
      ['CI/CD', ['Automated tests', 'Build pipelines', 'Deploying to a host']],
    ],
  },
  {
    id: 'security',
    label: 'Cybersecurity',
    detect: /\b(cyber ?security|security|ethical hacking|pentest(ing)?)\b/i,
    template: [
      ['Security foundations', ['CIA triad', 'Threats and vulnerabilities', 'Authentication and hashing']],
      ['Web security', ['OWASP Top 10', 'Injection and XSS', 'Secure session handling']],
      ['Hands-on practice', ['Networking tools', 'Capture-the-flag labs']],
    ],
  },
];

export interface CuratedResource {
  title: string;
  url: string;
  type: 'DOCUMENTATION' | 'COURSE' | 'BOOK' | 'VIDEO' | 'ARTICLE' | 'PRACTICE';
  areas: AreaId[];
  /** Words or phrases in a topic (title or subtopics) that make this resource relevant. */
  tags: string[];
}

// Every URL below returned HTTP 200 when added (LeetCode and Codeforces block automated
// checks with 403 but are the sites' public pages).
export const RESOURCES: CuratedResource[] = [
  // Web
  { title: 'MDN: Learn web development', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development', type: 'COURSE', areas: ['web'], tags: ['how the web works', 'http', 'browser', 'web basics'] },
  { title: 'MDN: HTML reference and guides', url: 'https://developer.mozilla.org/en-US/docs/Web/HTML', type: 'DOCUMENTATION', areas: ['web'], tags: ['html', 'semantic', 'media', 'document structure'] },
  { title: 'MDN: Web forms', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content/HTML_forms', type: 'DOCUMENTATION', areas: ['web'], tags: ['forms', 'validation'] },
  { title: 'MDN: Accessibility', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility', type: 'DOCUMENTATION', areas: ['web'], tags: ['accessibility', 'a11y'] },
  { title: 'W3Schools HTML tutorial', url: 'https://www.w3schools.com/html/', type: 'COURSE', areas: ['web'], tags: ['html', 'forms', 'semantic'] },
  { title: 'MDN: CSS', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS', type: 'DOCUMENTATION', areas: ['web'], tags: ['css', 'selectors', 'specificity', 'box model', 'css variables'] },
  { title: 'MDN: Flexbox', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Flexbox', type: 'DOCUMENTATION', areas: ['web'], tags: ['flexbox', 'layout'] },
  { title: 'MDN: CSS grid layout', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Grids', type: 'DOCUMENTATION', areas: ['web'], tags: ['grid', 'layout'] },
  { title: 'MDN: Responsive design', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Responsive_Design', type: 'DOCUMENTATION', areas: ['web'], tags: ['responsive', 'media queries'] },
  { title: 'web.dev: Learn CSS', url: 'https://web.dev/learn/css', type: 'COURSE', areas: ['web'], tags: ['css', 'box model', 'flexbox', 'grid'] },
  { title: 'W3Schools CSS tutorial', url: 'https://www.w3schools.com/css/', type: 'COURSE', areas: ['web'], tags: ['css', 'selectors', 'box model'] },
  { title: 'MDN: JavaScript guide', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide', type: 'DOCUMENTATION', areas: ['web'], tags: ['javascript', 'functions', 'scope', 'arrays', 'objects', 'modules', 'promises'] },
  { title: 'The Modern JavaScript Tutorial (javascript.info)', url: 'https://javascript.info/', type: 'COURSE', areas: ['web'], tags: ['javascript', 'async', 'promises', 'dom', 'events', 'closures'] },
  { title: 'W3Schools JavaScript tutorial', url: 'https://www.w3schools.com/js/', type: 'COURSE', areas: ['web'], tags: ['javascript', 'loops', 'dom'] },
  { title: 'MDN: DOM introduction', url: 'https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model', type: 'DOCUMENTATION', areas: ['web'], tags: ['dom', 'events', 'manipulation'] },
  { title: 'MDN: Using the Fetch API', url: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch', type: 'DOCUMENTATION', areas: ['web'], tags: ['fetch api', 'json', 'api calls'] },
  { title: 'MDN: HTTP', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP', type: 'DOCUMENTATION', areas: ['web', 'cs'], tags: ['http', 'rest', 'http requests', 'status codes'] },
  { title: 'React docs: Learn React', url: 'https://react.dev/learn', type: 'DOCUMENTATION', areas: ['web'], tags: ['react', 'react components', 'jsx', 'hooks', 'props and state'] },
  { title: 'W3Schools React tutorial', url: 'https://www.w3schools.com/react/', type: 'COURSE', areas: ['web'], tags: ['react', 'react components', 'hooks'] },
  { title: 'Next.js: Learn', url: 'https://nextjs.org/learn', type: 'COURSE', areas: ['web'], tags: ['next.js', 'nextjs', 'routing', 'deployment'] },
  { title: 'TypeScript handbook', url: 'https://www.typescriptlang.org/docs/handbook/intro.html', type: 'DOCUMENTATION', areas: ['web'], tags: ['typescript'] },
  { title: 'Node.js: Learn', url: 'https://nodejs.org/learn/getting-started/introduction-to-nodejs', type: 'DOCUMENTATION', areas: ['web'], tags: ['node', 'node.js', 'npm', 'backend'] },
  { title: 'Express: Routing guide', url: 'https://expressjs.com/en/guide/routing/', type: 'DOCUMENTATION', areas: ['web'], tags: ['express', 'routing', 'middleware', 'rest api'] },
  { title: 'W3Schools Node.js tutorial', url: 'https://www.w3schools.com/nodejs/', type: 'COURSE', areas: ['web'], tags: ['node', 'npm', 'modules'] },
  { title: 'Pro Git book', url: 'https://git-scm.com/book/en/v2', type: 'BOOK', areas: ['web', 'devops'], tags: ['git', 'branches', 'commits', 'merging'] },
  { title: 'W3Schools Git tutorial', url: 'https://www.w3schools.com/git/', type: 'COURSE', areas: ['web', 'devops'], tags: ['git', 'github', 'pull requests'] },
  { title: 'Frontend Mentor challenges', url: 'https://www.frontendmentor.io/challenges', type: 'PRACTICE', areas: ['web'], tags: ['html', 'css', 'responsive', 'react', 'project'] },
  { title: 'The Odin Project', url: 'https://www.theodinproject.com/paths', type: 'COURSE', areas: ['web'], tags: ['full stack', 'javascript', 'node', 'react', 'project'] },
  { title: 'freeCodeCamp curriculum', url: 'https://www.freecodecamp.org/learn', type: 'COURSE', areas: ['web', 'python', 'databases'], tags: ['html', 'css', 'javascript', 'responsive', 'python', 'sql'] },
  { title: 'roadmap.sh: Frontend roadmap', url: 'https://roadmap.sh/frontend', type: 'ARTICLE', areas: ['web'], tags: ['frontend', 'how the web works'] },
  { title: 'roadmap.sh: Backend roadmap', url: 'https://roadmap.sh/backend', type: 'ARTICLE', areas: ['web'], tags: ['backend', 'deployment', 'authentication'] },
  // DSA
  { title: "Striver's A2Z DSA Sheet (takeUforward)", url: 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet', type: 'COURSE', areas: ['dsa'], tags: ['dsa', 'arrays', 'strings', 'hashing', 'recursion', 'binary search', 'linked list', 'stack', 'queue', 'trees', 'heaps', 'graphs', 'dynamic programming', 'greedy', 'sorting'] },
  { title: 'takeUforward on YouTube (Striver)', url: 'https://www.youtube.com/@takeUforward', type: 'VIDEO', areas: ['dsa'], tags: ['recursion', 'graphs', 'dynamic programming', 'trees', 'linked list'] },
  { title: 'LeetCode problem set', url: 'https://leetcode.com/problemset/', type: 'PRACTICE', areas: ['dsa'], tags: ['dsa', 'arrays', 'strings', 'hashing', 'two pointers', 'sliding window', 'binary search', 'trees', 'graphs', 'dynamic programming', 'linked list', 'stack', 'heaps', 'greedy', 'backtracking'] },
  { title: 'LeetCode Top Interview 150', url: 'https://leetcode.com/studyplan/top-interview-150/', type: 'PRACTICE', areas: ['dsa'], tags: ['arrays', 'two pointers', 'sliding window', 'hashing', 'intervals', 'stack', 'linked list', 'trees', 'graphs', 'dynamic programming'] },
  { title: 'GeeksforGeeks DSA tutorial', url: 'https://www.geeksforgeeks.org/dsa/dsa-tutorial-learn-data-structures-and-algorithms/', type: 'ARTICLE', areas: ['dsa'], tags: ['dsa', 'complexity', 'big-o', 'arrays', 'sorting', 'trees', 'graphs', 'heaps', 'dynamic programming', 'greedy', 'hashing'] },
  { title: 'GeeksforGeeks practice problems', url: 'https://www.geeksforgeeks.org/explore', type: 'PRACTICE', areas: ['dsa'], tags: ['dsa', 'arrays', 'strings', 'trees', 'graphs', 'dynamic programming', 'linked list', 'sorting'] },
  { title: 'Code360 by Coding Ninjas: problems', url: 'https://www.naukri.com/code360/problems', type: 'PRACTICE', areas: ['dsa'], tags: ['dsa', 'arrays', 'strings', 'recursion', 'trees', 'graphs', 'dynamic programming', 'linked list', 'stack'] },
  { title: 'Code360 guided paths', url: 'https://www.naukri.com/code360/guided-paths', type: 'COURSE', areas: ['dsa', 'cs'], tags: ['dsa', 'complexity', 'oops', 'operating systems', 'dbms'] },
  { title: 'NeetCode roadmap', url: 'https://neetcode.io/roadmap', type: 'PRACTICE', areas: ['dsa'], tags: ['arrays', 'hashing', 'two pointers', 'sliding window', 'stack', 'binary search', 'linked list', 'trees', 'heaps', 'backtracking', 'graphs', 'dynamic programming'] },
  { title: 'VisuAlgo: visualised algorithms', url: 'https://visualgo.net/en', type: 'ARTICLE', areas: ['dsa'], tags: ['sorting', 'linked list', 'heaps', 'graphs', 'binary search', 'trees', 'union-find'] },
  { title: 'CP-Algorithms', url: 'https://cp-algorithms.com/', type: 'ARTICLE', areas: ['dsa'], tags: ['graphs', 'shortest paths', 'dijkstra', 'union-find', 'dynamic programming'] },
  { title: 'Codeforces problem set', url: 'https://codeforces.com/problemset', type: 'PRACTICE', areas: ['dsa'], tags: ['competitive programming', 'greedy', 'dynamic programming', 'graphs'] },
  // Python
  { title: 'The Python tutorial (python.org)', url: 'https://docs.python.org/3/tutorial/', type: 'DOCUMENTATION', areas: ['python', 'ml'], tags: ['python', 'functions', 'modules', 'classes', 'exceptions', 'comprehensions', 'dictionaries'] },
  { title: 'W3Schools Python tutorial', url: 'https://www.w3schools.com/python/', type: 'COURSE', areas: ['python', 'ml'], tags: ['python', 'variables', 'loops', 'lists', 'file handling'] },
  { title: 'CS50x (Harvard)', url: 'https://cs50.harvard.edu/x/', type: 'COURSE', areas: ['python', 'cs', 'web'], tags: ['programming basics', 'python', 'sql', 'algorithms'] },
  // ML
  { title: 'Google Machine Learning Crash Course', url: 'https://developers.google.com/machine-learning/crash-course', type: 'COURSE', areas: ['ml'], tags: ['regression', 'classification', 'overfitting', 'neural networks', 'gradients'] },
  { title: 'Kaggle Learn', url: 'https://www.kaggle.com/learn', type: 'COURSE', areas: ['ml'], tags: ['pandas', 'machine learning', 'data visualisation', 'cleaning', 'deep learning'] },
  { title: 'scikit-learn: Getting started', url: 'https://scikit-learn.org/stable/getting_started.html', type: 'DOCUMENTATION', areas: ['ml'], tags: ['scikit-learn', 'regression', 'decision trees', 'cross-validation', 'clustering'] },
  { title: 'scikit-learn user guide', url: 'https://scikit-learn.org/stable/user_guide.html', type: 'DOCUMENTATION', areas: ['ml'], tags: ['random forests', 'pca', 'k-means', 'evaluation', 'precision', 'recall'] },
  { title: 'NumPy: the absolute basics', url: 'https://numpy.org/doc/stable/user/absolute_beginners.html', type: 'DOCUMENTATION', areas: ['ml'], tags: ['numpy', 'arrays', 'linear algebra'] },
  { title: 'pandas: Getting started', url: 'https://pandas.pydata.org/docs/getting_started/index.html', type: 'DOCUMENTATION', areas: ['ml'], tags: ['pandas', 'dataframes', 'cleaning'] },
  { title: 'Practical Deep Learning (fast.ai)', url: 'https://course.fast.ai/', type: 'COURSE', areas: ['ml'], tags: ['neural networks', 'deep learning', 'cnn', 'training'] },
  // Databases
  { title: 'SQLBolt interactive lessons', url: 'https://sqlbolt.com/', type: 'PRACTICE', areas: ['databases', 'web'], tags: ['sql', 'select', 'joins', 'group by', 'sql queries'] },
  { title: 'W3Schools SQL tutorial', url: 'https://www.w3schools.com/sql/', type: 'COURSE', areas: ['databases', 'web'], tags: ['sql', 'joins', 'subqueries', 'constraints'] },
  { title: 'PostgreSQL tutorial', url: 'https://www.postgresql.org/docs/current/tutorial.html', type: 'DOCUMENTATION', areas: ['databases', 'web'], tags: ['postgresql', 'sql', 'transactions', 'indexes'] },
  { title: 'LeetCode SQL 50', url: 'https://leetcode.com/studyplan/top-sql-50/', type: 'PRACTICE', areas: ['databases'], tags: ['sql', 'joins', 'aggregates', 'subqueries'] },
  { title: 'GeeksforGeeks DBMS', url: 'https://www.geeksforgeeks.org/dbms/dbms/', type: 'ARTICLE', areas: ['databases', 'cs'], tags: ['normalisation', 'er modelling', 'transactions', 'acid', 'keys'] },
  // Java / C++
  { title: 'dev.java: Learn Java', url: 'https://dev.java/learn/', type: 'DOCUMENTATION', areas: ['java'], tags: ['java', 'classes', 'collections', 'generics', 'streams'] },
  { title: 'W3Schools Java tutorial', url: 'https://www.w3schools.com/java/', type: 'COURSE', areas: ['java', 'dsa'], tags: ['java', 'oop', 'methods', 'inheritance'] },
  { title: 'LearnCpp.com', url: 'https://www.learncpp.com/', type: 'COURSE', areas: ['cpp', 'dsa'], tags: ['c++', 'pointers', 'classes', 'constructors'] },
  { title: 'cppreference (C++ reference)', url: 'https://en.cppreference.com/', type: 'DOCUMENTATION', areas: ['cpp', 'dsa'], tags: ['stl', 'vector', 'map', 'iterators', 'algorithms'] },
  { title: 'W3Schools C++ tutorial', url: 'https://www.w3schools.com/cpp/', type: 'COURSE', areas: ['cpp'], tags: ['c++', 'syntax', 'functions'] },
  // CS fundamentals
  { title: 'GeeksforGeeks Operating Systems', url: 'https://www.geeksforgeeks.org/operating-systems/operating-systems/', type: 'ARTICLE', areas: ['cs'], tags: ['operating systems', 'processes', 'threads', 'scheduling', 'deadlocks', 'paging', 'memory management'] },
  { title: 'GeeksforGeeks Computer Networks', url: 'https://www.geeksforgeeks.org/computer-networks/computer-network-tutorials/', type: 'ARTICLE', areas: ['cs'], tags: ['computer networks', 'osi', 'tcp', 'udp', 'dns'] },
  // Mobile / DevOps / Security
  { title: 'Flutter learning pathway', url: 'https://docs.flutter.dev/learn/pathway', type: 'COURSE', areas: ['mobile'], tags: ['flutter', 'widgets', 'layouts', 'state management', 'navigation'] },
  { title: 'Docker: Get started', url: 'https://docs.docker.com/get-started/', type: 'DOCUMENTATION', areas: ['devops'], tags: ['docker', 'containers', 'images', 'dockerfiles', 'compose'] },
  { title: 'OWASP Top Ten', url: 'https://owasp.org/projects/top-ten', type: 'ARTICLE', areas: ['security', 'web'], tags: ['owasp', 'injection', 'xss', 'security'] },
  { title: 'TryHackMe', url: 'https://tryhackme.com/', type: 'PRACTICE', areas: ['security'], tags: ['capture-the-flag', 'labs', 'networking tools', 'security'] },
];

const TRUSTED_HOSTS = new Set([
  ...RESOURCES.map((r) => new URL(r.url).hostname.replace(/^www\./, '')),
  'docs.python.org',
  'python.org',
  'kotlinlang.org',
  'docs.oracle.com',
  'coursera.org',
  'edx.org',
]);

export function isTrustedUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && TRUSTED_HOSTS.has(u.hostname.replace(/^www\./, ''));
  } catch {
    return false;
  }
}

export function detectAreas(...texts: (string | undefined | null)[]): Area[] {
  const text = texts.filter(Boolean).join(' \n ');
  return AREAS.filter((a) => a.detect.test(text));
}

/** Compact reference syllabus for the prompt (kept short so small local models stay fast). */
export function templatePrompt(areas: Area[]): string {
  if (!areas.length) return '';
  return areas
    .slice(0, 2)
    .map((a) => `${a.label}:\n${a.template.map(([t, subs]) => `- ${t}: ${subs.join('; ')}`).join('\n')}`)
    .join('\n');
}

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 2));

/**
 * When the model gives a topic fewer than three subtopics, top it up from the curated template
 * entry that overlaps it most (by words in the title and subtopics).
 */
function topUpSubtopics(title: string, subtopics: string[], areas: Area[]): string[] {
  if (subtopics.length >= 3) return subtopics;
  const mine = words(`${title} ${subtopics.join(' ')}`);
  let best: string[] | null = null;
  let bestScore = 1;
  for (const area of areas) {
    for (const [tTitle, subs] of area.template) {
      const theirs = words(`${tTitle} ${subs.join(' ')}`);
      let score = 0;
      for (const w of mine) if (theirs.has(w)) score++;
      if (score > bestScore) {
        best = subs;
        bestScore = score;
      }
    }
  }
  if (!best) return subtopics;
  const out = [...subtopics];
  for (const s of best) {
    if (out.length >= 6) break;
    if (!out.some((o) => o.toLowerCase().includes(s.toLowerCase()) || s.toLowerCase().includes(o.toLowerCase()))) out.push(s);
  }
  return out;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whole-word (or whole-phrase) match; "graphs" also matches "graph" and vice versa. */
function mentions(text: string, tag: string) {
  const t = tag.toLowerCase();
  const stem = t.length > 4 ? t.replace(/(es|s)$/, '') : t;
  return new RegExp(`(^|[^a-z0-9])(${escapeRe(t)}|${escapeRe(stem)}(s|es)?)($|[^a-z0-9])`).test(text);
}

const MAX_RESOURCES = 5;
const DSA_PRACTICE = ['https://leetcode.com/problemset/', 'https://www.geeksforgeeks.org/explore', 'https://www.naukri.com/code360/problems'];
const STRIVER = 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet';

export interface StoredResource {
  title: string;
  type: CuratedResource['type'];
  url: string | null;
  /** True when the link comes from the curated, checked list above. */
  curated: boolean;
}

type Phase = AiRoadmap['phases'][number];
export type EnrichedTopic = Omit<Phase['topics'][number], 'resources'> & { resources: StoredResource[] };
export type EnrichedRoadmap = Omit<AiRoadmap, 'phases'> & { phases: (Omit<Phase, 'topics'> & { topics: EnrichedTopic[] })[] };

/** Curated resources for one topic, best match first. */
export function resourcesForTopic(topic: { title: string; subtopics?: string[] }, areas: Area[]): CuratedResource[] {
  const titleText = topic.title.toLowerCase();
  const allText = `${titleText} \n ${(topic.subtopics ?? []).join(' \n ').toLowerCase()}`;
  const areaIds = new Set(areas.map((a) => a.id));
  const scored = RESOURCES.map((r) => {
    const inArea = r.areas.some((a) => areaIds.has(a));
    let score = 0;
    for (const tag of r.tags) {
      if (mentions(titleText, tag)) score += 3;
      else if (mentions(allText, tag)) score += 1;
    }
    // Only the student's own areas; with no detected area, a strong (title) match is required.
    if (areaIds.size ? !inArea : score < 3) score = 0;
    return { r, score: score + (inArea && score > 0 ? 1 : 0) };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const picked: CuratedResource[] = [];
  const add = (r: CuratedResource | undefined) => {
    if (r && !picked.some((p) => p.url === r.url) && picked.length < MAX_RESOURCES) picked.push(r);
  };
  const isDsaTopic = areaIds.has('dsa') && scored.some((x) => x.r.areas.includes('dsa'));
  if (isDsaTopic) {
    // A DSA topic gets the A2Z sheet for structure plus places to practise.
    add(RESOURCES.find((r) => r.url === STRIVER));
    for (const x of scored.filter((s) => s.r.type !== 'PRACTICE').slice(0, 1)) add(x.r);
    for (const url of DSA_PRACTICE) add(RESOURCES.find((r) => r.url === url));
  }
  for (const x of scored) add(x.r);
  return picked.slice(0, MAX_RESOURCES);
}

/**
 * Adds subtopic clean-up and resources to a generated plan: curated links first, then any
 * model-suggested resource whose link points at a trusted site.
 */
export function enrichRoadmap(plan: AiRoadmap, areas: Area[]): EnrichedRoadmap {
  return {
    ...plan,
    phases: plan.phases.map((p) => ({
      ...p,
      topics: p.topics.map((t) => {
        const seen = new Set<string>();
        const unique = (t.subtopics ?? []).filter((s) => {
          const k = s.toLowerCase();
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        const subtopics = topUpSubtopics(t.title, unique, areas);
        const curated: StoredResource[] = resourcesForTopic({ title: t.title, subtopics }, areas).map((r) => ({
          title: r.title,
          type: r.type,
          url: r.url,
          curated: true,
        }));
        // Model suggestions survive only with a link to a trusted site; small models invent URLs.
        const fromModel: StoredResource[] = (t.resources ?? [])
          .filter((r) => r.url && isTrustedUrl(r.url) && !curated.some((c) => c.url === r.url))
          .map((r) => ({ title: r.title, type: r.type, url: r.url ?? null, curated: false }));
        return { ...t, subtopics, resources: [...curated, ...fromModel].slice(0, MAX_RESOURCES + 1) };
      }),
    })),
  };
}
