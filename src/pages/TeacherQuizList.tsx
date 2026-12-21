import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Pencil, BarChart3, Trash2, ListChecks, Clock, Users, Search, QrCode } from 'lucide-react';
import type { Quiz } from '../types';
import { LocalQuizzes, loadQuizzesForTeacher, deleteQuiz, saveQuiz, checkQuizSchema } from '../lib/quiz';
import { useToast } from '../contexts/ToastContext';
import { QuizSetupBanner } from '../components/QuizSetupBanner';
import { QuizQRModal } from '../components/QuizQRModal';

export const TeacherQuizList: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const [quizzes, setQuizzes] = useState<Quiz[]>(LocalQuizzes.all());
  const [missingTables, setMissingTables] = useState(false);
  const [outdated, setOutdated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [qrQuiz, setQrQuiz] = useState<Quiz | null>(null);

  const load = async () => {
    const res = await loadQuizzesForTeacher();
    setQuizzes(res.quizzes);
    setMissingTables(!!res.missingTables);
    if (!res.ok && !res.missingTables) toast.error('Gagal Memuat Kuis', res.message || '');
    setLoading(false);
    if (res.ok) setOutdated((await checkQuizSchema()) === 'outdated');
  };

  useEffect(() => {
    load();
  }, []);

  const handleDelete = async (quiz: Quiz) => {
    if (!window.confirm(`Hapus kuis "${quiz.title}"? Semua hasil siswa untuk kuis ini ikut terhapus.`)) return;
    const res = await deleteQuiz(quiz.id);
    setQuizzes((list) => list.filter((q) => q.id !== quiz.id));
    if (res.ok) toast.success('Kuis Dihapus', quiz.title);
    else if (!res.missingTables) toast.error('Gagal Menghapus', res.message || '');
  };

  const toggleStatus = async (quiz: Quiz) => {
    const updated: Quiz = { ...quiz, status: quiz.status === 'active' ? 'draft' : 'active' };
    setQuizzes((list) => list.map((q) => (q.id === quiz.id ? updated : q)));
    const res = await saveQuiz(updated);
    if (!res.ok && !res.missingTables) toast.error('Gagal Mengubah Status', res.message || '');
    else toast.success(updated.status === 'active' ? 'Kuis Dibuka' : 'Kuis Ditutup', updated.status === 'active' ? 'Siswa sekarang bisa mengerjakan.' : 'Siswa tidak bisa mengerjakan sampai dibuka lagi.');
  };

  const q = search.toLowerCase();
  const filtered = quizzes.filter((quiz) => quiz.title.toLowerCase().includes(q) || quiz.subject.toLowerCase().includes(q));

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Kuis Pilihan Ganda</h1>
          <p className="text-slate-500 text-sm mt-0.5">Buat soal PG, bagikan ke kelas, nilai dihitung otomatis.</p>
        </div>
        <button
          onClick={() => navigate('/teacher/quizzes/create')}
          className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md shadow-blue-500/20 transition-all active:scale-95"
        >
          <Plus className="w-4 h-4" /> Buat Kuis Baru
        </button>
      </div>

      {missingTables ? <QuizSetupBanner /> : outdated && <QuizSetupBanner outdated />}

      <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari judul atau mapel..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center">
          <ListChecks className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-bold text-slate-700">{loading ? 'Memuat kuis...' : 'Belum ada kuis'}</p>
          {!loading && (
            <p className="text-sm text-slate-500 mt-1">Klik "Buat Kuis Baru" untuk membuat soal pilihan ganda pertama.</p>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((quiz) => (
            <div key={quiz.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-black text-slate-900 leading-tight">{quiz.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{quiz.subject || 'Tanpa mapel'}</p>
                </div>
                <button
                  onClick={() => toggleStatus(quiz)}
                  title="Klik untuk membuka/menutup kuis"
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 ${
                    quiz.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {quiz.status === 'active' ? 'DIBUKA' : 'DITUTUP'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] font-bold text-slate-600">
                <span className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg">
                  <ListChecks className="w-3.5 h-3.5" /> {quiz.questions.length} soal
                </span>
                <span className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg">
                  <Clock className="w-3.5 h-3.5" /> {quiz.duration_minutes} menit
                </span>
                <span className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg max-w-full">
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {quiz.target_classes.length === 0
                      ? 'Semua kelas'
                      : quiz.target_classes.length <= 2
                        ? quiz.target_classes.join(', ')
                        : `${quiz.target_classes.length} kelas`}
                  </span>
                </span>
              </div>
              <div className="flex gap-1.5 mt-auto pt-2">
                <button
                  onClick={() => navigate(`/teacher/quizzes/${quiz.id}/results`)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-xs font-bold"
                >
                  <BarChart3 className="w-4 h-4" /> Hasil
                </button>
                <button
                  onClick={() => setQrQuiz(quiz)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-xl text-xs font-bold"
                >
                  <QrCode className="w-4 h-4" /> QR
                </button>
                <button
                  onClick={() => navigate(`/teacher/quizzes/edit/${quiz.id}`)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
                >
                  <Pencil className="w-4 h-4" /> Edit
                </button>
                <button
                  onClick={() => handleDelete(quiz)}
                  aria-label="Hapus kuis"
                  className="px-2 py-2 text-rose-600 hover:bg-rose-50 rounded-xl"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <QuizQRModal quiz={qrQuiz} onClose={() => setQrQuiz(null)} />
    </div>
  );
};
