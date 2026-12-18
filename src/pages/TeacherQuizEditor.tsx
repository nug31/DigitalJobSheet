import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  X,
  CheckCircle2
} from 'lucide-react';
import type { Quiz, QuizQuestion } from '../types';
import { LocalQuizzes, emptyQuestion, loadQuizzesForTeacher, saveQuiz } from '../lib/quiz';
import { newId } from '../lib/storage';
import { fetchAllStudentProfiles } from '../lib/students';
import { groupClasses } from '../lib/classes';
import { compressImage } from '../lib/image';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { QuizSetupBanner } from '../components/QuizSetupBanner';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const MAX_OPTIONS = 5;

export const TeacherQuizEditor: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { profile } = useAuth();
  const isEditing = Boolean(id);
  const existing = id ? LocalQuizzes.get(id) : undefined;

  const [title, setTitle] = useState(existing?.title || '');
  const [subject, setSubject] = useState(existing?.subject || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [duration, setDuration] = useState(existing?.duration_minutes || 30);
  const [status, setStatus] = useState<Quiz['status']>(existing?.status || 'active');
  const [shuffle, setShuffle] = useState(existing?.shuffle ?? true);
  const [showScore, setShowScore] = useState(existing?.show_score ?? true);
  const [targetClasses, setTargetClasses] = useState<string[]>(existing?.target_classes || []);
  const [questions, setQuestions] = useState<QuizQuestion[]>(existing?.questions.length ? existing.questions : [emptyQuestion()]);
  const [allClasses, setAllClasses] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [missingTables, setMissingTables] = useState(false);
  const [errorQuestion, setErrorQuestion] = useState<string | null>(null);
  const questionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const importRef = useRef<HTMLInputElement>(null);

  // Editing straight from a link (no local cache yet): load the quiz with its answer key
  useEffect(() => {
    if (!id || existing) return;
    loadQuizzesForTeacher().then((res) => {
      const quiz = res.quizzes.find((q) => q.id === id);
      if (!quiz) {
        toast.error('Kuis Tidak Ditemukan', 'Mungkin sudah dihapus.');
        navigate('/teacher/quizzes');
        return;
      }
      setTitle(quiz.title);
      setSubject(quiz.subject);
      setDescription(quiz.description);
      setDuration(quiz.duration_minutes);
      setStatus(quiz.status);
      setShuffle(quiz.shuffle);
      setShowScore(quiz.show_score);
      setTargetClasses(quiz.target_classes);
      setQuestions(quiz.questions.length ? quiz.questions : [emptyQuestion()]);
    });
  }, [id]);

  useEffect(() => {
    fetchAllStudentProfiles().then((students) => {
      setAllClasses(Array.from(new Set(students.map((s) => s.class_name || '').filter(Boolean))));
    });
  }, []);

  const classGroups = useMemo(
    () => groupClasses(allClasses.filter((c) => !targetClasses.includes(c))),
    [allClasses, targetClasses]
  );

  // ------------------------------------------------------------ question editing
  const updateQuestion = (qid: string, patch: Partial<QuizQuestion>) => {
    setQuestions((list) => list.map((q) => (q.id === qid ? { ...q, ...patch } : q)));
    if (errorQuestion === qid) setErrorQuestion(null);
  };

  const updateOption = (qid: string, index: number, value: string) => {
    setQuestions((list) =>
      list.map((q) => (q.id === qid ? { ...q, options: q.options.map((o, i) => (i === index ? value : o)) } : q))
    );
  };

  const addOption = (qid: string) => {
    setQuestions((list) =>
      list.map((q) => (q.id === qid && q.options.length < MAX_OPTIONS ? { ...q, options: [...q.options, ''] } : q))
    );
  };

  const removeOption = (qid: string, index: number) => {
    setQuestions((list) =>
      list.map((q) => {
        if (q.id !== qid || q.options.length <= 2) return q;
        let correct = q.correct_index;
        if (correct === index) correct = undefined;
        else if (typeof correct === 'number' && correct > index) correct -= 1;
        return { ...q, options: q.options.filter((_, i) => i !== index), correct_index: correct };
      })
    );
  };

  const moveQuestion = (index: number, delta: number) => {
    setQuestions((list) => {
      const target = index + delta;
      if (target < 0 || target >= list.length) return list;
      const arr = [...list];
      [arr[index], arr[target]] = [arr[target], arr[index]];
      return arr;
    });
  };

  const duplicateQuestion = (index: number) => {
    setQuestions((list) => {
      const arr = [...list];
      arr.splice(index + 1, 0, { ...list[index], id: newId(), options: [...list[index].options] });
      return arr;
    });
  };

  const removeQuestion = (qid: string) => {
    setQuestions((list) => (list.length <= 1 ? [emptyQuestion()] : list.filter((q) => q.id !== qid)));
  };

  const addQuestion = () => {
    const q = emptyQuestion();
    setQuestions((list) => [...list, q]);
    setTimeout(() => questionRefs.current[q.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  const handleImage = async (qid: string, file?: File) => {
    if (!file) return;
    try {
      updateQuestion(qid, { image_url: await compressImage(file) });
    } catch (err: any) {
      toast.error('Gambar Gagal Dipakai', err.message || '');
    }
  };

  // ------------------------------------------------------------ Excel import
  const downloadTemplate = () => {
    const rows = [
      ['Soal', 'A', 'B', 'C', 'D', 'E', 'Kunci'],
      ['Fungsi utama oli mesin adalah ...', 'Mendinginkan radiator', 'Melumasi komponen yang bergesekan', 'Membersihkan filter udara', 'Menambah tenaga mesin', '', 'B'],
      ['Alat untuk mengukur celah busi adalah ...', 'Feeler gauge', 'Jangka sorong', 'Multimeter', 'Torque wrench', '', 'A']
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 50 }, { wch: 28 }, { wch: 28 }, { wch: 28 }, { wch: 28 }, { wch: 28 }, { wch: 8 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Soal PG');
    XLSX.writeFile(wb, 'Template_Soal_PG.xlsx');
  };

  const importExcel = async (file?: File) => {
    if (!file) return;
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      const header = (rows[0] || []).map((h: any) => String(h).trim().toLowerCase());
      const col = (name: string) => header.indexOf(name);
      const iSoal = col('soal');
      const iKunci = col('kunci');
      if (iSoal < 0 || iKunci < 0) {
        toast.error('Format Tidak Sesuai', 'Kolom "Soal" dan "Kunci" wajib ada. Unduh template untuk contoh.');
        return;
      }
      const optionCols = LETTERS.map((l) => col(l.toLowerCase()));
      const imported: QuizQuestion[] = [];
      const skipped: number[] = [];
      rows.slice(1).forEach((row, i) => {
        const text = String(row[iSoal] ?? '').trim();
        if (!text) return;
        const options = optionCols.filter((c) => c >= 0).map((c) => String(row[c] ?? '').trim());
        while (options.length > 2 && !options[options.length - 1]) options.pop();
        const key = LETTERS.indexOf(String(row[iKunci] ?? '').trim().toUpperCase());
        if (options.filter(Boolean).length < 2 || key < 0 || !options[key]) {
          skipped.push(i + 2);
          return;
        }
        imported.push({ id: newId(), text, options, correct_index: key });
      });
      if (imported.length === 0) {
        toast.error('Tidak Ada Soal', 'Tidak ada baris soal yang valid di file ini.');
        return;
      }
      // Replace the untouched starter question, otherwise append
      setQuestions((list) => {
        const untouched = list.length === 1 && !list[0].text.trim() && list[0].options.every((o) => !o.trim());
        return untouched ? imported : [...list, ...imported];
      });
      toast.success(
        `${imported.length} Soal Diimpor`,
        skipped.length ? `Baris dilewati (kunci/pilihan kosong): ${skipped.slice(0, 8).join(', ')}${skipped.length > 8 ? '…' : ''}` : 'Periksa kembali sebelum disimpan.'
      );
    } catch (err) {
      console.warn('Quiz import failed:', err);
      toast.error('Gagal Membaca File', 'Pastikan file berformat .xlsx atau .csv.');
    } finally {
      if (importRef.current) importRef.current.value = '';
    }
  };

  // ------------------------------------------------------------ save
  const handleSave = async () => {
    if (!title.trim()) {
      toast.error('Judul Kosong', 'Isi judul kuis terlebih dahulu.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const cleaned = questions.map((q) => ({ ...q, text: q.text.trim(), options: q.options.map((o) => o.trim()) }));
    for (let i = 0; i < cleaned.length; i++) {
      const q = cleaned[i];
      const problem = !q.text && !q.image_url
        ? 'teks soal masih kosong'
        : q.options.filter(Boolean).length < 2
          ? 'minimal 2 pilihan jawaban harus diisi'
          : q.options.some((o) => !o)
            ? 'ada pilihan jawaban yang kosong (hapus atau isi)'
            : typeof q.correct_index !== 'number'
              ? 'kunci jawaban belum dipilih'
              : '';
      if (problem) {
        setErrorQuestion(q.id);
        questionRefs.current[q.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        toast.error(`Soal ${i + 1} Belum Lengkap`, problem.charAt(0).toUpperCase() + problem.slice(1) + '.');
        return;
      }
    }

    const quiz: Quiz = {
      id: existing?.id || id || newId(),
      title: title.trim(),
      subject: subject.trim(),
      description: description.trim(),
      target_classes: targetClasses,
      duration_minutes: Math.max(1, Math.min(300, Number(duration) || 30)),
      shuffle,
      show_score: showScore,
      status,
      questions: cleaned,
      created_at: existing?.created_at || new Date().toISOString(),
      created_by: existing?.created_by || profile?.full_name || 'Guru'
    };

    setSaving(true);
    const res = await saveQuiz(quiz);
    setSaving(false);
    if (res.ok) {
      toast.success(isEditing ? 'Kuis Diperbarui' : 'Kuis Dibuat', `${quiz.questions.length} soal tersimpan.`);
      navigate('/teacher/quizzes');
    } else if (res.missingTables) {
      setMissingTables(true);
      toast.error('Tersimpan di Perangkat Ini Saja', 'Jalankan SQL kuis di Supabase agar siswa bisa mengerjakan.');
    } else {
      toast.error('Gagal Menyimpan ke Server', res.message || 'Coba lagi.');
    }
  };

  const answeredKeys = questions.filter((q) => typeof q.correct_index === 'number').length;

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-6">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/teacher/quizzes')}
          aria-label="Kembali"
          className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900">{isEditing ? 'Edit Kuis PG' : 'Buat Kuis PG'}</h1>
          <p className="text-slate-500 text-xs sm:text-sm">Tandai kunci jawaban dengan mengklik bulatan di samping pilihan.</p>
        </div>
      </div>

      {missingTables && <QuizSetupBanner />}

      {/* Info */}
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 space-y-4">
        <h2 className="text-sm font-black text-slate-900">Informasi Kuis</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block sm:col-span-2">
            <span className="text-xs font-bold text-slate-600">Judul kuis *</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Ulangan Harian Sistem Pelumasan"
              className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-slate-600">Mata pelajaran</span>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Pemeliharaan Mesin Kendaraan Ringan"
              className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-slate-600">Durasi (menit)</span>
              <input
                type="number"
                min={1}
                max={300}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-slate-600">Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Quiz['status'])}
                className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="active">Dibuka</option>
                <option value="draft">Ditutup / draf</option>
              </select>
            </label>
          </div>
          <label className="block sm:col-span-2">
            <span className="text-xs font-bold text-slate-600">Petunjuk untuk siswa</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Kerjakan dengan jujur. Pilih satu jawaban yang paling tepat."
              className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
        </div>

        <div>
          <span className="text-xs font-bold text-slate-600">Kelas yang mengerjakan</span>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {targetClasses.length === 0 && (
              <span className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold">Semua kelas</span>
            )}
            {targetClasses.map((c) => (
              <span key={c} className="flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold">
                {c}
                <button
                  onClick={() => setTargetClasses((list) => list.filter((x) => x !== c))}
                  aria-label={`Hapus kelas ${c}`}
                  className="p-0.5 rounded hover:bg-blue-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
            <select
              value=""
              onChange={(e) => e.target.value && setTargetClasses((list) => [...list, e.target.value])}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">+ Tambah kelas</option>
              {classGroups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.classes.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Biarkan kosong agar semua kelas bisa mengerjakan.</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 sm:gap-6">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} className="w-4 h-4 accent-blue-600" />
            Acak urutan soal dan pilihan per siswa
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={showScore} onChange={(e) => setShowScore(e.target.checked)} className="w-4 h-4 accent-blue-600" />
            Tampilkan nilai ke siswa setelah selesai
          </label>
        </div>
      </section>

      {/* Questions */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-black text-slate-900">
            Soal ({questions.length}) <span className="font-semibold text-slate-400">• {answeredKeys} sudah ada kunci</span>
          </h2>
          <div className="flex gap-2">
            <button
              onClick={downloadTemplate}
              className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              <Download className="w-4 h-4" /> Template Excel
            </button>
            <button
              onClick={() => importRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
            >
              <FileSpreadsheet className="w-4 h-4" /> Impor dari Excel
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => importExcel(e.target.files?.[0])}
            />
          </div>
        </div>

        {questions.map((q, qi) => (
          <div
            key={q.id}
            ref={(el) => {
              questionRefs.current[q.id] = el;
            }}
            className={`bg-white rounded-2xl border shadow-sm p-4 sm:p-5 space-y-3 ${
              errorQuestion === q.id ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-100'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-black">Soal {qi + 1}</span>
              <div className="flex items-center gap-0.5 text-slate-400">
                <button onClick={() => moveQuestion(qi, -1)} disabled={qi === 0} aria-label="Naikkan soal" className="p-1.5 rounded-lg hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30">
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button onClick={() => moveQuestion(qi, 1)} disabled={qi === questions.length - 1} aria-label="Turunkan soal" className="p-1.5 rounded-lg hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30">
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button onClick={() => duplicateQuestion(qi)} aria-label="Duplikat soal" className="p-1.5 rounded-lg hover:bg-slate-100 hover:text-slate-700">
                  <Copy className="w-4 h-4" />
                </button>
                <button onClick={() => removeQuestion(q.id)} aria-label="Hapus soal" className="p-1.5 rounded-lg hover:bg-rose-50 hover:text-rose-600">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <textarea
              value={q.text}
              onChange={(e) => updateQuestion(q.id, { text: e.target.value })}
              rows={2}
              placeholder="Tulis pertanyaan di sini..."
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />

            {q.image_url ? (
              <div className="relative inline-block">
                <img src={q.image_url} alt={`Gambar soal ${qi + 1}`} className="max-h-48 rounded-xl border border-slate-200" />
                <button
                  onClick={() => updateQuestion(q.id, { image_url: undefined })}
                  aria-label="Hapus gambar"
                  className="absolute top-2 right-2 p-1 rounded-lg bg-white/90 text-rose-600 shadow"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 cursor-pointer hover:text-blue-700">
                <ImagePlus className="w-4 h-4" /> Tambah gambar (opsional)
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImage(q.id, e.target.files?.[0])} />
              </label>
            )}

            <div className="space-y-2">
              {q.options.map((opt, oi) => {
                const isKey = q.correct_index === oi;
                return (
                  <div key={oi} className="flex items-center gap-2">
                    <button
                      onClick={() => updateQuestion(q.id, { correct_index: oi })}
                      aria-label={`Jadikan ${LETTERS[oi]} kunci jawaban`}
                      title="Jadikan kunci jawaban"
                      className={`h-9 w-9 rounded-xl flex items-center justify-center text-xs font-black shrink-0 border transition-colors ${
                        isKey ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-300 text-slate-500 hover:border-emerald-500'
                      }`}
                    >
                      {isKey ? <CheckCircle2 className="w-4 h-4" /> : LETTERS[oi]}
                    </button>
                    <input
                      value={opt}
                      onChange={(e) => updateOption(q.id, oi, e.target.value)}
                      placeholder={`Pilihan ${LETTERS[oi]}`}
                      className={`flex-1 min-w-0 px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        isKey ? 'bg-emerald-50 border-emerald-300' : 'bg-slate-50 border-slate-200'
                      }`}
                    />
                    <button
                      onClick={() => removeOption(q.id, oi)}
                      disabled={q.options.length <= 2}
                      aria-label={`Hapus pilihan ${LETTERS[oi]}`}
                      className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2">
              {q.options.length < MAX_OPTIONS ? (
                <button onClick={() => addOption(q.id)} className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Tambah pilihan
                </button>
              ) : (
                <span />
              )}
              <span className={`text-[11px] font-bold ${typeof q.correct_index === 'number' ? 'text-emerald-600' : 'text-amber-600'}`}>
                {typeof q.correct_index === 'number' ? `Kunci: ${LETTERS[q.correct_index]}` : 'Kunci belum dipilih'}
              </span>
            </div>
          </div>
        ))}

        <button
          onClick={addQuestion}
          className="w-full py-3 border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50 text-slate-600 hover:text-blue-700 rounded-2xl text-sm font-bold flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" /> Tambah Soal
        </button>
      </section>

      {/* Sticky save bar */}
      <div className="sticky bottom-3 z-30 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-lg px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500 hidden sm:block">
            {questions.length} soal • {answeredKeys} kunci • {duration} menit
          </p>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl font-bold text-sm shadow-md shadow-blue-500/20"
          >
            <Save className="w-4 h-4" /> {saving ? 'Menyimpan...' : 'Simpan Kuis'}
          </button>
        </div>
      </div>
    </div>
  );
};
