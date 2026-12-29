"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { Popover } from "radix-ui";
import { CompanyMark } from "@/components/shared/CompanyMark";
import { timeAgo } from "@/lib/format/timeAgo";
import { callApi } from "@/lib/http/postJson";
import type { NewsItem } from "@/lib/services/newsService";

/** Dates arrive as text when the browser asks for the news itself. */
type Item = Omit<NewsItem, "publishedAt"> & { publishedAt: Date | string };

const SHOWN = 8;

/** Published results. The words are the same for everyone, because a screen can be seen by others. */
export function NewsBell({ news: first }: { news: NewsItem[] }) {
  const [news, setNews] = useState<Item[]>(first);
  const [isSeen, setIsSeen] = useState(false);
  const count = isSeen ? 0 : news.filter(({ isNew }) => isNew).length;

  // Someone who comes back to an open page sees what happened since.
  useEffect(() => {
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      const result = await callApi<{ news: Item[] }>("GET", "/api/news");
      if (!result.ok) return;
      setNews(result.data.news);
      setIsSeen(false);
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);

  const handleOpen = (isOpen: boolean) => {
    if (!isOpen || count === 0) return;
    setIsSeen(true);
    void callApi("POST", "/api/news");
  };

  return (
    <Popover.Root onOpenChange={handleOpen}>
      <Popover.Trigger
        aria-label={count > 0 ? `Notifications, ${count} new` : "Notifications"}
        className="grid size-(--control) min-w-8 flex-none place-items-center rounded-lg text-soft transition-colors duration-150 hover:bg-hover hover:text-ink data-[state=open]:bg-press max-sm:size-11"
      >
        <span className="relative">
          <Bell aria-hidden="true" className="size-4.5" strokeWidth={1.75} />
          {count > 0 && <span aria-hidden="true" className="absolute -top-1 -right-1 size-2 animate-pop rounded-full bg-accent ring-2 ring-panel" />}
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          aria-label="Notifications"
          className="z-50 max-h-(--radix-popover-content-available-height) w-[min(360px,calc(100vw-24px))] origin-(--radix-popover-content-transform-origin) animate-pop overflow-y-auto rounded-xl bg-float p-2 shadow-float"
        >
          {news.length === 0 ? (
            <p className="px-4 py-4 text-soft">Nothing yet. You hear from Prism here when a company&apos;s results are out.</p>
          ) : (
            <ul>
              {news.slice(0, SHOWN).map(({ jobId, company, title, publishedAt, isNew }) => (
                <li key={jobId}>
                  <Popover.Close asChild>
                    <Link
                      href={`/student/results/${jobId}`}
                      className="flex items-center gap-2 rounded-lg px-2 py-2 text-ink no-underline hover:bg-hover hover:no-underline"
                    >
                      <CompanyMark name={company} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{company}&apos;s results are out</span>
                        <span className="block text-small text-soft">
                          {title}, {timeAgo(new Date(publishedAt))}
                        </span>
                      </span>
                      {isNew && (
                        <span className="size-2 flex-none rounded-full bg-accent">
                          <span className="visually-hidden">New</span>
                        </span>
                      )}
                    </Link>
                  </Popover.Close>
                </li>
              ))}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
