import type { Quiz, QuizAttempt, QuizQuestion, UserProfile } from '../types';
import { supabase, IS_DEMO_MODE } from './supabase';
import { newId } from './storage';

// Local cache, so the pages render instantly and keep working without Supabase (demo/offline mode)
const KEYS = { QUIZZES: 'mitra_quizzes_v1', ATTEMPTS: 'mitra_quiz_attempts_v1' };

const read = <T>(key: string): T[] => {
  try {
    return JSON.parse(localStorage.getItem(key) || '[]') as T[];
  } catch {
    return [];
  }
};
const write = <T>(key: string, list: T[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (err) {
    console.warn('Quiz cache write failed:', err);
  }
};

export const LocalQuizzes = {
  all: () => read<Quiz>(KEYS.QUIZZES),
  get: (id: string) => read<Quiz>(KEYS.QUIZZES).find((q) => q.id === id),
  save(quiz: Quiz) {
    const list = read<Quiz>(KEYS.QUIZZES).filter((q) => q.id !== quiz.id);
    write(KEYS.QUIZZES, [quiz, ...list]);
  },
  remove: (id: string) => write(KEYS.QUIZZES, read<Quiz>(KEYS.QUIZZES).filter((q) => q.id !== id)),
  replaceAll: (list: Quiz[]) => write(KEYS.QUIZZES, list),
  attempts: () => read<QuizAttempt>(KEYS.ATTEMPTS),
  saveAttempt(a: QuizAttempt) {
    const list = read<QuizAttempt>(KEYS.ATTEMPTS).filter((x) => x.id !== a.id && !(x.quiz_id === a.quiz_id && x.student_id === a.student_id));
    write(KEYS.ATTEMPTS, [a, ...list]);
  },
  removeAttempt: (id: string) => write(KEYS.ATTEMPTS, read<QuizAttempt>(KEYS.ATTEMPTS).filter((x) => x.id !== id))
};

export interface CloudResult {
  ok: boolean;
  /** The quiz tables do not exist yet: supabase/quiz_schema.sql has not been run */
  missingTables?: boolean;
  message?: string;
}

type PgError = { code?: string; message?: string } | null;

const isMissingTable = (err: PgError) =>
  !!err && (err.code === '42P01' || err.code === 'PGRST205' || err.code === 'PGRST202' || /does not exist|schema cache|could not find/i.test(err.message || ''));

const fail = (err: PgError): CloudResult => ({
  ok: false,
  missingTables: isMissingTable(err),
  message: err?.message || 'Gagal terhubung ke server.'
});

const db = () => supabase as any;

// ---------------------------------------------------------------- helpers

export const emptyQuestion = (): QuizQuestion => ({ id: newId(), text: '', options: ['', '', '', ''], correct_index: undefined });

export const classMatches = (quiz: Quiz, className?: string | null): boolean =>
  quiz.target_classes.length === 0 ||
  (!!className && quiz.target_classes.some((c) => c.trim().toLowerCase() === className.trim().toLowerCase()));

export const gradeAnswers = (quiz: Quiz, answers: Record<string, number>) => {
  const keyed = quiz.questions.filter((q) => typeof q.correct_index === 'number');
  const correct = keyed.filter((q) => answers[q.id] === q.correct_index).length;
  const total = keyed.length;
  return { correct, total, score: total ? Math.round((correct * 1000) / total) / 10 : 0 };
};

// Same order every time for the same student, different between students
const seededRandom = (seed: string) => {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
};

export const seededShuffle = <T>(items: T[], seed: string): T[] => {
  const rnd = seededRandom(seed);
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

const fromRow = (row: any): Quiz => ({
  id: row.id,
  title: row.title || '',
  subject: row.subject || '',
  description: row.description || '',
  target_classes: row.target_classes || [],
  duration_minutes: row.duration_minutes || 30,
  shuffle: row.shuffle ?? true,
  show_score: row.show_score ?? true,
  status: row.status === 'draft' ? 'draft' : 'active',
  questions: Array.isArray(row.questions) ? row.questions : [],
  created_at: row.created_at,
  updated_at: row.updated_at,
  created_by: row.created_by
});

// ---------------------------------------------------------------- teacher

export const loadQuizzesForTeacher = async (): Promise<CloudResult & { quizzes: Quiz[] }> => {
  if (IS_DEMO_MODE) return { ok: true, quizzes: LocalQuizzes.all() };
  const [quizRes, keyRes] = await Promise.all([
    db().from('quizzes').select('*').order('created_at', { ascending: false }),
    db().from('quiz_keys').select('*')
  ]);
  if (quizRes.error) return { ...fail(quizRes.error), quizzes: LocalQuizzes.all() };
  const keys = new Map<string, Record<string, number>>(
    (keyRes.data || []).map((k: any) => [k.quiz_id, k.answers || {}])
  );
  const quizzes = (quizRes.data as any[]).map((row) => {
    const quiz = fromRow(row);
    const key = keys.get(quiz.id) || {};
    quiz.questions = quiz.questions.map((q) => ({ ...q, correct_index: typeof key[q.id] === 'number' ? key[q.id] : undefined }));
    return quiz;
  });
  LocalQuizzes.replaceAll(quizzes);
  return { ok: true, quizzes };
};

export const saveQuiz = async (quiz: Quiz): Promise<CloudResult> => {
  LocalQuizzes.save(quiz);
  if (IS_DEMO_MODE) return { ok: true };
  const { questions, ...rest } = quiz;
  const publicQuestions = questions.map(({ correct_index: _key, ...q }) => q);
  const answerKey = Object.fromEntries(
    questions.filter((q) => typeof q.correct_index === 'number').map((q) => [q.id, q.correct_index as number])
  );
  const quizRes = await db()
    .from('quizzes')
    .upsert({ ...rest, questions: publicQuestions, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (quizRes.error) return fail(quizRes.error);
  const keyRes = await db().from('quiz_keys').upsert({ quiz_id: quiz.id, answers: answerKey }, { onConflict: 'quiz_id' });
  if (keyRes.error) return fail(keyRes.error);
  return { ok: true };
};

export const deleteQuiz = async (id: string): Promise<CloudResult> => {
  LocalQuizzes.remove(id);
  if (IS_DEMO_MODE) return { ok: true };
  const { error } = await db().from('quizzes').delete().eq('id', id);
  return error ? fail(error) : { ok: true };
};

export const loadAttemptsForQuiz = async (quizId: string): Promise<CloudResult & { attempts: QuizAttempt[] }> => {
  const local = () => LocalQuizzes.attempts().filter((a) => a.quiz_id === quizId);
  if (IS_DEMO_MODE) return { ok: true, attempts: local() };
  const PAGE = 1000;
  const attempts: QuizAttempt[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db()
      .from('quiz_attempts')
      .select('*')
      .eq('quiz_id', quizId)
      .order('submitted_at', { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) return { ...fail(error), attempts: local() };
    attempts.push(...(data as QuizAttempt[]));
    if (data.length < PAGE) break;
  }
  return { ok: true, attempts };
};

/** 'missing' = quiz SQL never run, 'outdated' = run before the tab-switch counter was added */
export const checkQuizSchema = async (): Promise<'ok' | 'missing' | 'outdated'> => {
  if (IS_DEMO_MODE) return 'ok';
  const { error } = await db().from('quiz_attempts').select('tab_switches').limit(1);
  if (!error) return 'ok';
  if (error.code === '42703' || /tab_switches/.test(error.message || '')) return 'outdated';
  return isMissingTable(error) ? 'missing' : 'ok';
};

/** Lets the student take the quiz again */
export const resetAttempt = async (attemptId: string): Promise<CloudResult> => {
  LocalQuizzes.removeAttempt(attemptId);
  if (IS_DEMO_MODE) return { ok: true };
  const { error } = await db().from('quiz_attempts').delete().eq('id', attemptId);
  return error ? fail(error) : { ok: true };
};

// ---------------------------------------------------------------- student

export const loadQuizzesForStudent = async (
  className?: string | null
): Promise<CloudResult & { quizzes: Quiz[] }> => {
  const visible = (list: Quiz[]) => list.filter((q) => q.status === 'active' && classMatches(q, className));
  if (IS_DEMO_MODE) return { ok: true, quizzes: visible(LocalQuizzes.all()) };
  const { data, error } = await db().from('quizzes').select('*').eq('status', 'active').order('created_at', { ascending: false });
  if (error) return { ...fail(error), quizzes: [] };
  return { ok: true, quizzes: visible((data as any[]).map(fromRow)) };
};

export const loadMyAttempts = async (studentId: string): Promise<QuizAttempt[]> => {
  const local = LocalQuizzes.attempts().filter((a) => a.student_id === studentId);
  if (IS_DEMO_MODE) return local;
  const { data, error } = await db().from('quiz_attempts').select('*').eq('student_id', studentId);
  if (error || !data) return local;
  (data as QuizAttempt[]).forEach((a) => LocalQuizzes.saveAttempt(a));
  return data as QuizAttempt[];
};

/** Grading happens in the database (submit_quiz), so students never receive the answer key */
export const submitQuizAttempt = async (
  quiz: Quiz,
  profile: UserProfile,
  answers: Record<string, number>,
  startedAt: string,
  tabSwitches = 0
): Promise<CloudResult & { attempt?: QuizAttempt }> => {
  if (IS_DEMO_MODE) {
    const { correct, total, score } = gradeAnswers(quiz, answers);
    const attempt: QuizAttempt = {
      id: newId(),
      quiz_id: quiz.id,
      student_id: profile.id,
      student_name: profile.full_name,
      student_nis: profile.nis_nip,
      class_name: profile.class_name || null,
      answers,
      correct_count: correct,
      total_questions: total,
      score,
      started_at: startedAt,
      submitted_at: new Date().toISOString(),
      tab_switches: tabSwitches
    };
    LocalQuizzes.saveAttempt(attempt);
    return { ok: true, attempt };
  }
  const args = { p_quiz_id: quiz.id, p_answers: answers, p_started_at: startedAt };
  let { data, error } = await db().rpc('submit_quiz', { ...args, p_tab_switches: tabSwitches });
  // Database still on the first quiz SQL (no tab counter yet): submit without it rather than fail
  if (error && (error.code === 'PGRST202' || /p_tab_switches|function/i.test(error.message || ''))) {
    ({ data, error } = await db().rpc('submit_quiz', args));
  }
  if (error) return fail(error);
  const attempt = data as QuizAttempt;
  LocalQuizzes.saveAttempt(attempt);
  return { ok: true, attempt };
};

// Answers in progress survive a refresh or a dead battery
const progressKey = (quizId: string, studentId: string) => `mitra_quiz_progress_${quizId}_${studentId}`;

export const QuizProgress = {
  get(quizId: string, studentId: string): { startedAt: string; answers: Record<string, number>; leaves?: number } | null {
    try {
      return JSON.parse(localStorage.getItem(progressKey(quizId, studentId)) || 'null');
    } catch {
      return null;
    }
  },
  set(quizId: string, studentId: string, value: { startedAt: string; answers: Record<string, number>; leaves?: number }) {
    try {
      localStorage.setItem(progressKey(quizId, studentId), JSON.stringify(value));
    } catch {
      /* storage full or blocked: the quiz still works, only without resume */
    }
  },
  clear: (quizId: string, studentId: string) => localStorage.removeItem(progressKey(quizId, studentId))
};
