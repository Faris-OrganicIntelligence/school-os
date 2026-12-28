import { errorKind } from "@school-os/contract";
import { useTranslation } from "react-i18next";
import { Button } from "@school-os/ui/components/button";
import { ErrorText } from "@school-os/ui/components/error-text";
import { ListSkeleton } from "@school-os/ui/components/list-skeleton";
import { Page, PageHeader } from "@school-os/ui/components/page";
import { QueryError } from "@school-os/ui/components/query-error";

import { useAllNews, useMe } from "../hooks.ts";
import { AnnouncementList } from "../widgets/announcement-list.tsx";

/** Everything the viewer was sent, newest first, the news that left Home included (issue 771). */
export function NewsPage() {
  const { t } = useTranslation();
  const { today } = useMe();
  const news = useAllNews();
  return (
    <Page width="narrow">
      <PageHeader title={t("announcements.all")} description={t("announcements.allHelp")} />
      {news.items ? (
        <AnnouncementList items={news.items} today={today} limit={Infinity} />
      ) : news.isError ? (
        <QueryError kind={errorKind(news.error)} onRetry={news.refetch} />
      ) : (
        <ListSkeleton />
      )}
      {news.isFetchNextPageError && <ErrorText>{t("announcements.olderFailed")}</ErrorText>}
      {news.hasNextPage && (
        <Button
          variant="outline"
          className="w-full"
          disabled={news.isFetchingNextPage}
          focusableWhenDisabled
          onClick={() => void news.fetchNextPage()}
        >
          {t("announcements.older")}
        </Button>
      )}
    </Page>
  );
}
