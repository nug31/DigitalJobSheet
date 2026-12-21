import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock, Send, CheckCircle2, ListChecks, AlertTriangle, ShieldAlert } from 'lucide-react';
import type { Quiz, QuizAttempt } from '../types';
import { loadMyAttempts, loadQuizzesForStudent, QuizProgress, seededShuffle, submitQuizAttempt } from '../lib/quiz';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

const formatClock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

export const StudentQuizTake: React.FC = () => {
  const { id = '' } = useParams();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [result, setResult] = useState<QuizAttempt | null>(null);
  const [loading, setLoading] = useState(true);
  const [started, setStarted] = useState(false);
  const [startedAt, setStartedAt] = useState('');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [leaveCount, setLeaveCount] = useState(0);
  const [leaveWarning, setLeaveWarning] = useState(false);
  const awayRef = useRef(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    if (!profile) return;
    Promise.all([loadQuizzesForStudent(profile.class_name), loadMyAttempts(profile.id)]).then(([quizRes, mine]) => {
      const found = quizRes.quizzes.find((q) => q.id === id) || null;
      setQuiz(found);
      const existing = mine.find((a) => a.quiz_id === id);
      if (existing) setResult(existing);
      const saved = QuizProgress.get(id, profile.id);
      if (found && !existing && saved) {
        setStartedAt(saved.startedAt);
        setAnswers(saved.answers || {});
        setLeaveCount(saved.leaves || 0);
        setStarted(true);
      }
      setLoading(false);
    });
  }, [id, profile?.id]);

  // Each student gets their own (stable) order of questions and options
  const order = useMemo(() => {
    if (!quiz || !profile) return [];
    const seed = `${quiz.id}:${profile.id}`;
    const qs = quiz.shuffle ? seededShuffle(quiz.questions, seed) : quiz.questions;
    return qs.map((q) => ({
      q,
      optionOrder: quiz.shuffle ? seededShuffle(q.options.map((_, i) => i), `${seed}:${q.id}`) : q.options.map((_, i) => i)
    }));
  }, [quiz, profile?.id]);

  const deadline = quiz && startedAt ? new Date(startedAt).getTime() + quiz.duration_minutes * 60000 : 0;
  const remaining = deadline - now;

  useEffect(() => {
    if (!started) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [started]);

  // Persist answers so a refresh or a dead battery doesn't lose work
  useEffect(() => {
    if (started && quiz && profile && !result) QuizProgress.set(quiz.id, profile.id, { startedAt, answers, leaves: leaveCount });
  }, [answers, started, leaveCount]);

  // Leaving the quiz (switching tab/app, split screen) is counted, warned about and reported to the teacher
  useEffect(() => {
    if (!started || result) return;
    const leave = () => {
      awayRef.current = true;
    };
    const back = () => {
      if (!awayRef.current || submittedRef.current) return;
      awayRef.current = false;
      setLeaveCount((n) => n + 1);
      setLeaveWarning(true);
    };
    const onVisibility = () => (document.hidden ? leave() : back());
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', leave);
    window.addEventListener('focus', back);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', leave);
      window.removeEventListener('focus', back);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [started, result]);

  const doSubmit = async (auto = false) => {
    if (!quiz || !profile || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    setConfirmOpen(false);
    const res = await submitQuizAttempt(quiz, profile, answers, startedAt, leaveCount);
    setSubmitting(false);
    if (res.ok && res.attempt) {
      QuizProgress.clear(quiz.id, profile.id);
      setResult(res.attempt);
      toast.success(auto ? 'Waktu Habis — Jawaban Dikumpulkan' : 'Jawaban Terkirim', 'Terima kasih sudah mengerjakan.');
    } else {
      submittedRef.current = false;
      toast.error('Gagal Mengirim', `${res.message || 'Periksa koneksi internet.'} Jawaban tetap tersimpan, coba kirim lagi.`);
    }
  };

  useEffect(() => {
    if (started && !result && deadline && remaining <= 0 && !submittedRef.current) doSubmit(true);
  }, [remaining, started, result]);

  const start = () => {
    if (!quiz || !profile) return;
    const at = new Date().toISOString();
    setStartedAt(at);
    setNow(Date.now());
    setStarted(true);
    QuizProgress.set(quiz.id, profile.id, { startedAt: at, answers: {}, leaves: 0 });
  };

  // ---------------------------------------------------------------- states
  if (loading) return <p className="text-sm text-slate-500 text-center py-16">Memuat kuis...</p>;

  if (!quiz && !result) {
    return (
      <div className="max-w-md mx-auto text-center py-16">
        <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
        <p className="font-bold text-slate-800">Kuis tidak tersedia</p>
        <p className="text-sm text-slate-500 mt-1">Mungkin sudah ditutup guru atau bukan untuk kelas Anda.</p>
        <button onClick={() => navigate('/student/quizzes')} className="mt-5 text-sm font-bold text-blue-600">Kembali ke daftar kuis</button>
      </div>
    );
  }

  if (result) {
    const showScore = quiz?.show_score ?? true;
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-8 text-center">
          <div className="h-16 w-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h1 className="text-xl font-black text-slate-900 mt-4">Kuis Selesai</h1>
          <p className="text-sm text-slate-500 mt-1">{quiz?.title}</p>
          {showScore ? (
            <div className="mt-6">
              <p className="text-5xl font-black text-slate-900">{Number(result.score)}</p>
              <p className="text-sm text-slate-500 mt-2">{result.correct_count} dari {result.total_questions} soal benar</p>
            </div>
          ) : (
            <p className="text-sm text-slate-600 mt-6">Jawaban sudah diterima. Nilai akan diumumkan oleh guru.</p>
          )}
          <button
            onClick={() => navigate('/student/quizzes')}
            className="mt-8 w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-sm"
          >
            Kembali ke Daftar Kuis
          </button>
        </div>
      </div>
    );
  }

  if (!quiz) return null;

  if (!started) {
    return (
      <div className="max-w-lg mx-auto py-6">
        <button onClick={() => navigate('/student/quizzes')} className="flex items-center gap-1 text-sm font-bold text-slate-500 mb-4">
          <ArrowLeft className="w-4 h-4" /> Kembali
        </button>
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 sm:p-8">
          <p className="text-xs font-bold text-blue-600 uppercase tracking-wider">{quiz.subject || 'Kuis'}</p>
          <h1 className="text-2xl font-black text-slate-900 mt-1">{quiz.title}</h1>
          {quiz.description && <p className="text-sm text-slate-600 mt-3 whitespace-pre-line">{quiz.description}</p>}
          <div className="grid grid-cols-2 gap-3 mt-6">
            <div className="bg-slate-50 rounded-2xl p-4">
              <ListChecks className="w-5 h-5 text-blue-600" />
              <p className="text-lg font-black text-slate-900 mt-2">{quiz.questions.length} soal</p>
              <p className="text-[11px] text-slate-500">Pilihan ganda</p>
            </div>
            <div className="bg-slate-50 rounded-2xl p-4">
              <Clock className="w-5 h-5 text-blue-600" />
              <p className="text-lg font-black text-slate-900 mt-2">{quiz.duration_minutes} menit</p>
              <p className="text-[11px] text-slate-500">Terkumpul otomatis saat habis</p>
            </div>
          </div>
          <ul className="text-xs text-slate-500 mt-5 space-y-1 list-disc pl-4">
            <li>Kuis hanya bisa dikerjakan satu kali.</li>
            <li>Waktu tetap berjalan walaupun halaman ditutup.</li>
            <li>Jawaban tersimpan otomatis di HP ini.</li>
            <li className="text-rose-600 font-semibold">Jangan pindah tab/aplikasi. Setiap keluar dari halaman kuis dicatat dan dilaporkan ke guru.</li>
          </ul>
          <button onClick={start} className="mt-6 w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-sm shadow-md shadow-blue-500/20">
            Mulai Mengerjakan
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- taking
  const item = order[current];
  const answeredCount = order.filter((o) => typeof answers[o.q.id] === 'number').length;
  const unanswered = order.length - answeredCount;
  const lowTime = remaining < 60000;

  return (
    <div className="max-w-3xl mx-auto pb-28">
      {/* Top bar: progress + timer */}
      <div className="sticky top-16 z-30 -mx-4 sm:mx-0 px-4 sm:px-0 py-3 bg-slate-50/95 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-black text-slate-900 truncate">{quiz.title}</p>
            <p className="text-[11px] text-slate-500">
              {answeredCount}/{order.length} terjawab
              {leaveCount > 0 && <span className="ml-2 font-bold text-rose-600">• Keluar tab {leaveCount}x</span>}
            </p>
          </div>
          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-black text-sm tabular-nums shrink-0 ${
              lowTime ? 'bg-rose-600 text-white animate-pulse' : 'bg-white border border-slate-200 text-slate-800'
            }`}
            aria-live="polite"
          >
            <Clock className="w-4 h-4" /> {formatClock(remaining)}
          </div>
        </div>
        <div className="h-1.5 bg-slate-200 rounded-full mt-2 overflow-hidden">
          <div className="h-full bg-blue-600 transition-all" style={{ width: `${(answeredCount * 100) / Math.max(1, order.length)}%` }} />
        </div>
      </div>

      {item && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 mt-3">
          <p className="text-xs font-black text-blue-600">Soal {current + 1} dari {order.length}</p>
          {item.q.text && <p className="text-base text-slate-900 font-semibold mt-2 whitespace-pre-line leading-relaxed">{item.q.text}</p>}
          {item.q.image_url && (
            <img src={item.q.image_url} alt={`Gambar soal ${current + 1}`} className="mt-3 max-h-72 w-auto rounded-xl border border-slate-200" />
          )}
          <div className="mt-5 space-y-2.5" role="radiogroup">
            {item.optionOrder.map((origIndex, pos) => {
              const selected = answers[item.q.id] === origIndex;
              return (
                <button
                  key={origIndex}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setAnswers((a) => ({ ...a, [item.q.id]: origIndex }))}
                  className={`w-full text-left flex items-center gap-3 p-3 sm:p-3.5 rounded-xl border-2 transition-colors ${
                    selected ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <span
                    className={`h-8 w-8 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                      selected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {LETTERS[pos]}
                  </span>
                  <span className={`text-sm ${selected ? 'text-blue-900 font-semibold' : 'text-slate-700'}`}>{item.q.options[origIndex]}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Question navigator */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 mt-4">
        <p className="text-[11px] font-bold text-slate-500 mb-2">Nomor soal</p>
        <div className="grid grid-cols-8 sm:grid-cols-10 gap-1.5">
          {order.map((o, i) => {
            const done = typeof answers[o.q.id] === 'number';
            return (
              <button
                key={o.q.id}
                onClick={() => setCurrent(i)}
                className={`h-9 rounded-lg text-xs font-black ${
                  i === current ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                } ${done ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'}`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom actions */}
      <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 z-40 safe-area-pb">
        <div className="max-w-3xl mx-auto flex items-center gap-2">
          <button
            onClick={() => setCurrent((c) => Math.max(0, c - 1))}
            disabled={current === 0}
            className="flex items-center gap-1 px-4 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm disabled:opacity-40"
          >
            <ArrowLeft className="w-4 h-4" /> <span className="hidden sm:inline">Sebelumnya</span>
          </button>
          {current < order.length - 1 ? (
            <button
              onClick={() => setCurrent((c) => Math.min(order.length - 1, c + 1))}
              className="flex-1 flex items-center justify-center gap-1 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm"
            >
              Berikutnya <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={() => setConfirmOpen(true)}
              disabled={submitting}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm disabled:opacity-60"
            >
              <Send className="w-4 h-4" /> {submitting ? 'Mengirim...' : 'Kumpulkan'}
            </button>
          )}
          {current < order.length - 1 && (
            <button
              onClick={() => setConfirmOpen(true)}
              disabled={submitting}
              className="px-4 py-3 rounded-xl border border-emerald-600 text-emerald-700 font-bold text-sm disabled:opacity-60"
            >
              Kumpulkan
            </button>
          )}
        </div>
      </div>

      {leaveWarning && (
        <div className="fixed inset-0 z-[60] bg-rose-950/70 backdrop-blur-sm flex items-center justify-center p-4" role="alertdialog" aria-modal="true">
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm text-center border-4 border-rose-500">
            <div className="h-14 w-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-black text-rose-700 mt-4">Peringatan!</h2>
            <p className="text-sm text-slate-700 mt-2">
              Anda terdeteksi <b>keluar dari halaman kuis</b>. Ini sudah terjadi{' '}
              <b className="text-rose-600">{leaveCount} kali</b> dan tercatat di laporan guru.
            </p>
            <p className="text-xs text-slate-500 mt-2">Tetap di halaman ini sampai kuis selesai. Waktu terus berjalan.</p>
            <button
              onClick={() => setLeaveWarning(false)}
              className="mt-6 w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-sm"
            >
              Saya Mengerti, Lanjutkan
            </button>
          </div>
        </div>
      )}

      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-4" onClick={() => setConfirmOpen(false)}>
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-black text-slate-900">Kumpulkan jawaban?</h2>
            <p className="text-sm text-slate-600 mt-2">
              {unanswered > 0 ? (
                <>
                  Masih ada <b className="text-rose-600">{unanswered} soal belum dijawab</b>. Soal kosong dihitung salah.
                </>
              ) : (
                'Semua soal sudah dijawab.'
              )}{' '}
              Setelah dikumpulkan, jawaban tidak bisa diubah.
            </p>
            <div className="flex gap-2 mt-6">
              <button onClick={() => setConfirmOpen(false)} className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm">
                Periksa Lagi
              </button>
              <button onClick={() => doSubmit(false)} className="flex-1 py-3 rounded-xl bg-emerald-600 text-white font-black text-sm">
                Ya, Kumpulkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
