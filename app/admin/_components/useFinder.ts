import { useEffect, useState } from "react";
import { callApi } from "@/lib/http/postJson";
import type { CompanyRow } from "@/lib/services/companyService";
import type { StudentList, StudentRow } from "@/lib/services/studentListService";

const MIN_LETTERS = 2;
const TYPING_PAUSE_MS = 180;

interface Found {
  /** What was typed when these were asked for. */
  words: string;
  students: StudentRow[];
  error?: string;
}

/** Companies are few, so all are loaded when the finder opens. Students are searched on the server. */
export function useFinder(isOpen: boolean, typed: string) {
  const words = typed.trim();
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [found, setFound] = useState<Found>({ words: "", students: [] });
  const canSearch = isOpen && words.length >= MIN_LETTERS;

  useEffect(() => {
    if (!isOpen) return;
    let isCurrent = true;
    void callApi<{ companies: CompanyRow[] }>("GET", "/api/admin/companies").then((result) => {
      // Without the companies, pages and students can still be found.
      if (isCurrent && result.ok) setCompanies(result.data.companies);
    });
    return () => void (isCurrent = false);
  }, [isOpen]);

  useEffect(() => {
    if (!canSearch) return;
    let isCurrent = true;
    const timer = setTimeout(async () => {
      const result = await callApi<StudentList>("GET", `/api/admin/students?${new URLSearchParams({ q: words })}`);
      // A late answer to an older search must not replace the newer one.
      if (isCurrent) setFound(result.ok ? { words, students: result.data.students } : { words, students: [], error: result.error.message });
    }, TYPING_PAUSE_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [canSearch, words]);

  const isAnswered = canSearch && found.words === words;
  return {
    companies,
    students: canSearch ? found.students : [],
    isSearching: canSearch && !isAnswered,
    error: isAnswered ? found.error : undefined,
  };
}
