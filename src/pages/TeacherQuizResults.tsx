import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { ArrowLeft, Download, RotateCcw, Search, Users, Trophy, TrendingDown, Target, ShieldAlert } from 'lucide-react';
import type { Quiz, QuizAttempt } from '../types';
import { LocalQuizzes, loadAttemptsForQuiz, loadQuizzesForTeacher, resetAttempt } from '../lib/quiz';
import { groupClasses } from '../lib/classes';
import { useToast } from '../contexts/ToastContext';
import { QuizSetupBanner } from '../components/QuizSetupBanner';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const KKM = 75;

const fmtTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-';

const minutesTaken = (a: QuizAttempt) =>
  a.started_at ? Math.max(1, Math.round((new Date(a.submitted_at).getTime() - new Date(a.started_at).getTime()) / 60000)) : null;

export const TeacherQuizResults: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [quiz, setQuiz] = useState<Quiz | undefined>(LocalQuizzes.get(id));
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTables, setMissingTables] = useState(false);
  const [classFilter, setClassFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'students' | 'items'>('students');

  const load = async () => {
    const [quizRes, attemptRes] = await Promise.all([loadQuizzesForTeacher(), loadAttemptsForQuiz(id)]);
    const found = quizRes.quizzes.find((q) => q.id === id);
    if (found) setQuiz(found);
    setAttempts(attemptRes.attempts);
    setMissingTables(!!(quizRes.missingTables || attemptRes.missingTables));
    setLoading(false);
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 20000); // results trickle in while the class is working
    return () => window.clearInterval(timer);
  }, [id]);

  const classes = useMemo(() => groupClasses(Array.from(new Set(attempts.map((a) => a.class_name || '').filter(Boolean)))), [attempts]);

  const visible = useMemo(() => {
    const q = search.toLowerCase();
    return attempts
      .filter((a) => classFilter === 'all' || a.class_name === classFilter)
      .filter((a) => !q || a.student_name?.toLowerCase().includes(q) || (a.student_nis || '').includes(q))
      .sort((a, b) => (a.class_name || '').localeCompare(b.class_name || '') || (a.student_name || '').localeCompare(b.student_name || ''));
  }, [attempts, classFilter, search]);

  const stats = useMemo(() => {
    if (visible.length === 0) return null;
    const scores = visible.map((a) => Number(a.score));
    return {
      avg: Math.round((scores.reduce((s, x) => s + x, 0) / scores.length) * 10) / 10,
      max: Math.max(...scores),
      min: Math.min(...scores),
      passed: scores.filter((s) => s >= KKM).length
    };
  }, [visible]);

  // How many students picked each option, per question
  const itemAnalysis = useMemo(() => {
    if (!quiz) return [];
    return quiz.questions.map((q, i) => {
      const counts = q.options.map(() => 0);
      let blank = 0;
      visible.forEach((a) => {
        const pick = a.answers?.[q.id];
        if (typeof pick === 'number' && pick >= 0 && pick < counts.length) counts[pick] += 1;
        else blank += 1;
      });
      const correct = typeof q.correct_index === 'number' ? counts[q.correct_index] : 0;
      return { q, number: i + 1, counts, blank, pct: visible.length ? Math.round((correct * 100) / visible.length) : 0 };
    });
  }, [quiz, visible]);

  const handleReset = async (a: QuizAttempt) => {
    if (!window.confirm(`Hapus hasil ${a.student_name} supaya bisa mengerjakan ulang? Nilai sebelumnya (${a.score}) akan hilang.`)) return;
    const res = await resetAttempt(a.id);
    if (res.ok) {
      setAttempts((list) => list.filter((x) => x.id !== a.id));
      toast.success('Hasil Dihapus', `${a.student_name} sekarang bisa mengerjakan ulang.`);
    } else {
      toast.error('Gagal Menghapus', res.message || '');
    }
  };

  const exportExcel = () => {
    if (!quiz) return;
    const rows = visible.map((a, i) => {
      const row: Record<string, string | number> = {
        No: i + 1,
        Nama: a.student_name || '',
        NISN: a.student_nis || '',
        Kelas: a.class_name || '',
        Benar: a.correct_count,
        'Jumlah Soal': a.total_questions,
        Nilai: Number(a.score),
        Status: Number(a.score) >= KKM ? 'Tuntas' : 'Belum Tuntas',
        'Keluar Tab': a.tab_switches ?? 0,
        'Waktu Kumpul': fmtTime(a.submitted_at)
      };
      quiz.questions.forEach((q, qi) => {
        const pick = a.answers?.[q.id];
        row[`S${qi + 1}`] = typeof pick === 'number' ? LETTERS[pick] : '-';
      });
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Nilai');
    const safe = quiz.title.replace(/[^\w\- ]+/g, '').trim().slice(0, 40) || 'Kuis';
    XLSX.writeFile(wb, `Nilai_${safe}${classFilter !== 'all' ? `_${classFilter}` : ''}.xlsx`);
  };

  if (!quiz && !loading) {
    return (
      <div className="max-w-xl mx-auto text-center py-16">
        <p className="font-bold text-slate-700">Kuis tidak ditemukan.</p>
        <button onClick={() => navigate('/teacher/quizzes')} className="mt-4 text-sm font-bold text-blue-600">Kembali ke daftar kuis</button>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => navigate('/teacher/quizzes')}
            aria-label="Kembali"
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 truncate">Hasil: {quiz?.title || '...'}</h1>
            <p className="text-slate-500 text-xs sm:text-sm">
              {quiz?.questions.length || 0} soal • KKM {KKM} • diperbarui otomatis tiap 20 detik
            </p>
          </div>
        </div>
        <button
          onClick={exportExcel}
          disabled={visible.length === 0}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold"
        >
          <Download className="w-4 h-4" /> Unduh Excel
        </button>
      </div>

      {missingTables && <QuizSetupBanner />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: Users, label: 'Sudah mengerjakan', value: visible.length, color: 'text-blue-600 bg-blue-50' },
          { icon: Target, label: 'Rata-rata', value: stats?.avg ?? '-', color: 'text-indigo-600 bg-indigo-50' },
          { icon: Trophy, label: `Tuntas (≥ ${KKM})`, value: stats ? `${stats.passed}/${visible.length}` : '-', color: 'text-emerald-600 bg-emerald-50' },
          { icon: TrendingDown, label: 'Tertinggi / terendah', value: stats ? `${stats.max} / ${stats.min}` : '-', color: 'text-amber-600 bg-amber-50' }
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex items-center gap-3">
            <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${s.color}`}>
              <s.icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-black text-slate-900 leading-tight">{s.value}</p>
              <p className="text-[11px] text-slate-500 font-semibold truncate">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="flex bg-slate-100 p-1 rounded-xl w-full md:w-auto">
          {(['students', 'items'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 md:flex-none px-4 py-1.5 rounded-lg text-xs font-bold ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              {t === 'students' ? 'Nilai Siswa' : 'Analisis Soal'}
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">Semua kelas</option>
            {classes.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.classes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </optgroup>
            ))}
          </select>
          {tab === 'students' && (
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama / NISN"
                className="w-full sm:w-56 pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}
        </div>
      </div>

      {tab === 'students' ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          {visible.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">{loading ? 'Memuat hasil...' : 'Belum ada siswa yang mengumpulkan.'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3 font-bold">Siswa</th>
                    <th className="text-left px-4 py-3 font-bold">Kelas</th>
                    <th className="text-center px-4 py-3 font-bold">Benar</th>
                    <th className="text-center px-4 py-3 font-bold">Nilai</th>
                    <th className="text-center px-4 py-3 font-bold" title="Berapa kali siswa keluar dari halaman kuis">Keluar Tab</th>
                    <th className="text-left px-4 py-3 font-bold hidden md:table-cell">Dikumpulkan</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visible.map((a) => {
                    const passed = Number(a.score) >= KKM;
                    const mins = minutesTaken(a);
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-800">{a.student_name}</p>
                          <p className="text-[11px] text-slate-400">{a.student_nis}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{a.class_name || '-'}</td>
                        <td className="px-4 py-3 text-center text-slate-600">{a.correct_count}/{a.total_questions}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-block min-w-[3rem] px-2 py-1 rounded-lg font-black text-xs ${passed ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                            {Number(a.score)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          {(a.tab_switches ?? 0) > 0 ? (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-black ${
                                (a.tab_switches ?? 0) >= 3 ? 'bg-rose-100 text-rose-700' : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              <ShieldAlert className="w-3.5 h-3.5" /> {a.tab_switches}x
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">0</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 hidden md:table-cell whitespace-nowrap">
                          {fmtTime(a.submitted_at)}{mins ? ` • ${mins} mnt` : ''}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => handleReset(a)}
                            title="Izinkan mengerjakan ulang"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-slate-500 hover:text-amber-700 hover:bg-amber-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Ulang
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visible.length === 0 && (
            <p className="bg-white rounded-2xl border border-slate-100 p-10 text-center text-sm text-slate-500">Analisis muncul setelah ada siswa yang mengumpulkan.</p>
          )}
          {visible.length > 0 &&
            itemAnalysis.map(({ q, number, counts, blank, pct }) => (
              <div key={q.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-bold text-slate-800">
                    <span className="text-slate-400 mr-1">{number}.</span> {q.text || '(soal bergambar)'}
                  </p>
                  <span
                    className={`px-2 py-1 rounded-lg text-[11px] font-black shrink-0 ${
                      pct >= 70 ? 'bg-emerald-50 text-emerald-700' : pct >= 40 ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                    }`}
                    title="Persentase siswa yang menjawab benar"
                  >
                    {pct}% benar
                  </span>
                </div>
                <div className="mt-3 space-y-1.5">
                  {q.options.map((opt, oi) => {
                    const isKey = q.correct_index === oi;
                    const share = visible.length ? (counts[oi] * 100) / visible.length : 0;
                    return (
                      <div key={oi} className="flex items-center gap-2 text-xs">
                        <span className={`w-6 text-center font-black ${isKey ? 'text-emerald-600' : 'text-slate-400'}`}>{LETTERS[oi]}</span>
                        <div className="flex-1 min-w-0 relative h-7 bg-slate-50 rounded-lg overflow-hidden">
                          <div className={`absolute inset-y-0 left-0 ${isKey ? 'bg-emerald-100' : 'bg-slate-200/70'}`} style={{ width: `${share}%` }} />
                          <span className={`relative px-2 leading-7 truncate block ${isKey ? 'font-bold text-emerald-800' : 'text-slate-600'}`}>{opt}</span>
                        </div>
                        <span className="w-10 text-right font-bold text-slate-600">{counts[oi]}</span>
                      </div>
                    );
                  })}
                  {blank > 0 && <p className="text-[11px] text-slate-400 pl-8">Tidak dijawab: {blank}</p>}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
};
