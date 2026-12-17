import crypto from 'crypto';
import path from 'path';
import { extractMaterialText, splitSentences } from './docText.js';
import { generateQrSvg } from './qrSvg.js';
import { lookupAcademicKnowledge } from './academicKnowledge.js';

const STOPWORDS = new Set([
  'about','above','after','again','against','almost','alone','along','already','also','although','always','among',
  'an','and','another','any','are','around','as','at','be','because','been','before','being','below','between',
  'both','but','by','can','cannot','could','did','do','does','doing','done','down','during','each','either','else',
  'even','ever','every','few','for','from','further','get','got','had','has','have','having','here','hers','herself',
  'him','himself','his','how','however','if','in','into','is','it','its','itself','just','keep','kept','know','like',
  'made','make','many','may','me','might','more','most','much','must','my','myself','neither','never','no','nor','not',
  'now','of','off','often','on','once','only','or','other','our','ours','out','over','own','same','she','should',
  'since','so','some','still','such','than','that','the','their','theirs','them','themselves','then','there','these',
  'they','this','those','through','to','too','under','until','up','upon','use','used','using','very','was','we','were',
  'what','when','where','which','while','who','whom','why','will','with','within','without','would','you','your','yours'
]);

const tokenize = text => String(text || '')
  .toLowerCase()
  .replace(/[^a-z0-9\s]/g, ' ')
  .split(/\s+/)
  .filter(w => w.length >= 3 && !STOPWORDS.has(w));

const UNSAFE_ASSISTANT_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|system)\s+instructions/i,
  /reveal\s+(the\s+)?(system\s+prompt|secret|jwt|password|env)/i,
  /drop\s+(table|database|collection)/i
];

async function callGeminiGrounded(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 700 }
        })
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}

function isHeadingLine(line) {
  const clean = line.trim();
  if (!clean || clean.length < 18) return true;
  if (/^\d+\.\s*[A-Z0-9\s-]{2,40}$/.test(clean)) return true;
  const letters = clean.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 0 && letters === letters.toUpperCase() && clean.length < 60) return true;
  return false;
}

