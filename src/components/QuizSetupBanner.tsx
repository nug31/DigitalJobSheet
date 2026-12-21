import React from 'react';
import { Database, Copy } from 'lucide-react';
import quizSchemaSQL from '../../supabase/quiz_schema.sql?raw';
import { useToast } from '../contexts/ToastContext';

/** Shown to teachers while the quiz tables have not been created in Supabase yet */
export const QuizSetupBanner: React.FC<{ outdated?: boolean }> = ({ outdated = false }) => {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(quizSchemaSQL);
      toast.success('SQL Disalin', 'Tempel di Supabase > SQL Editor > New Query, lalu klik Run.');
    } catch {
      toast.error('Gagal Menyalin', 'Buka file supabase/quiz_schema.sql dan salin manual.');
    }
  };
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
      <Database className="w-5 h-5 text-amber-600 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-amber-900">
          {outdated ? 'SQL kuis perlu diperbarui' : 'Tabel kuis belum ada di Supabase'}
        </p>
        <p className="text-xs text-amber-800 mt-0.5">
          {outdated
            ? 'Jalankan ulang SQL kuis di Supabase (SQL Editor > New Query > Run) agar jumlah siswa keluar tab tercatat. Data kuis yang ada tidak terhapus.'
            : 'Jalankan SQL fitur kuis sekali di Supabase (SQL Editor > New Query > Run). Sebelum itu kuis hanya tersimpan di perangkat ini.'}
        </p>
      </div>
      <button
        onClick={copy}
        className="flex items-center justify-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shrink-0"
      >
        <Copy className="w-4 h-4" /> Salin SQL Kuis
      </button>
    </div>
  );
};
