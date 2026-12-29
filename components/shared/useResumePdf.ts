import { useEffect, useState } from "react";
import { resumeFileUrl } from "@/components/shared/ProofQuote";

type PdfDocument = Awaited<ReturnType<(typeof import("unpdf"))["getDocumentProxy"]>>;
export type PdfPage = Awaited<ReturnType<PdfDocument["getPage"]>>;

export type ResumePdf = { state: "LOADING" } | { state: "FAILED" } | { state: "READY"; pages: PdfPage[] };

/** Loads a resume once and keeps its pages until another one opens. The reader is large, so it comes only with the first resume. */
export function useResumePdf(resumeId: string): ResumePdf {
  const [loaded, setLoaded] = useState<{ resumeId: string; pdf: ResumePdf } | null>(null);

  useEffect(() => {
    const stop = new AbortController();
    let document: PdfDocument | undefined;

    const load = async (): Promise<ResumePdf> => {
      const [response, { getDocumentProxy }] = await Promise.all([fetch(resumeFileUrl(resumeId), { signal: stop.signal }), import("unpdf")]);
      if (!response.ok) return { state: "FAILED" };
      document = await getDocumentProxy(new Uint8Array(await response.arrayBuffer()));
      const { numPages } = document;
      const pages = await Promise.all(Array.from({ length: numPages }, (_, n) => document!.getPage(n + 1)));
      return { state: "READY", pages };
    };

    load()
      .catch((): ResumePdf => ({ state: "FAILED" }))
      .then((pdf) => (stop.signal.aborted ? document?.loadingTask.destroy() : setLoaded({ resumeId, pdf })));
    return () => {
      stop.abort();
      void document?.loadingTask.destroy();
    };
  }, [resumeId]);

  return loaded?.resumeId === resumeId ? loaded.pdf : { state: "LOADING" };
}