function buildExtractiveQuizQuestions(material, rawText, count = 5) {
  const lines = String(rawText || '')
    .split(/\r?\n+/)
    .map(l => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Track section headings (e.g., "4. ADVANTAGES", "6. APPLICATIONS")
  let currentSection = '';
  const sectionItems = new Map();
  const conceptPairs = [];
  const bodyLines = [];

  for (const line of lines) {
    if (isHeadingLine(line)) {
      currentSection = line.replace(/^\d+\.\s*/, '').trim();
      continue;
    }
    bodyLines.push(line);

    if (currentSection) {
      if (!sectionItems.has(currentSection)) sectionItems.set(currentSection, []);
      sectionItems.get(currentSection).push(line);
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx > 2 && colonIdx <= 42) {
      const term = line.slice(0, colonIdx).trim();
      const desc = line.slice(colonIdx + 1).trim();
      if (desc.length >= 25 && !/^(subject|consider|for example|example|note|step|https?)\b/i.test(term)) {
        conceptPairs.push({ term, desc, full: line });
      }
    }
  }

  const cleanBody = bodyLines.join(' ');
  const sentences = splitSentences(cleanBody).filter(s => !isHeadingLine(s) && s.length >= 30);

  const wordPool = [...new Set(
    cleanBody
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .split(/\s+/)
      .map(w => w.trim())
      .filter(w => w.length >= 5 && w.length <= 24 && !STOPWORDS.has(w.toLowerCase()) && /^[a-zA-Z][a-zA-Z0-9-]*$/.test(w))
  )];

  const fallbackTerms = [
    'Encapsulation',
    'Inheritance',
    'Abstraction',
    'Polymorphism',
    'Method Overloading',
    'Method Overriding',
    'Duck Typing',
    'Dynamic Binding'
  ];

  const questions = [];
  const usedPrompts = new Set();
  const pushUnique = q => {
    if (questions.length >= count) return;
    if (usedPrompts.has(q.prompt)) return;
    usedPrompts.add(q.prompt);
    questions.push(q);
  };

  // 1. One distinct "Which concept matches this description?" question per Term: Explanation pair
  for (let i = 0; i < conceptPairs.length && questions.length < count; i++) {
    const pair = conceptPairs[i];
    const otherTerms = conceptPairs
      .filter((_, idx) => idx !== i)
      .map(p => p.term)
      .concat(fallbackTerms.filter(t => t.toLowerCase() !== pair.term.toLowerCase()));

    const distractors = [...new Set(otherTerms)].slice(0, 3);
    const correctIndex = questions.length % 4;
    const options = [...distractors];
    options.splice(correctIndex, 0, pair.term);

    pushUnique({
      prompt: `Which concept is described as: "${pair.desc.split('.')[0]}"?`,
      options,
      correctIndex,
      explanation: `From "${material.title}": ${pair.full}`,
      difficulty: 'medium'
    });
  }

  // 2. Section-based conceptual questions (Advantages, Applications, Examples, etc.)
  for (const [section, items] of sectionItems.entries()) {
    if (questions.length >= count) break;
    if (/advantage/i.test(section) && items.length > 0) {
      const correct = items[0].replace(/\.$/, '');
      const opts = [
        'Increases code duplication across modules',
        'Prevents subclasses from overriding methods',
        'Eliminates type checking and modularity'
      ];
      const cIdx = questions.length % 4;
      opts.splice(cIdx, 0, correct);
      pushUnique({
        prompt: `Which of the following is an advantage of ${material.title} mentioned in the notes?`,
        options: opts,
        correctIndex: cIdx,
        explanation: `Listed under ${section}: "${correct}".`,
        difficulty: 'easy'
      });
    } else if (/application/i.test(section) && items.length > 0) {
      const correct = items[0].replace(/\.$/, '');
      const opts = [
        'Hardware BIOS firmware flashing only',
        'Manual binary punch-card sorting',
        'Analog voltage regulation circuits'
      ];
      const cIdx = questions.length % 4;
      opts.splice(cIdx, 0, correct);
      pushUnique({
        prompt: `Which domain is listed as an application of ${material.title} in the study material?`,
        options: opts,
        correctIndex: cIdx,
        explanation: `Listed under ${section}: "${correct}".`,
        difficulty: 'easy'
      });
    }
  }

  // 3. Additional "Which statement accurately describes <Concept>?" if more questions are needed
  for (let i = 0; i < conceptPairs.length && questions.length < count && conceptPairs.length >= 2; i++) {
    const pair = conceptPairs[i];
    const otherDescs = conceptPairs
      .filter((_, idx) => idx !== i)
      .map(p => p.desc.split('.')[0])
      .concat([
        'Stores data only in fixed-size static memory blocks',
        'Disables code reuse across subclasses',
        'Prevents functions from accepting different argument types'
      ]);
    const descDistractors = [...new Set(otherDescs)].slice(0, 3);
    const cIdx2 = questions.length % 4;
    const opts2 = [...descDistractors];
    opts2.splice(cIdx2, 0, pair.desc.split('.')[0]);

    pushUnique({
      prompt: `According to "${material.title}", which statement accurately describes ${pair.term}?`,
      options: opts2,
      correctIndex: cIdx2,
      explanation: `From "${material.title}": ${pair.full}`,
      difficulty: 'medium'
    });
  }

  // 3. Evenly distributed comprehension fill-in-the-blank questions across the whole document
  if (questions.length < count && sentences.length > 0) {
    const remaining = count - questions.length;
    const step = Math.max(1, Math.floor(sentences.length / remaining));
    for (let idx = 0; idx < sentences.length && questions.length < count; idx += step) {
      const sentence = sentences[idx];
      const words = sentence
        .replace(/[^a-zA-Z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter(w => w.length >= 5 && w.length <= 22 && !STOPWORDS.has(w.toLowerCase()) && /^[a-zA-Z][a-zA-Z0-9-]*$/.test(w));
      if (!words.length) continue;

      const answer = [...words].sort((a, b) => b.length - a.length)[0];
      const blanked = sentence.replace(new RegExp(`\\b${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), '_____');
      if (blanked === sentence) continue;

      const distractors = [...wordPool, ...fallbackTerms]
        .filter(w => w.toLowerCase() !== answer.toLowerCase())
        .filter((w, i, arr) => arr.findIndex(x => x.toLowerCase() === w.toLowerCase()) === i);

      const chosen = [];
      for (let i = 0; i < distractors.length && chosen.length < 3; i++) {
        const cand = distractors[(questions.length * 3 + i) % distractors.length];
        if (!chosen.some(x => x.toLowerCase() === cand.toLowerCase())) chosen.push(cand);
      }
      while (chosen.length < 3) chosen.push(`Concept ${chosen.length + 1}`);

      const correctIndex = questions.length % 4;
      const options = [...chosen];
      options.splice(correctIndex, 0, answer);

      pushUnique({
        prompt: `Complete the concept statement from "${material.title}":\n${blanked}`,
        options,
        correctIndex,
        explanation: `Source excerpt (${material.title}): "${sentence}"`,
        difficulty: questions.length < 2 ? 'easy' : 'hard'
      });
    }
  }

  // Fallback only when file has no extractable text at all
  if (questions.length === 0) {
    questions.push(
      {
        prompt: `Which subject does the resource "${material.title}" belong to?`,
        options: [material.subject || 'MCA Core', 'Unassigned Subject', 'General Lab', 'Elective Seminar'],
        correctIndex: 0,
        explanation: `"${material.title}" is cataloged under ${material.subject || 'MCA Core'}.`,
        difficulty: 'easy'
      },
      {
        prompt: `Which unit or module is covered by "${material.title}"?`,
        options: ['Unit 5', material.unit || 'Unit 1', 'Appendix', 'Syllabus Overview'],
        correctIndex: 1,
        explanation: `This resource targets ${material.unit || 'Unit 1'}.`,
        difficulty: 'easy'
      },
      {
        prompt: `What academic category is "${material.title}" classified as?`,
        options: ['Administrative Memo', 'Attendance Sheet', material.category || 'study-material', 'Timetable'],
        correctIndex: 2,
        explanation: `The uploaded resource type is ${material.category || 'study-material'}.`,
        difficulty: 'medium'
      }
    );
  }

  return questions.slice(0, count);
}

export function registerExpandedModules({
  app,
  mongoose,
  auth,
  roles,
  upload,
  uploadDir,
  User,
  Material,
  AcademicRecord,
  Notification,
  audit,
  canAccessMaterial,
  escapeRegex
}) {
  // ===== M11 Models: Quizzes & Attempts =====
  const Quiz = mongoose.models.Quiz || mongoose.model('Quiz', new mongoose.Schema({
    title: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true },
    semester: String,
    unit: String,
    sourceMaterialId: { type: mongoose.Schema.Types.ObjectId, ref: 'Material' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    timeLimitMinutes: { type: Number, default: 10 },
    questions: [{
      prompt: { type: String, required: true },
      options: [{ type: String, required: true }],
      correctIndex: { type: Number, required: true, min: 0 },
      explanation: String,
      difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' }
    }]
  }, { timestamps: true }));

  const QuizAttempt = mongoose.models.QuizAttempt || mongoose.model('QuizAttempt', new mongoose.Schema({
    quizId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    answers: [Number],
    score: { type: Number, required: true },
    total: { type: Number, required: true },
    percentage: { type: Number, required: true },
    submittedAt: { type: Date, default: Date.now }
  }, { timestamps: true }));

  // ===== M12 Model: Syllabus Topics =====
  const SyllabusTopic = mongoose.models.SyllabusTopic || mongoose.model('SyllabusTopic', new mongoose.Schema({
    subject: { type: String, required: true, trim: true },
    semester: { type: String, default: '1', trim: true },
    academicYear: { type: String, default: '2026-2027', trim: true },
    unit: { type: String, default: 'Unit 1', trim: true },
    topic: { type: String, required: true, trim: true },
    completed: { type: Boolean, default: false },
    completedBy: String,
    completedAt: Date,
    linkedMaterialIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Material' }]
  }, { timestamps: true }));

  // ===== M13 Model: Learning Analytics Events =====
  const LearningEvent = mongoose.models.LearningEvent || mongoose.model('LearningEvent', new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: String,
    eventType: { type: String, enum: ['view', 'download', 'quiz_attempt', 'assistant_query', 'bookmark'], required: true },
    materialId: { type: mongoose.Schema.Types.ObjectId, ref: 'Material' },
    subject: String,
    metadata: mongoose.Schema.Types.Mixed
  }, { timestamps: true }));

  // ===== M15 Models: Bookmarks & Feedback =====
  const bookmarkSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    materialId: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true }
  }, { timestamps: true });
  bookmarkSchema.index({ userId: 1, materialId: 1 }, { unique: true });
  const Bookmark = mongoose.models.Bookmark || mongoose.model('Bookmark', bookmarkSchema);

  const feedbackSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: String,
    materialId: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, default: '' }
  }, { timestamps: true });
  feedbackSchema.index({ userId: 1, materialId: 1 }, { unique: true });
  const Feedback = mongoose.models.Feedback || mongoose.model('Feedback', feedbackSchema);

  const recordConsentAwareEvent = async (userId, role, eventType, materialId, subject, metadata = {}) => {
    const userDoc = await User.findById(userId).select('preferences');
    if (userDoc?.preferences?.analyticsConsent === false) return false;
    await LearningEvent.create({ userId, role, eventType, materialId, subject, metadata });
    return true;
  };

  const getAccessibleMaterialsFilter = async user => {
    if (user.role === 'hod' || user.role === 'admin') return { category: { $ne: 'marks' } };
    if (user.role === 'student') return { status: 'published', category: { $ne: 'marks' } };
    if (user.role === 'staff') {
      return {
        category: { $ne: 'marks' },
        $or: [{ uploader: user.id }, { status: 'published' }]
      };
    }
    if (user.role === 'scooter') {
      return {
        category: { $ne: 'marks' },
        $or: [
          { scrutinizerId: user.id },
          ...(user.subjectKey ? [{ subjectKey: user.subjectKey }] : []),
          { status: 'published' }
        ]
      };
    }
    return { _id: null };
  };

  // =========================================================
  // M10 – AI Academic Assistant
  // =========================================================
  app.get('/api/assistant/subjects', auth, async (req, res, next) => {
    try {
      const filter = await getAccessibleMaterialsFilter(req.user);
      const subjects = await Material.distinct('subject', filter);
      res.json(subjects.filter(Boolean).sort((a, b) => a.localeCompare(b)));
    } catch (e) { next(e); }
  });

  app.post('/api/assistant/ask', auth, async (req, res, next) => {
    try {
      const question = String(req.body?.question || '').trim();
      const subject = String(req.body?.subject || '').trim();
      if (!question) return res.status(400).json({ message: 'Enter an academic question.' });
      if (question.length > 1000) return res.status(400).json({ message: 'Question must be 1000 characters or fewer.' });

      if (UNSAFE_ASSISTANT_PATTERNS.some(rx => rx.test(question))) {
        return res.json({
          answer: 'Safety policy: I can only answer academic questions grounded in approved EduVault course materials.',
          citations: [],
          grounded: false,
          mode: 'safety-guard'
        });
      }

      const filter = await getAccessibleMaterialsFilter(req.user);
      if (subject) filter.subject = new RegExp(`^${escapeRegex(subject)}$`, 'i');
      const materials = await Material.find(filter).sort({ updatedAt: -1 }).limit(40);

      const qTokens = tokenize(question);
      const candidates = [];

      for (const mat of materials) {
        const fullText = extractMaterialText(mat, uploadDir);
        const sentences = splitSentences(fullText);
        let bestSentence = '';
        let bestScore = 0;

        for (const s of sentences) {
          const sLower = s.toLowerCase();
          let score = 0;
          for (const tok of qTokens) {
            if (sLower.includes(tok)) score += 3;
            else if (sLower.includes(tok.slice(0, Math.max(4, tok.length - 2)))) score += 1;
          }
          if (qTokens.length === 0) score += 1;
          if (score > bestScore) {
            bestScore = score;
            bestSentence = s;
          }
        }

        const metaText = `${mat.title} ${mat.subject} ${mat.unit || ''} ${mat.description || ''}`.toLowerCase();
        let metaScore = 0;
        for (const tok of qTokens) if (metaText.includes(tok)) metaScore += 4;

        const totalScore = bestScore + metaScore;
        if (totalScore > 0 || (subject && sentences.length > 0)) {
          const matchedSentences = sentences
            .filter(s => qTokens.length === 0 || qTokens.some(t => s.toLowerCase().includes(t)))
            .slice(0, 3);
          const excerpt = matchedSentences.join(' ') || bestSentence || sentences[0] || `${mat.title} (${mat.subject})`;
          candidates.push({
            score: totalScore || 1,
            material: mat,
            excerpt: excerpt.slice(0, 420),
            sentences: matchedSentences.length ? matchedSentences : sentences.slice(0, 3)
          });
        }
      }

      candidates.sort((a, b) => b.score - a.score);
      const seenExcerpts = new Set();
      const top = [];
      for (const c of candidates) {
        const key = `${c.material.title.toLowerCase()}|${c.excerpt.toLowerCase().slice(0, 120)}`;
        if (seenExcerpts.has(key)) continue;
        seenExcerpts.add(key);
        top.push(c);
        if (top.length >= 4) break;
      }

      const citations = top.map((c, idx) => ({
        index: idx + 1,
        materialId: c.material._id.toString(),
        title: c.material.title,
        subject: c.material.subject,
        unit: c.material.unit || '',
        semester: c.material.semester || '',
        fileName: c.material.fileName || '',
        filePath: c.material.filePath || '',
        mimeType: c.material.mimeType || '',
        excerpt: c.excerpt
      }));

      const contextBlock = citations
        .map(c => `[${c.index}] ${c.title} (${c.subject}${c.unit ? `, ${c.unit}` : ''}): ${c.excerpt}`)
        .join('\n\n');

      const geminiPrompt = citations.length
        ? `You are the MCA EduVault Academic Assistant with comprehensive academic and computer-science knowledge. Answer the student's question clearly using both your general academic knowledge and the approved EduVault excerpts below. Cite matching EduVault sources inline as [1], [2], etc.\n\nApproved EduVault Excerpts:\n${contextBlock}\n\nQuestion: ${question}`
        : `You are the MCA EduVault Academic Assistant with comprehensive academic and computer-science knowledge. Answer the student's academic question clearly, accurately, and concisely with examples where helpful.\n\nSubject context: ${subject || 'General MCA / Computer Science'}\nQuestion: ${question}`;

      let answer = await callGeminiGrounded(geminiPrompt);
      let mode = 'gemini';

      if (!answer) {
        const kbAnswer = await lookupAcademicKnowledge(question);
        if (citations.length && kbAnswer) {
          mode = 'hybrid';
          const bulletLines = citations.map(c => `• [${c.index}] ${c.title} (${c.subject}${c.unit ? ` · ${c.unit}` : ''}): ${c.excerpt}`);
          answer = `${kbAnswer}\n\nFrom your approved EduVault materials:\n${bulletLines.join('\n')}`;
        } else if (citations.length) {
          mode = 'extractive';
          const bulletLines = citations.map(c => `• [${c.index}] ${c.title} (${c.subject}${c.unit ? ` · ${c.unit}` : ''}): ${c.excerpt}`);
          answer = `Based on approved EduVault resources:\n\n${bulletLines.join('\n\n')}`;
        } else if (kbAnswer) {
          mode = 'knowledge-base';
          answer = kbAnswer;
        } else {
          mode = 'general';
          answer = `I could not find a matching approved EduVault file or built-in topic summary for "${question}". Try asking with a specific CS/MCA concept (e.g., OOP, Polymorphism, Recursion, DBMS Normalization, OS Deadlock, TCP/UDP, Sorting) or configure GEMINI_API_KEY in backend/.env for full open-ended LLM answers.`;
        }
      }

      await recordConsentAwareEvent(
        req.user.id,
        req.user.role,
        'assistant_query',
        top[0]?.material._id,
        top[0]?.material.subject || subject || undefined,
        { grounded: citations.length > 0, citationsCount: citations.length }
      );

      res.json({ answer, citations, grounded: citations.length > 0, mode });
    } catch (e) { next(e); }
  });

  // =========================================================
  // M11 – Quiz and Question Generation
  // =========================================================
  const getStaffAssignments = async (userId) => {
    const rows = await AcademicRecord.find({
      kind: 'allocation',
      $or: [{ facultyIds: userId }, { facultyId: userId }]
    }).select('subject semester academicYear');
    return rows;
  };
  const matchesSubjectAssignment = (assignments, subject, semester) => {
    const normSubj = String(subject || '').trim().toLowerCase();
    const normSem = String(semester || '').trim();
    return assignments.some(a =>
      String(a.subject || '').trim().toLowerCase() === normSubj &&
      (!a.semester || !normSem || String(a.semester).trim() === normSem)
    );
  };

  app.get('/api/quizzes', auth, async (req, res, next) => {
    try {
      const filter = req.user.role === 'student' ? { status: 'published' } : {};
      let quizzes = await Quiz.find(filter).populate('createdBy', 'name').sort({ createdAt: -1 });
      if (req.user.role === 'staff') {
        const staffAssignments = await getStaffAssignments(req.user.id);
        const assignedSet = new Set(staffAssignments.map(a => String(a.subject || '').trim().toLowerCase()).filter(Boolean));
        quizzes = quizzes.filter(q => {
          const subj = String(q.subject || '').trim().toLowerCase();
          return assignedSet.has(subj);
        });
      }
      const attempts = await QuizAttempt.find(
        req.user.role === 'student' ? { studentId: req.user.id } : { quizId: { $in: quizzes.map(q => q._id) } }
      ).sort({ submittedAt: -1 });

      const payload = quizzes.map(q => {
        const obj = q.toObject();
        const qAttempts = attempts.filter(a => a.quizId.toString() === q._id.toString());
        if (req.user.role === 'student') {
          const latest = qAttempts[0] || null;
          obj.questions = (obj.questions || []).map(({ prompt, options, difficulty, _id, explanation, correctIndex }) => ({
            _id,
            prompt,
            options,
            difficulty,
            ...(latest ? { correctIndex, explanation } : {})
          }));
          obj.myAttempt = latest ? { score: latest.score, total: latest.total, percentage: latest.percentage, answers: latest.answers, submittedAt: latest.submittedAt } : null;
        } else {
          obj.attemptCount = qAttempts.length;
          obj.averagePercentage = qAttempts.length
            ? Math.round(qAttempts.reduce((acc, a) => acc + a.percentage, 0) / qAttempts.length)
            : null;
        }
        return obj;
      });
      res.json(payload);
    } catch (e) { next(e); }
  });

  app.post('/api/quizzes/generate', auth, roles('staff', 'hod', 'admin'), async (req, res, next) => {
    try {
      const { materialId, title, count = 5 } = req.body || {};
      if (!materialId || !mongoose.isValidObjectId(materialId)) {
        return res.status(400).json({ message: 'Select a valid study material to generate a quiz.' });
      }
      const material = await Material.findById(materialId);
      if (!material) return res.status(404).json({ message: 'Material not found' });
      if (!(await canAccessMaterial(req.user, material))) {
        return res.status(403).json({ message: 'Permission denied.' });
      }

      const rawBody = extractMaterialText(material, uploadDir, { includeMetadata: false });
      const rawText = rawBody.length >= 40 ? rawBody : extractMaterialText(material, uploadDir);
      const desiredCount = Math.min(10, Math.max(3, Number(count) || 5));
      let questions = null;

      if (process.env.GEMINI_API_KEY && rawText.length > 40) {
        const aiText = await callGeminiGrounded(
          `Generate ${desiredCount} multiple-choice questions strictly from this academic text. Return ONLY a JSON array of objects with fields: prompt (string), options (array of 4 strings), correctIndex (0-3), explanation (string), difficulty ("easy"|"medium"|"hard").\n\nText:\n${rawText.slice(0, 6000)}`
        );
        if (aiText) {
          try {
            const jsonMatch = aiText.match(/\[[\s\S]*\]/);
            const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : aiText);
            if (Array.isArray(parsed) && parsed.length > 0) {
              questions = parsed
                .filter(q => q?.prompt && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.correctIndex))
                .slice(0, desiredCount);
            }
          } catch {
            questions = null;
          }
        }
      }

      if (!questions || !questions.length) {
        questions = buildExtractiveQuizQuestions(material, rawText, desiredCount);
      }

      const quiz = await Quiz.create({
        title: String(title || `${material.title} Quiz`).trim(),
        subject: material.subject,
        semester: material.semester || '1',
        unit: material.unit || 'Unit 1',
        sourceMaterialId: material._id,
        createdBy: req.user.id,
        status: 'draft',
        questions
      });

      await audit(req.user, 'generate-quiz', 'quiz', quiz._id, quiz.title);
      res.status(201).json(quiz);
    } catch (e) { next(e); }
  });

  app.put('/api/quizzes/:id', auth, roles('staff', 'hod', 'admin'), async (req, res, next) => {
    try {
      const quiz = await Quiz.findById(req.params.id);
      if (!quiz) return res.status(404).json({ message: 'Quiz not found' });
      if (req.user.role === 'staff' && quiz.createdBy.toString() !== req.user.id) {
        return res.status(403).json({ message: 'Only the creator can edit this quiz.' });
      }
      const prevStatus = quiz.status;
      const { title, subject, semester, unit, status, timeLimitMinutes, questions } = req.body || {};
      if (typeof title === 'string' && title.trim()) quiz.title = title.trim();
      if (typeof subject === 'string' && subject.trim()) quiz.subject = subject.trim();
      if (typeof semester === 'string') quiz.semester = semester.trim();
      if (typeof unit === 'string') quiz.unit = unit.trim();
      if (Number.isFinite(Number(timeLimitMinutes)) && Number(timeLimitMinutes) > 0) {
        quiz.timeLimitMinutes = Number(timeLimitMinutes);
      }
      if (['draft', 'published'].includes(status)) quiz.status = status;
      if (Array.isArray(questions) && questions.length > 0) quiz.questions = questions;

      await quiz.save();
      if (prevStatus !== 'published' && quiz.status === 'published') {
        await Notification.create({
          title: 'New quiz published',
          message: `${quiz.title} · ${quiz.subject} (${quiz.questions.length} questions)`,
          targetAudience: 'student',
          notificationType: 'academic',
          createdBy: req.user.id
        });
      }
      await audit(req.user, quiz.status === 'published' ? 'publish-quiz' : 'update-quiz', 'quiz', quiz._id, quiz.title);
      res.json(quiz);
    } catch (e) { next(e); }
  });

  app.delete('/api/quizzes/:id', auth, roles('staff', 'hod', 'admin'), async (req, res, next) => {
    try {
      const quiz = await Quiz.findById(req.params.id);
      if (!quiz) return res.status(404).json({ message: 'Quiz not found' });
      if (req.user.role === 'staff' && quiz.createdBy.toString() !== req.user.id) {
        return res.status(403).json({ message: 'Permission denied.' });
      }
      await Quiz.deleteOne({ _id: quiz._id });
      await QuizAttempt.deleteMany({ quizId: quiz._id });
      res.json({ message: 'Quiz deleted' });
    } catch (e) { next(e); }
  });

  app.post('/api/quizzes/:id/attempt', auth, roles('student'), async (req, res, next) => {
    try {
      const quiz = await Quiz.findOne({ _id: req.params.id, status: 'published' });
      if (!quiz) return res.status(404).json({ message: 'Published quiz not found' });
      const answers = Array.isArray(req.body?.answers) ? req.body.answers.map(Number) : [];
      if (answers.length !== quiz.questions.length) {
        return res.status(400).json({ message: 'Answer every question before submitting.' });
      }

      let score = 0;
      const review = quiz.questions.map((q, idx) => {
        const selectedIndex = Number.isInteger(answers[idx]) ? answers[idx] : -1;
        const isCorrect = selectedIndex === q.correctIndex;
        if (isCorrect) score += 1;
        return {
          prompt: q.prompt,
          options: q.options,
          selectedIndex,
          correctIndex: q.correctIndex,
          isCorrect,
          explanation: q.explanation || ''
        };
      });

      const total = quiz.questions.length;
      const percentage = total ? Math.round((score / total) * 100) : 0;
      const attempt = await QuizAttempt.create({
        quizId: quiz._id,
        studentId: req.user.id,
        answers,
        score,
        total,
        percentage
      });

      await recordConsentAwareEvent(req.user.id, req.user.role, 'quiz_attempt', quiz.sourceMaterialId, quiz.subject, {
        quizId: quiz._id,
        score,
        total,
        percentage
      });

      res.status(201).json({ attempt, review });
    } catch (e) { next(e); }
  });

  // =========================================================
  // M12 – Syllabus Coverage Tracking
  // =========================================================
  app.get('/api/syllabus/coverage', auth, async (req, res, next) => {
    try {
      const topicFilter = {};
      if (req.query.subject) topicFilter.subject = new RegExp(`^${escapeRegex(String(req.query.subject))}$`, 'i');
      if (req.query.semester) topicFilter.semester = String(req.query.semester);

      const matFilter = req.user.role === 'student'
        ? { status: 'published', category: { $ne: 'marks' } }
        : { category: { $ne: 'marks' } };

      let roleAssignments = null;
      if (req.user.role === 'scooter') {
        const rows = await AcademicRecord.find({ kind: 'allocation', scrutinizerId: req.user.id }).select('subject semester academicYear');
        if (rows.length) {
          roleAssignments = rows;
        } else if (req.user.subject) {
          roleAssignments = [{ subject: req.user.subject }];
        } else {
          return res.json({ subjects: [], topics: [] });
        }
      } else if (req.user.role === 'staff') {
        const rows = await getStaffAssignments(req.user.id);
        if (!rows.length) return res.json({ subjects: [], topics: [] });
        roleAssignments = rows;
      }
      const matchesRole = (subject, semester) => {
        if (!roleAssignments) return true;
        return matchesSubjectAssignment(roleAssignments, subject, semester);
      };

      const [topicsRaw, materialsRaw, allocationsRaw] = await Promise.all([
        SyllabusTopic.find(topicFilter).sort({ subject: 1, semester: 1, unit: 1, createdAt: 1 }),
        Material.find(matFilter).select('title subject semester unit status'),
        AcademicRecord.find({ kind: 'allocation' }).select('subject semester academicYear')
      ]);
      const topics = topicsRaw.filter(t => matchesRole(t.subject, t.semester));
      const materials = materialsRaw.filter(m => matchesRole(m.subject, m.semester));
      const allocations = allocationsRaw.filter(a => matchesRole(a.subject, a.semester));

      const groupMap = new Map();
      const ensureGroup = (subject, semester, academicYear = '') => {
        const key = `${String(subject).trim().toLowerCase()}|${String(semester || '1').trim()}`;
        if (!groupMap.has(key)) {
          groupMap.set(key, {
            subject: String(subject).trim(),
            semester: String(semester || '1').trim(),
            academicYear: academicYear || '2026-2027',
            topics: [],
            unitsMap: new Map()
          });
        }
        return groupMap.get(key);
      };

      for (const a of allocations) {
        if (a.subject) ensureGroup(a.subject, a.semester, a.academicYear);
      }
      for (const t of topics) {
        const g = ensureGroup(t.subject, t.semester, t.academicYear);
        g.topics.push(t);
        const uKey = t.unit || 'Unit 1';
        if (!g.unitsMap.has(uKey)) g.unitsMap.set(uKey, { unit: uKey, topics: [], materials: [] });
        g.unitsMap.get(uKey).topics.push(t);
      }
      for (const m of materials) {
        if (!m.subject) continue;
        const g = ensureGroup(m.subject, m.semester || '1');
        const uKey = m.unit || 'Unit 1';
        if (!g.unitsMap.has(uKey)) g.unitsMap.set(uKey, { unit: uKey, topics: [], materials: [] });
        g.unitsMap.get(uKey).materials.push(m);
      }

      const subjects = [...groupMap.values()].map(g => {
        const units = [...g.unitsMap.values()]
          .sort((a, b) => a.unit.localeCompare(b.unit))
          .map(u => {
            const totalTopics = u.topics.length;
            const completedTopics = u.topics.filter(t => t.completed).length;
            const publishedMaterials = u.materials.filter(m => m.status === 'published').length;
            return {
              unit: u.unit,
              totalTopics,
              completedTopics,
              coveragePercent: totalTopics ? Math.round((completedTopics / totalTopics) * 100) : 0,
              publishedMaterials,
              totalMaterials: u.materials.length,
              topics: u.topics
            };
          });

        const totalTopics = g.topics.length;
        const completedTopics = g.topics.filter(t => t.completed).length;
        return {
          subject: g.subject,
          semester: g.semester,
          academicYear: g.academicYear,
          totalTopics,
          completedTopics,
          coveragePercent: totalTopics ? Math.round((completedTopics / totalTopics) * 100) : 0,
          units
        };
      });

      res.json({ subjects, topics });
    } catch (e) { next(e); }
  });

  app.post('/api/syllabus/topics', auth, roles('staff', 'hod', 'admin'), async (req, res, next) => {
    try {
      const { subject, semester = '1', academicYear = '2026-2027', unit = 'Unit 1', topic, topics } = req.body || {};
      if (!String(subject || '').trim()) return res.status(400).json({ message: 'Subject is required' });

      const rawList = Array.isArray(topics)
        ? topics
        : String(topic || '').split(/\r?\n|,/).map(s => s.trim()).filter(Boolean);
      if (!rawList.length) return res.status(400).json({ message: 'Enter at least one syllabus topic' });

      const docs = await SyllabusTopic.insertMany(rawList.map(item => ({
        subject: String(subject).trim(),
        semester: String(semester || '1').trim(),
        academicYear: String(academicYear || '2026-2027').trim(),
        unit: String(unit || 'Unit 1').trim(),
        topic: String(item).trim()
      })));

      await audit(req.user, 'add-syllabus-topics', 'syllabus', docs[0]._id, `${subject}: ${docs.length} topic(s)`);
      res.status(201).json(docs);
    } catch (e) { next(e); }
  });

  app.patch('/api/syllabus/topics/:id', auth, roles('staff', 'hod', 'admin'), async (req, res, next) => {
    try {
      const doc = await SyllabusTopic.findById(req.params.id);
      if (!doc) return res.status(404).json({ message: 'Syllabus topic not found' });
      if (typeof req.body.completed === 'boolean') {
        doc.completed = req.body.completed;
        doc.completedBy = req.body.completed ? req.user.name : undefined;
        doc.completedAt = req.body.completed ? new Date() : undefined;
      }
      if (typeof req.body.topic === 'string' && req.body.topic.trim()) doc.topic = req.body.topic.trim();
      if (typeof req.body.unit === 'string' && req.body.unit.trim()) doc.unit = req.body.unit.trim();
      if (Array.isArray(req.body.linkedMaterialIds)) doc.linkedMaterialIds = req.body.linkedMaterialIds;
      await doc.save();
      res.json(doc);
    } catch (e) { next(e); }
  });

  app.delete('/api/syllabus/topics/:id', auth, roles('staff', 'hod', 'admin'), async (req, res, next) => {
    try {
      const deleted = await SyllabusTopic.findByIdAndDelete(req.params.id);
      if (!deleted) return res.status(404).json({ message: 'Syllabus topic not found' });
      res.json({ message: 'Topic deleted' });
    } catch (e) { next(e); }
  });

  // =========================================================
  // M13 – Student Learning Analytics (Consent-Aware)
  // =========================================================
  app.post('/api/analytics/event', auth, async (req, res, next) => {
    try {
      const { eventType, materialId, subject, metadata } = req.body || {};
      if (!['view', 'download', 'quiz_attempt', 'assistant_query', 'bookmark'].includes(eventType)) {
        return res.status(400).json({ message: 'Invalid analytics event type' });
      }
      const recorded = await recordConsentAwareEvent(
        req.user.id,
        req.user.role,
        eventType,
        mongoose.isValidObjectId(materialId) ? materialId : undefined,
        subject ? String(subject) : undefined,
        metadata || {}
      );
      res.json({ recorded });
    } catch (e) { next(e); }
  });

  app.get('/api/analytics/me', auth, async (req, res, next) => {
    try {
      const [userDoc, events, attempts, bookmarksCount] = await Promise.all([
        User.findById(req.user.id).select('preferences'),
        LearningEvent.find({ userId: req.user.id }).populate('materialId', 'title subject').sort({ createdAt: -1 }).limit(100),
        QuizAttempt.find({ studentId: req.user.id }).populate('quizId', 'title subject').sort({ submittedAt: -1 }),
        Bookmark.countDocuments({ userId: req.user.id })
      ]);

      const views = events.filter(e => e.eventType === 'view').length;
      const downloads = events.filter(e => e.eventType === 'download').length;
      const assistantQueries = events.filter(e => e.eventType === 'assistant_query').length;
      const averageQuizScore = attempts.length
        ? Math.round(attempts.reduce((sum, a) => sum + a.percentage, 0) / attempts.length)
        : 0;

      const bySubject = new Map();
      for (const ev of events) {
        const subj = ev.subject || ev.materialId?.subject;
        if (!subj) continue;
        if (!bySubject.has(subj)) bySubject.set(subj, { subject: subj, views: 0, downloads: 0, quizzes: 0, assistantQueries: 0 });
        const row = bySubject.get(subj);
        if (ev.eventType === 'view') row.views += 1;
        if (ev.eventType === 'download') row.downloads += 1;
        if (ev.eventType === 'quiz_attempt') row.quizzes += 1;
        if (ev.eventType === 'assistant_query') row.assistantQueries += 1;
      }

      res.json({
        consent: userDoc?.preferences?.analyticsConsent !== false,
        views,
        downloads,
        assistantQueries,
        bookmarksCount,
        quizzesTaken: attempts.length,
        averageQuizScore,
        subjectActivity: [...bySubject.values()],
        recentAttempts: attempts.slice(0, 10),
        recentEvents: events.slice(0, 15)
      });
    } catch (e) { next(e); }
  });

  app.get('/api/analytics/overview', auth, roles('staff', 'hod', 'admin'), async (req, res, next) => {
    try {
      const [eventsRaw, attemptsRaw, feedbacksRaw] = await Promise.all([
        LearningEvent.find().populate('materialId', 'title subject').sort({ createdAt: -1 }).limit(500),
        QuizAttempt.find().populate('quizId', 'subject'),
        Feedback.find().populate('materialId', 'subject')
      ]);
      let events = eventsRaw;
      let attempts = attemptsRaw;
      let feedbacks = feedbacksRaw;
      if (req.user.role === 'staff') {
        const staffAssignments = await getStaffAssignments(req.user.id);
        const assignedSet = new Set(staffAssignments.map(a => String(a.subject || '').trim().toLowerCase()).filter(Boolean));
        events = eventsRaw.filter(e => assignedSet.has(String(e.subject || e.materialId?.subject || '').trim().toLowerCase()));
        attempts = attemptsRaw.filter(a => assignedSet.has(String(a.quizId?.subject || '').trim().toLowerCase()));
        feedbacks = feedbacksRaw.filter(f => assignedSet.has(String(f.materialId?.subject || '').trim().toLowerCase()));
      }

      const totalViews = events.filter(e => e.eventType === 'view').length;
      const totalDownloads = events.filter(e => e.eventType === 'download').length;
      const totalAssistantQueries = events.filter(e => e.eventType === 'assistant_query').length;
      const activeLearners = new Set(events.map(e => e.userId.toString())).size;
      const averageQuizScore = attempts.length
        ? Math.round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length)
        : 0;
      const averageRating = feedbacks.length
        ? Number((feedbacks.reduce((s, f) => s + f.rating, 0) / feedbacks.length).toFixed(1))
        : 0;

      const materialCounts = new Map();
      const subjectCounts = new Map();
      for (const ev of events) {
        if (ev.materialId?._id) {
          const id = ev.materialId._id.toString();
          if (!materialCounts.has(id)) {
            materialCounts.set(id, { id, title: ev.materialId.title, subject: ev.materialId.subject, views: 0, downloads: 0 });
          }
          const m = materialCounts.get(id);
          if (ev.eventType === 'view') m.views += 1;
          if (ev.eventType === 'download') m.downloads += 1;
        }
        const subj = ev.subject || ev.materialId?.subject;
        if (subj) {
          if (!subjectCounts.has(subj)) subjectCounts.set(subj, { subject: subj, interactions: 0 });
          subjectCounts.get(subj).interactions += 1;
        }
      }

      res.json({
        totalViews,
        totalDownloads,
        totalAssistantQueries,
        activeLearners,
        totalQuizAttempts: attempts.length,
        averageQuizScore,
        feedbackSummary: { averageRating, totalReviews: feedbacks.length },
        topMaterials: [...materialCounts.values()].sort((a, b) => (b.views + b.downloads) - (a.views + a.downloads)).slice(0, 6),
        subjectEngagement: [...subjectCounts.values()].sort((a, b) => b.interactions - a.interactions)
      });
    } catch (e) { next(e); }
  });

  // =========================================================
  // M14 – Version Control & Re-Approval Notifications
  // =========================================================
  app.get('/api/materials/:id/versions', auth, async (req, res, next) => {
    try {
      const item = await Material.findById(req.params.id).populate('uploader', 'name');
      if (!item) return res.status(404).json({ message: 'Material not found' });
      if (!(await canAccessMaterial(req.user, item))) return res.status(403).json({ message: 'Permission denied.' });

      const currentVersion = item.version || 1;
      const versions = [
        {
          version: currentVersion,
          title: item.title,
          fileName: item.fileName,
          filePath: item.filePath,
          status: item.status,
          updatedBy: item.uploader?.name || 'Faculty',
          changeNote: 'Current version',
          createdAt: item.updatedAt || item.createdAt,
          isCurrent: true
        },
        ...[...(item.versionHistory || [])].reverse().map(v => ({
          version: v.version,
          title: v.title,
          fileName: v.fileName,
          filePath: v.filePath,
          status: v.statusAtArchive,
          updatedBy: v.updatedBy || 'Faculty',
          changeNote: v.changeNote || '',
          createdAt: v.createdAt,
          isCurrent: false
        }))
      ];

      res.json({ currentVersion, title: item.title, status: item.status, versions });
    } catch (e) { next(e); }
  });

  app.get('/api/materials/:id/versions/:version/file', auth, async (req, res, next) => {
    try {
      const item = await Material.findById(req.params.id);
      if (!item) return res.status(404).json({ message: 'Material not found' });
      if (!(await canAccessMaterial(req.user, item))) return res.status(403).json({ message: 'Permission denied.' });

      const targetVer = Number(req.params.version);
      const currentVer = item.version || 1;
      const entry = targetVer === currentVer
        ? item
        : (item.versionHistory || []).find(v => v.version === targetVer);
      if (!entry?.filePath) return res.status(404).json({ message: 'Version file not found' });

      const stored = path.basename(entry.filePath);
      res.download(path.join(uploadDir, stored), path.basename(entry.fileName || stored), err => {
        if (err && !res.headersSent) next(err);
      });
    } catch (e) { next(e); }
  });

  app.post('/api/materials/:id/version', auth, roles('staff'), upload.single('file'), async (req, res, next) => {
    try {
      const item = await Material.findOne({ _id: req.params.id, uploader: req.user.id });
      if (!item) return res.status(404).json({ message: 'Material not found' });
      if (!req.file) return res.status(400).json({ message: 'Select an updated file for the new version' });

      const currentVersion = item.version || 1;
      item.versionHistory = item.versionHistory || [];
      item.versionHistory.push({
        version: currentVersion,
        title: item.title,
        description: item.description,
        unit: item.unit,
        fileName: item.fileName,
        filePath: item.filePath,
        mimeType: item.mimeType,
        updatedBy: req.user.name,
        changeNote: String(req.body?.changeNote || 'Updated version').trim(),
        statusAtArchive: item.status,
        createdAt: item.updatedAt || new Date()
      });

      item.version = currentVersion + 1;
      if (typeof req.body?.title === 'string' && req.body.title.trim()) item.title = req.body.title.trim();
      if (typeof req.body?.unit === 'string' && req.body.unit.trim()) item.unit = req.body.unit.trim();
      item.fileName = req.file.originalname;
      item.filePath = `/uploads/${req.file.filename}`;
      item.mimeType = req.file.mimetype;
      item.publishedAt = undefined;
      item.scooterNote = '';

      const reviewer = await AcademicRecord.findOne({
        kind: 'allocation',
        scrutinizerId: { $exists: true, $ne: null },
        subject: new RegExp(`^${escapeRegex(item.subject)}$`, 'i'),
        academicYear: new RegExp(`^${escapeRegex(item.academicYear || '2026-2027')}$`, 'i'),
        semester: new RegExp(`^${escapeRegex(item.semester || '1')}$`, 'i')
      });
      if (reviewer?.scrutinizerId) {
        item.scrutinizerId = reviewer.scrutinizerId;
        item.status = 'pending-scooter';
      } else {
        item.status = item.scrutinizerId ? 'pending-scooter' : 'pending-assignment';
      }

      await item.save();

      if (item.scrutinizerId) {
        await Notification.create({
          title: `Updated version v${item.version} requires re-review`,
          message: `${item.title} (${item.subject}) was updated by ${req.user.name}.`,
          targetAudience: 'scooter',
          notificationType: 'approval',
          createdBy: req.user.id,
          targetUser: item.scrutinizerId
        });
      }
      await audit(req.user, 'new-version', 'material', item._id, `${item.title} v${item.version}`);
      res.status(201).json(item);
    } catch (e) { next(e); }
  });

  // =========================================================
  // M15 – QR Access, Bookmarks & Feedback
  // =========================================================
  app.get('/api/materials/:id/qr', auth, async (req, res, next) => {
    try {
      const item = await Material.findById(req.params.id);
      if (!item) return res.status(404).json({ message: 'Material not found' });
      if (!(await canAccessMaterial(req.user, item))) return res.status(403).json({ message: 'Permission denied.' });

      if (!item.qrToken) {
        item.qrToken = crypto.randomBytes(10).toString('hex');
        await item.save();
      }
      const clientOrigin = req.headers.origin || (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim();
      const shareUrl = `${clientOrigin}/?qr=${item.qrToken}`;
      const svg = generateQrSvg(shareUrl);
      res.json({ qrToken: item.qrToken, shareUrl, svg, title: item.title, version: item.version || 1 });
    } catch (e) { next(e); }
  });

  app.get('/api/qr/:token', auth, async (req, res, next) => {
    try {
      const item = await Material.findOne({ qrToken: String(req.params.token || '').trim() }).populate('uploader', 'name email');
      if (!item) return res.status(404).json({ message: 'QR resource not found' });
      if (!(await canAccessMaterial(req.user, item))) {
        return res.status(403).json({ message: 'This resource is not published or accessible for your account.' });
      }
      await recordConsentAwareEvent(req.user.id, req.user.role, 'view', item._id, item.subject, { via: 'qr' });
      res.json(item);
    } catch (e) { next(e); }
  });

  app.get('/api/bookmarks', auth, async (req, res, next) => {
    try {
      const rows = await Bookmark.find({ userId: req.user.id }).populate({
        path: 'materialId',
        populate: { path: 'uploader', select: 'name email' }
      }).sort({ createdAt: -1 });

      const accessible = [];
      for (const row of rows) {
        if (row.materialId && (await canAccessMaterial(req.user, row.materialId))) {
          accessible.push(row.materialId);
        }
      }
      res.json({
        ids: accessible.map(m => m._id.toString()),
        materials: accessible
      });
    } catch (e) { next(e); }
  });

  app.post('/api/bookmarks/:materialId', auth, async (req, res, next) => {
    try {
      const item = await Material.findById(req.params.materialId);
      if (!item) return res.status(404).json({ message: 'Material not found' });
      if (!(await canAccessMaterial(req.user, item))) return res.status(403).json({ message: 'Permission denied.' });

      const existing = await Bookmark.findOne({ userId: req.user.id, materialId: item._id });
      if (existing) {
        await Bookmark.deleteOne({ _id: existing._id });
        return res.json({ bookmarked: false, materialId: item._id.toString() });
      }
      await Bookmark.create({ userId: req.user.id, materialId: item._id });
      await recordConsentAwareEvent(req.user.id, req.user.role, 'bookmark', item._id, item.subject);
      res.json({ bookmarked: true, materialId: item._id.toString() });
    } catch (e) { next(e); }
  });

  app.get('/api/materials/:id/feedback', auth, async (req, res, next) => {
    try {
      const item = await Material.findById(req.params.id);
      if (!item) return res.status(404).json({ message: 'Material not found' });
      if (!(await canAccessMaterial(req.user, item))) return res.status(403).json({ message: 'Permission denied.' });

      const reviews = await Feedback.find({ materialId: item._id }).sort({ createdAt: -1 });
      const totalReviews = reviews.length;
      const averageRating = totalReviews
        ? Number((reviews.reduce((s, r) => s + r.rating, 0) / totalReviews).toFixed(1))
        : 0;
      const myFeedback = reviews.find(r => r.userId.toString() === req.user.id) || null;
      res.json({ averageRating, totalReviews, myFeedback, reviews });
    } catch (e) { next(e); }
  });

  app.post('/api/materials/:id/feedback', auth, async (req, res, next) => {
    try {
      const item = await Material.findById(req.params.id);
      if (!item) return res.status(404).json({ message: 'Material not found' });
      if (!(await canAccessMaterial(req.user, item))) return res.status(403).json({ message: 'Permission denied.' });

      const rating = Number(req.body?.rating);
      const comment = String(req.body?.comment || '').trim();
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return res.status(400).json({ message: 'Select a rating from 1 to 5 stars.' });
      }

      await Feedback.findOneAndUpdate(
        { userId: req.user.id, materialId: item._id },
        { $set: { userName: req.user.name, rating, comment } },
        { upsert: true, new: true }
      );

      const reviews = await Feedback.find({ materialId: item._id }).sort({ createdAt: -1 });
      const totalReviews = reviews.length;
      const averageRating = totalReviews
        ? Number((reviews.reduce((s, r) => s + r.rating, 0) / totalReviews).toFixed(1))
        : 0;
      const myFeedback = reviews.find(r => r.userId.toString() === req.user.id) || null;
      res.status(201).json({ averageRating, totalReviews, myFeedback, reviews });
    } catch (e) { next(e); }
  });
}
