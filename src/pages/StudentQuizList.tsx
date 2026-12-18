import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ListChecks, Clock, CheckCircle2, ArrowRight, PlayCircle } from 'lucide-react';
import type { Quiz, QuizAttempt } from '../types';
import { loadMyAttempts, loadQuizzesForStudent, QuizProgress } from '../lib/quiz';
import { useAuth } from '../contexts/AuthContext';

export const StudentQuizList: React.FC = () => {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!profile) return;
    Promise.all([loadQuizzesForStudent(profile.class_name), loadMyAttempts(profile.id)]).then(([quizRes, mine]) => {
      setQuizzes(quizRes.quizzes);
      setAttempts(mine);
      if (!quizRes.ok && !quizRes.missingTables) setError(quizRes.message || 'Gagal memuat kuis.');
      setLoading(false);
    });
  }, [profile?.id]);

  const attemptFor = (quizId: string) => attempts.find((a) => a.quiz_id === quizId);
  const todo = quizzes.filter((q) => !attemptFor(q.id));
  const done = quizzes.filter((q) => attemptFor(q.id));

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Kuis</h1>
        <p className="text-slate-500 text-sm mt-0.5">Soal pilihan ganda dari guru untuk kelas {profile?.class_name || 'Anda'}.</p>
      </div>

      {error && <p className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-2xl p-4">{error}</p>}

      {loading ? (
        <p className="text-sm text-slate-500">Memuat kuis...</p>
      ) : quizzes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center">
          <ListChecks className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-bold text-slate-700">Belum ada kuis</p>
          <p className="text-sm text-slate-500 mt-1">Kuis dari guru akan muncul di sini.</p>
        </div>
      ) : (
        <>
          {todo.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-black uppercase tracking-wider text-slate-500">Belum dikerjakan ({todo.length})</h2>
              {todo.map((q) => {
                const inProgress = profile && QuizProgress.get(q.id, profile.id);
                return (
                  <button
                    key={q.id}
                    onClick={() => navigate(`/student/quiz/${q.id}`)}
                    className="w-full text-left bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 flex items-center gap-4 hover:border-blue-300 hover:shadow-md transition-all"
                  >
                    <div className="h-11 w-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <PlayCircle className="w-6 h-6" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-black text-slate-900 leading-tight">{q.title}</p>
                      <p className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-3 gap-y-1">
                        <span>{q.subject || 'Kuis'}</span>
                        <span className="flex items-center gap-1"><ListChecks className="w-3.5 h-3.5" /> {q.questions.length} soal</span>
                        <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {q.duration_minutes} menit</span>
                      </p>
                    </div>
                    <span className="hidden sm:flex items-center gap-1 text-xs font-bold text-blue-600 shrink-0">
                      {inProgress ? 'Lanjutkan' : 'Mulai'} <ArrowRight className="w-4 h-4" />
                    </span>
                  </button>
                );
              })}
            </section>
          )}

          {done.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-black uppercase tracking-wider text-slate-500">Sudah dikerjakan ({done.length})</h2>
              {done.map((q) => {
                const a = attemptFor(q.id)!;
                return (
                  <div key={q.id} className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5 flex items-center gap-4">
                    <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-slate-800 leading-tight">{q.title}</p>
                      <p className="text-xs text-slate-500 mt-1">
                        Dikumpulkan {new Date(a.submitted_at).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    {q.show_score ? (
                      <div className="text-right shrink-0">
                        <p className="text-xl font-black text-slate-900 leading-none">{Number(a.score)}</p>
                        <p className="text-[11px] text-slate-500 mt-1">{a.correct_count}/{a.total_questions} benar</p>
                      </div>
                    ) : (
                      <span className="text-xs font-bold text-slate-400 shrink-0">Selesai</span>
                    )}
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}
    </div>
  );
};
