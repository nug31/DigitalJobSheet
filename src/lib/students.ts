import type { UserProfile } from '../types';
import { supabase, IS_DEMO_MODE } from './supabase';
import { Storage } from './storage';

/** All student profiles. Supabase returns at most 1000 rows per request, so page through them. */
export const fetchAllStudentProfiles = async (): Promise<UserProfile[]> => {
  const local = Storage.getUsers().filter((u) => u && u.role === 'student');
  if (IS_DEMO_MODE) return local;
  const PAGE = 1000;
  const data: UserProfile[] = [];
  try {
    for (let from = 0; ; from += PAGE) {
      const { data: page, error } = await (supabase as any)
        .from('profiles')
        .select('*')
        .eq('role', 'student')
        .order('id')
        .range(from, from + PAGE - 1);
      if (error || !page) break;
      data.push(...(page as UserProfile[]));
      if (page.length < PAGE) break;
    }
  } catch (e) {
    console.warn('Supabase profiles fetch note:', e);
  }
  if (data.length === 0) return local;
  const map = new Map<string, UserProfile>();
  local.forEach((u) => map.set(u.nis_nip || u.id, u));
  data.forEach((u) => map.set(u.nis_nip || u.id, u));
  return Array.from(map.values());
};
