-- =====================================================================
-- FITUR KUIS PILIHAN GANDA
-- Jalankan sekali di Supabase Dashboard > SQL Editor > New Query > Run.
-- Aman dijalankan ulang.
--
-- quizzes       : judul, kelas tujuan, soal & pilihan (TANPA kunci jawaban)
-- quiz_keys     : kunci jawaban, hanya bisa dibaca/diubah guru & admin
-- quiz_attempts : hasil siswa, diisi lewat fungsi submit_quiz (nilai dihitung di server)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  target_classes TEXT[] NOT NULL DEFAULT '{}',   -- kosong = semua kelas
  duration_minutes INT NOT NULL DEFAULT 30,
  shuffle BOOLEAN NOT NULL DEFAULT TRUE,
  show_score BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft')),
  questions JSONB NOT NULL DEFAULT '[]',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.quiz_keys (
  quiz_id UUID PRIMARY KEY REFERENCES public.quizzes(id) ON DELETE CASCADE,
  answers JSONB NOT NULL DEFAULT '{}'             -- { "<id soal>": <indeks pilihan benar> }
);

CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL,
  student_name TEXT,
  student_nis TEXT,
  class_name TEXT,
  answers JSONB NOT NULL DEFAULT '{}',
  correct_count INT NOT NULL DEFAULT 0,
  total_questions INT NOT NULL DEFAULT 0,
  score NUMERIC(5,1) NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (quiz_id, student_id)
);
-- Berapa kali siswa keluar dari halaman kuis (pindah tab/aplikasi)
ALTER TABLE public.quiz_attempts ADD COLUMN IF NOT EXISTS tab_switches INT NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS quiz_attempts_student_idx ON public.quiz_attempts (student_id);

-- Guru atau admin yang sedang login?
CREATE OR REPLACE FUNCTION public.quiz_is_teacher() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('teacher', 'admin'));
$$;

ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS quizzes_read ON public.quizzes;
CREATE POLICY quizzes_read ON public.quizzes FOR SELECT TO authenticated
  USING (status = 'active' OR public.quiz_is_teacher());
DROP POLICY IF EXISTS quizzes_teacher_write ON public.quizzes;
CREATE POLICY quizzes_teacher_write ON public.quizzes FOR ALL TO authenticated
  USING (public.quiz_is_teacher()) WITH CHECK (public.quiz_is_teacher());

DROP POLICY IF EXISTS quiz_keys_teacher ON public.quiz_keys;
CREATE POLICY quiz_keys_teacher ON public.quiz_keys FOR ALL TO authenticated
  USING (public.quiz_is_teacher()) WITH CHECK (public.quiz_is_teacher());

-- Siswa hanya melihat hasilnya sendiri; tidak ada INSERT/UPDATE langsung (lewat submit_quiz)
DROP POLICY IF EXISTS quiz_attempts_read ON public.quiz_attempts;
CREATE POLICY quiz_attempts_read ON public.quiz_attempts FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.quiz_is_teacher());
DROP POLICY IF EXISTS quiz_attempts_teacher_delete ON public.quiz_attempts;
CREATE POLICY quiz_attempts_teacher_delete ON public.quiz_attempts FOR DELETE TO authenticated
  USING (public.quiz_is_teacher());

-- Siswa mengumpulkan jawaban; nilai dihitung di sini dengan kunci yang tidak pernah dikirim ke HP siswa.
-- Satu siswa satu kali mengerjakan; guru bisa menghapus hasil agar siswa mengulang.
DROP FUNCTION IF EXISTS public.submit_quiz(UUID, JSONB, TIMESTAMPTZ);
CREATE OR REPLACE FUNCTION public.submit_quiz(
  p_quiz_id UUID,
  p_answers JSONB,
  p_started_at TIMESTAMPTZ DEFAULT NULL,
  p_tab_switches INT DEFAULT 0
) RETURNS public.quiz_attempts
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_quiz public.quizzes;
  v_prof public.profiles;
  v_key JSONB;
  v_attempt public.quiz_attempts;
  v_total INT := 0;
  v_correct INT := 0;
  k TEXT;
  v TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesi login berakhir. Silakan login ulang.';
  END IF;

  SELECT * INTO v_attempt FROM public.quiz_attempts WHERE quiz_id = p_quiz_id AND student_id = v_uid;
  IF FOUND THEN
    RETURN v_attempt;
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kuis tidak ditemukan atau sudah ditutup guru.';
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF cardinality(v_quiz.target_classes) > 0
     AND NOT (lower(coalesce(v_prof.class_name, '')) = ANY (SELECT lower(c) FROM unnest(v_quiz.target_classes) c)) THEN
    RAISE EXCEPTION 'Kuis ini bukan untuk kelas Anda.';
  END IF;

  SELECT answers INTO v_key FROM public.quiz_keys WHERE quiz_id = p_quiz_id;
  FOR k, v IN SELECT key, value FROM jsonb_each_text(coalesce(v_key, '{}'::jsonb)) LOOP
    v_total := v_total + 1;
    IF (p_answers ->> k) = v THEN
      v_correct := v_correct + 1;
    END IF;
  END LOOP;

  INSERT INTO public.quiz_attempts (
    quiz_id, student_id, student_name, student_nis, class_name,
    answers, correct_count, total_questions, score, started_at, submitted_at, tab_switches
  ) VALUES (
    p_quiz_id, v_uid, v_prof.full_name, v_prof.nis_nip, v_prof.class_name,
    coalesce(p_answers, '{}'::jsonb), v_correct, v_total,
    CASE WHEN v_total = 0 THEN 0 ELSE round(v_correct * 100.0 / v_total, 1) END,
    p_started_at, now(), GREATEST(coalesce(p_tab_switches, 0), 0)
  )
  RETURNING * INTO v_attempt;

  RETURN v_attempt;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_quiz(UUID, JSONB, TIMESTAMPTZ, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_quiz(UUID, JSONB, TIMESTAMPTZ, INT) TO authenticated;
REVOKE ALL ON FUNCTION public.quiz_is_teacher() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_is_teacher() TO authenticated;

-- Supabase memuat ulang skema API
NOTIFY pgrst, 'reload schema';
