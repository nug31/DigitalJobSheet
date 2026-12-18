import React, { useState } from 'react';
import { X, Printer, Copy, Check } from 'lucide-react';
import type { Quiz } from '../types';

interface QuizQRModalProps {
  quiz: Quiz | null;
  onClose: () => void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const qrImage = (data: string, size: number) =>
  `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(data)}`;

export const quizLink = (quizId: string) => `${window.location.origin}/student/quiz/${quizId}`;

export const QuizQRModal: React.FC<QuizQRModalProps> = ({ quiz, onClose }) => {
  const [copied, setCopied] = useState(false);
  if (!quiz) return null;

  const link = quizLink(quiz.id);
  const classes = quiz.target_classes.length ? quiz.target_classes.join(', ') : 'Semua kelas';
  const meta = `${quiz.questions.length} soal &bull; ${quiz.duration_minutes} menit &bull; ${esc(classes)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Salin tautan kuis:', link);
    }
  };

  // One large QR on an A4 page
  const print = () => {
    const w = window.open('', '_blank');
    if (!w) {
      window.alert('Pop-up diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.');
      return;
    }
    const title = esc(quiz.title);
    const steps = `
      <ol>
        <li>Buka kamera HP, arahkan ke QR.</li>
        <li>Login dengan NISN (password = NISN).</li>
        <li>Klik <b>Mulai Mengerjakan</b>.</li>
      </ol>`;
    const body = `<div class="poster">
        <div class="tag">SMK MITRA INDUSTRI &middot; KUIS PILIHAN GANDA</div>
        <h1>${title}</h1>
        <p class="meta">${meta}</p>
        <img src="${qrImage(link, 600)}" width="420" height="420" alt="QR kuis" />
        <div class="howto">${steps}</div>
        <p class="url">${esc(link)}</p>
      </div>`;
    w.document.write(`<!DOCTYPE html><html><head><title>QR Kuis - ${title}</title>
      <style>
        @page { size: A4; margin: 12mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; text-align: center; }
        .tag { display: inline-block; background: #2563eb; color: #fff; font-weight: bold; font-size: 15px; padding: 7px 16px; border-radius: 999px; }
        .poster { padding-top: 10mm; }
        .poster h1 { font-size: 34px; margin: 16px 0 6px; }
        .meta { color: #475569; font-size: 16px; margin: 0 0 18px; }
        .poster img { display: block; margin: 0 auto; border: 2px solid #cbd5e1; border-radius: 16px; padding: 6px; }
        .howto { display: inline-block; text-align: left; font-size: 18px; margin-top: 18px; }
        .howto ol { margin: 0; padding-left: 22px; line-height: 1.7; }
        .url { color: #64748b; font-size: 12px; margin-top: 14px; word-break: break-all; }
      </style></head><body>${body}
      <script>
        const imgs = Array.from(document.images);
        let left = imgs.length;
        const go = () => setTimeout(() => window.print(), 150);
        if (!left) go();
        imgs.forEach((im) => { if (im.complete) { if (--left === 0) go(); } else { im.onload = im.onerror = () => { if (--left === 0) go(); }; } });
      </script></body></html>`);
    w.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-bold text-slate-800">QR Kuis</h3>
          <button onClick={onClose} aria-label="Tutup" className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 flex flex-col items-center text-center">
          <h4 className="font-black text-slate-900 text-lg leading-tight">{quiz.title}</h4>
          <p className="text-xs text-slate-500 mt-1 mb-5">
            {quiz.questions.length} soal • {quiz.duration_minutes} menit • {classes}
          </p>
          <div className="p-3 bg-white rounded-2xl border-2 border-dashed border-blue-200 mb-4">
            <img src={qrImage(link, 300)} alt={`QR kuis ${quiz.title}`} className="w-56 h-56 rounded-xl" />
          </div>
          {quiz.status !== 'active' && (
            <p className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mb-4 w-full">
              Kuis masih DITUTUP. Buka dulu agar siswa bisa mengerjakan setelah scan.
            </p>
          )}
          <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200 mb-5 w-full leading-relaxed">
            Siswa scan QR dengan kamera HP → login NISN → langsung masuk ke kuis ini. Tampilkan di proyektor atau cetak.
          </p>
          <div className="grid grid-cols-2 gap-2 w-full">
            <button
              onClick={print}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
            >
              <Printer className="w-4 h-4" /> Cetak QR
            </button>
            <button
              onClick={copy}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Tersalin' : 'Salin Link'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
