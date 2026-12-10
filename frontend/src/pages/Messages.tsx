import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageSquare, Send, Trash2 } from "lucide-react";
import { conversationsApi } from "../services/api";
import type { ChatConversation } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage, isNotFound } from "../utils/format";
import { displayName, districtName } from "../utils/crops";
import { displayUserName } from "../utils/roles";
import { Button, LinkButton, Card, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-marigold px-1.5 text-[11px] font-extrabold text-[#2e2110]">
      {count > 99 ? "99+" : count}
    </span>
  );
}

function ConversationRow({ conv }: { conv: ChatConversation }) {
  const { t, lang, fmtNum, fmtDateTime } = useLang();
  const last = conv.last_message;
  // v7.23: a stored name that IS the role word ("Transporter") renders
  // as the Bangla role label, not Latin, in the inbox row too.
  const otherName = displayUserName(conv.other.name, conv.other.role, t);
  return (
    <Link
      to={`/messages/${conv.id}`}
      className="flex items-center gap-3 rounded-3xl border border-line bg-white px-4 py-3.5 shadow-card transition hover:border-leaf dark:border-nightline dark:bg-nightcard dark:shadow-none"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-leaf text-base font-extrabold text-white">
        {otherName.charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <b className="truncate text-[15px] text-ink dark:text-paper">{otherName}</b>
          {last?.created_at && (
            <span className="shrink-0 text-xs text-muted dark:text-paper/80">{fmtDateTime(last.created_at)}</span>
          )}
        </span>
        <span className="block truncate text-xs text-muted dark:text-nightmuted">
          {t(`role${conv.other.role[0].toUpperCase()}${conv.other.role.slice(1)}`)}
          {conv.other.district ? ` · ${districtName(conv.other.district, lang)}` : ""}
          {conv.listing_name ? ` · ${t("conversationAbout")} ${displayName(conv.listing_name, lang)}` : ""}
          {conv.order_id && conv.order_product_name
            ? ` · ${t("tr_orderId")} #${fmtNum(conv.order_id, 0)} · ${displayName(conv.order_product_name, lang)}`
            : ""}
        </span>
        {/* v7.21 (SQA, 5 Dec): empty threads ARE listed again, so a
            thread opened from a product page is findable after navigating
            away. With no message yet there is no preview — say so
            explicitly instead of leaving the row bare. */}
        {last ? (
          <span className="mt-0.5 block truncate text-sm italic text-[#4c5f52]">{last.deleted ? t("messageDeleted") : last.body}</span>
        ) : (
          <span className="mt-0.5 block truncate text-sm italic text-muted dark:text-nightmuted">{t("noMessagesYet")}</span>
        )}
      </span>
      <UnreadBadge count={conv.unread_count} />
    </Link>
  );
}

function ThreadView({ convId }: { convId: number }) {
  const { t, lang, fmtNum, fmtDateTime } = useLang();
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [draft, setDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const markedUpTo = useRef(0);

  const convQ = useQuery({ queryKey: ["conversations", convId], queryFn: () => conversationsApi.get(convId), retry: false });
  // v7.20 (SQA, 5 Dec — CRITICAL): the thread used to resolve its
  // conversation from the inbox list, but the list hides empty threads
  // (v7.19 ND-4) — so a thread created by a MessageButton click showed
  // "কথোপকথন পাওয়া যায়নি" and no message could ever be sent. The
  // thread now loads its own conversation directly, empty or not.
  const conv = convQ.data;

  const msgsQ = useQuery({
    queryKey: ["conversations", convId, "messages"],
    queryFn: () => conversationsApi.getMessages(convId),
    retry: false,
    // Poll while the thread is open so a reply appears without a refresh.
    refetchInterval: 15_000,
  });

  const readMutation = useMutation({
    mutationFn: () => conversationsApi.markRead(convId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["conversations"] });
      qc.invalidateQueries({ queryKey: ["conversations", "unread"] });
    },
  });

  // Mark incoming messages read whenever the thread shows unread ones.
  const messages = msgsQ.data || [];
  const maxIncomingId = messages.reduce(
    (max, m) => (m.sender_id !== user?.id && !m.read_at ? Math.max(max, m.id) : max),
    0
  );
  useEffect(() => {
    if (maxIncomingId > markedUpTo.current && !readMutation.isPending) {
      markedUpTo.current = maxIncomingId;
      readMutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxIncomingId]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const sendMutation = useMutation({
    mutationFn: (body: string) => conversationsApi.sendMessage(convId, body),
    onSuccess: () => {
      setDraft("");
      qc.invalidateQueries({ queryKey: ["conversations", convId, "messages"] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (msgId: number) => conversationsApi.deleteMessage(convId, msgId),
    onSuccess: () => {
      setConfirmDeleteId(null);
      qc.invalidateQueries({ queryKey: ["conversations", convId, "messages"] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  if (convQ.isLoading || msgsQ.isLoading) return <Spinner label={t("loading")} />;
  if (msgsQ.isError) return <ErrorState message={apiErrorMessage(msgsQ.error, t)} onRetry={() => msgsQ.refetch()} />;
  if (convQ.isError) {
    // A missing thread (or one the user is not part of) is a 404: show
    // the Bangla empty state, not a raw API error.
    if (isNotFound(convQ.error)) {
      return (
        <EmptyState
          title={t("conversationNotFound")}
          action={
            <LinkButton to="/messages" variant="secondary">{t("back")}</LinkButton>
          }
        />
      );
    }
    return <ErrorState message={apiErrorMessage(convQ.error, t)} onRetry={() => convQ.refetch()} />;
  }

  const other = conv?.other;
  // v7.23: same role-word -> Bangla role label as the inbox row.
  const otherName = other ? displayUserName(other.name, other.role, t) : "";
  const canSend = draft.trim().length > 0 && !sendMutation.isPending;

  return (
    <div className="mx-auto flex max-w-2xl flex-col">
      <Link to="/messages" className="mb-4 inline-flex items-center gap-2 self-start text-sm font-bold text-ghorange hover:underline">
        <ArrowLeft className="h-4 w-4" /> {t("back")}
      </Link>
      <Card className="flex min-h-[60vh] flex-col overflow-hidden">
        <div className="border-b border-line px-4 py-3.5 sm:px-5">
          <p className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-leaf text-sm font-extrabold text-white">
              {otherName.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0">
              <b className="block truncate text-[15px]">{otherName}</b>
              <span className="block truncate text-xs text-muted dark:text-nightmuted">
                {other && t(`role${other.role[0].toUpperCase()}${other.role.slice(1)}`)}
                {other?.district ? ` · ${districtName(other.district, lang)}` : ""}
                {conv?.listing_name ? ` · ${t("conversationAbout")} ${displayName(conv.listing_name, lang)}` : ""}
                {conv?.order_id && conv?.order_product_name
                  ? ` · ${t("tr_orderId")} #${fmtNum(conv.order_id, 0)} · ${displayName(conv.order_product_name, lang)}`
                  : ""}
              </span>
            </span>
          </p>
        </div>

        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5" style={{ maxHeight: "55vh" }}>
          {messages.length === 0 && (
            <p className="py-8 text-center text-sm text-muted dark:text-nightmuted">{t("noMessagesYet")}</p>
          )}
          {messages.map((m) => {
            const mine = m.sender_id === user?.id;
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    mine ? "rounded-br-sm bg-forest text-white" : "rounded-bl-sm bg-cream text-ink"
                  }`}
                >
                  {m.deleted ? (
                    <p className="italic opacity-70">{t("messageDeleted")}</p>
                  ) : (
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  )}
                  <p className={`mt-1 flex items-center justify-end gap-2 text-[11px] ${mine ? "text-white/70" : "text-muted"}`}>
                    {mine && !m.deleted && confirmDeleteId !== m.id && (
                      <button type="button" aria-label={t("deleteMessage")} title={t("deleteMessage")}
                        onClick={() => setConfirmDeleteId(m.id)}
                        className="rounded p-0.5 opacity-70 transition hover:opacity-100">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <span>{m.created_at ? fmtDateTime(m.created_at) : ""}</span>
                  </p>
                  {mine && !m.deleted && confirmDeleteId === m.id && (
                    <p className="mt-2 flex items-center gap-2 text-xs">
                      <span>{t("deleteMessageConfirm")}</span>
                      <button type="button" disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(m.id)}
                        className="rounded-full bg-white px-2.5 py-1 font-bold text-red-700 disabled:opacity-60">
                        {t("deleteYes")}
                      </button>
                      <button type="button" onClick={() => setConfirmDeleteId(null)}
                        className="rounded-full border border-white/50 px-2.5 py-1 font-bold text-white">
                        {t("cancelAction")}
                      </button>
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <form
          className="flex items-center gap-2 border-t border-line bg-white px-3 py-3 dark:border-nightline dark:bg-nightcard sm:px-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) sendMutation.mutate(draft.trim());
          }}
        >
          <label htmlFor="chat-input" className="sr-only">
            {t("typeMessage")}
          </label>
          <input
            id="chat-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("typeMessage")}
            maxLength={2000}
            autoComplete="off"
            className="min-w-0 flex-1 rounded-full border border-line bg-cream px-4 py-2.5 text-sm outline-none focus:border-leaf dark:border-nightline dark:bg-white/10 dark:text-paper dark:placeholder:text-nightmuted"
          />
          <Button type="submit" disabled={!canSend} loading={sendMutation.isPending} aria-label={t("sendMessage")}>
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{t("sendMessage")}</span>
          </Button>
        </form>
      </Card>
      <p className="mt-3 text-center text-xs text-muted dark:text-nightmuted">{t("chatPrivacyNote")}</p>
    </div>
  );
}

export function MessagesPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLang();
  const threadId = id ? Number(id) : NaN;

  if (id) {
    if (!Number.isFinite(threadId)) {
      return <EmptyState title={t("conversationNotFound")} action={<LinkButton to="/messages" variant="secondary">{t("back")}</LinkButton>} />;
    }
    return <ThreadView convId={threadId} />;
  }

  return <ConversationList />;
}

function ConversationList() {
  const { t } = useLang();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["conversations"], queryFn: conversationsApi.list, retry: false });

  // v7.21: transporters message the buyer/farmer of their assigned
  // deliveries, so the copy speaks to them too.
  const isTransporter = user?.role === "transporter";

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("messagesTitle")} sub={t(isTransporter ? "messagesSubTransporter" : "messagesSub")} />
      <p className="mb-4 rounded-2xl bg-mint px-4 py-2.5 text-xs font-semibold text-forest">{t("chatPrivacyNote")}</p>
      {q.isLoading && <Spinner label={t("loading")} />}
      {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
      {q.isSuccess && q.data.length === 0 && (
        <EmptyState
          icon={<MessageSquare className="h-10 w-10 text-leaf" />}
          title={t("noConversations")}
          hint={t(isTransporter ? "noConversationsHintTransporter" : "noConversationsHint")}
          action={
            <LinkButton to={isTransporter ? "/deliveries" : "/marketplace"}>
              {t(isTransporter ? "navDeliveries" : "navMarket")}
            </LinkButton>
          }
        />
      )}
      {q.isSuccess && q.data.length > 0 && (
        <div className="space-y-3">
          {q.data.map((conv) => (
            <ConversationRow key={conv.id} conv={conv} />
          ))}
        </div>
      )}
    </div>
  );
}
