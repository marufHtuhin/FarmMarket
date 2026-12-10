import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "../../test/test-utils";
import { MessagesPage } from "../../pages/Messages";
import { MessageButton } from "../MessageButton";

// Mock only the conversations API; everything else stays real.
vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    conversationsApi: {
      list: vi.fn(),
      // v7.20: ThreadView loads its own conversation (empty threads are
      // hidden from the list, so resolving the thread from the list
      // broke freshly created threads).
      get: vi.fn(),
      create: vi.fn(),
      unreadCount: vi.fn(),
      getMessages: vi.fn(),
      sendMessage: vi.fn(),
      markRead: vi.fn(),
      deleteMessage: vi.fn(),
    },
  };
});

import { conversationsApi, USER_KEY } from "../../services/api";

const mocked = conversationsApi as unknown as Record<string, ReturnType<typeof vi.fn>>;

const BUYER = { id: 2, name: "Dhaka Fresh Mart", email: "buyer@farmmarket.demo", role: "buyer" as const };

const CONV = {
  id: 7,
  farmer_id: 1,
  buyer_id: 2,
  other: { id: 1, name: "Rahim Uddin", role: "farmer" as const, district: "Gazipur" },
  listing_id: 3,
  listing_name: "Tomato",
  offer_id: null,
  unread_count: 2,
  last_message: { body: "Yes, still available.", sender_id: 1, created_at: "2026-11-17T10:00:00" },
  created_at: "2026-11-17T09:00:00",
  updated_at: "2026-11-17T10:00:00",
};

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname}</div>;
}

function MessagesRoutes() {
  return (
    <Routes>
      <Route path="/messages" element={<MessagesPage />} />
      <Route path="/messages/:id" element={<MessagesPage />} />
      <Route path="*" element={<LocationProbe />} />
    </Routes>
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  localStorage.setItem(USER_KEY, JSON.stringify(BUYER));
  vi.clearAllMocks();
});

describe("MessagesPage conversation list", () => {
  it("renders conversations with the other party, listing context and unread count", async () => {
    mocked.list.mockResolvedValue([CONV]);
    renderWithProviders(<MessagesRoutes />, { route: "/messages" });
    await waitFor(() => expect(screen.getByText("Rahim Uddin")).toBeInTheDocument());
    expect(screen.getByText(/About Tomato/)).toBeInTheDocument();
    expect(screen.getByText("Yes, still available.")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument(); // unread badge
    // Privacy note is shown; no phone number is rendered.
    expect(screen.getByText(/phone numbers are never shared/)).toBeInTheDocument();
    expect(screen.queryByText(/0171/)).not.toBeInTheDocument();
  });

  it("renders the empty state when there are no conversations", async () => {
    mocked.list.mockResolvedValue([]);
    renderWithProviders(<MessagesRoutes />, { route: "/messages" });
    await waitFor(() => expect(screen.getByText(/No conversations yet/)).toBeInTheDocument());
  });
});

describe("MessagesPage thread view", () => {
  it("renders messages and sends a reply", async () => {
    mocked.get.mockResolvedValue(CONV);
    mocked.getMessages.mockResolvedValue([
      { id: 1, sender_id: 1, sender_name: "Rahim Uddin", body: "Yes, still available.", created_at: "2026-11-17T10:00:00", read_at: null },
    ]);
    mocked.markRead.mockResolvedValue({ marked_read: 1 });
    mocked.sendMessage.mockResolvedValue({
      id: 2, sender_id: 2, sender_name: "Dhaka Fresh Mart", body: "Great, I will order 10 kg.",
      created_at: "2026-11-17T10:05:00", read_at: null,
    });
    renderWithProviders(<MessagesRoutes />, { route: "/messages/7" });
    await waitFor(() => expect(screen.getByText("Yes, still available.")).toBeInTheDocument());
    // Opening the thread marks the incoming message read.
    await waitFor(() => expect(mocked.markRead).toHaveBeenCalledWith(7));

    fireEvent.change(screen.getByLabelText("Type your message…"), {
      target: { value: "Great, I will order 10 kg." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(mocked.sendMessage).toHaveBeenCalledWith(7, "Great, I will order 10 kg.")
    );
  });

  it("shows a not-found state for an unknown conversation", async () => {
    mocked.get.mockRejectedValue({ response: { status: 404 } });
    mocked.getMessages.mockResolvedValue([]);
    renderWithProviders(<MessagesRoutes />, { route: "/messages/999" });
    await waitFor(() => expect(screen.getByText("Conversation not found")).toBeInTheDocument());
  });

  it("opens a freshly created EMPTY thread even though the list hides it (v7.20)", async () => {
    // Live defect (SQA, 5 Dec): a MessageButton click created the thread
    // and navigated to it, but the thread view resolved the conversation
    // from the inbox list — which hides empty threads — so it showed
    // "Conversation not found" and messaging was entirely unusable.
    const emptyConv = { ...CONV, last_message: null, unread_count: 0 };
    mocked.list.mockResolvedValue([]); // empty thread hidden from the list
    mocked.get.mockResolvedValue(emptyConv);
    mocked.getMessages.mockResolvedValue([]);
    mocked.markRead.mockResolvedValue({ marked_read: 0 });
    renderWithProviders(<MessagesRoutes />, { route: "/messages/7" });
    await waitFor(() => expect(screen.getByText("Rahim Uddin")).toBeInTheDocument());
    expect(screen.queryByText("Conversation not found")).not.toBeInTheDocument();
    // Empty state + composer: the first message can be sent.
    expect(screen.getByText(/No messages yet/)).toBeInTheDocument();
    expect(screen.getByLabelText("Type your message…")).toBeInTheDocument();
    mocked.sendMessage.mockResolvedValue({
      id: 1, sender_id: 2, sender_name: "Dhaka Fresh Mart", body: "Hello, is tomato available?",
      created_at: "2026-11-17T10:05:00", read_at: null,
    });
    fireEvent.change(screen.getByLabelText("Type your message…"), {
      target: { value: "Hello, is tomato available?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(mocked.sendMessage).toHaveBeenCalledWith(7, "Hello, is tomato available?")
    );
  });
});

describe("MessagesPage order-anchored threads (v7.22)", () => {
  // v7.21 defect 2 (threads): a transporter thread about order #9 was
  // titled with another order's product ("বিষয় পেঁয়াজ" on a মরিচ
  // thread) because order-anchored threads carried no subject at all.
  // The thread's subject is now its OWN order's product.
  const ORDER_CONV = {
    id: 6,
    farmer_id: null,
    buyer_id: 2,
    transporter_id: 11,
    order_id: 9,
    order_product_name: "Chili",
    other: { id: 11, name: "Transporter", role: "transporter" as const, district: "Dhaka" },
    listing_id: null,
    listing_name: null,
    offer_id: null,
    unread_count: 0,
    last_message: null,
    created_at: "2026-12-05T10:00:00",
    updated_at: "2026-12-05T10:00:00",
  };

  it("lists an order-anchored thread with its own order's product as the subject", async () => {
    mocked.list.mockResolvedValue([ORDER_CONV]);
    renderWithProviders(<MessagesRoutes />, { route: "/messages" });
    await waitFor(() => expect(screen.getByText("Transporter")).toBeInTheDocument());
    expect(screen.getByText(/Order number #9 · Chili/)).toBeInTheDocument();
    expect(screen.queryByText(/About/)).not.toBeInTheDocument();
  });

  it("shows the same order subject in the thread header", async () => {
    mocked.get.mockResolvedValue(ORDER_CONV);
    mocked.getMessages.mockResolvedValue([]);
    mocked.markRead.mockResolvedValue({ marked_read: 0 });
    renderWithProviders(<MessagesRoutes />, { route: "/messages/6" });
    await waitFor(() => expect(screen.getByText("Transporter")).toBeInTheDocument());
    expect(screen.getByText(/Order number #9 · Chili/)).toBeInTheDocument();
  });
});

describe("MessageButton", () => {
  it("creates-or-finds the conversation and navigates to the thread", async () => {
    mocked.create.mockResolvedValue(CONV);
    renderWithProviders(
      <Routes>
        <Route
          path="/"
          element={<MessageButton otherUserId={1} listingId={3} label="Message farmer" />}
        />
        <Route path="*" element={<LocationProbe />} />
      </Routes>,
      { route: "/" }
    );
    fireEvent.click(screen.getByRole("button", { name: "Message farmer" }));
    await waitFor(() =>
      expect(mocked.create).toHaveBeenCalledWith({ other_user_id: 1, listing_id: 3, offer_id: null, order_id: null })
    );
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/messages/7"));
  });
});

describe("MessagesPage v7.23: Bangla names and errors", () => {
  // The seed gives the transporter the stored name "Transporter" (no
  // person's name) — the Bangla UI must show "পরিবহনকারী", never the
  // Latin role word, in the inbox row and the thread header.
  const TRANSPORTER_CONV = {
    id: 6,
    farmer_id: null,
    buyer_id: 2,
    transporter_id: 11,
    order_id: 9,
    order_product_name: "Onion",
    other: { id: 11, name: "Transporter", role: "transporter" as const, district: "Dhaka" },
    listing_id: null,
    listing_name: null,
    offer_id: null,
    unread_count: 0,
    last_message: null,
    created_at: "2026-12-05T10:00:00",
    updated_at: "2026-12-05T10:00:00",
  };

  it("shows 'পরিবহনকারী' — not 'Transporter' — in the inbox row (Bangla mode)", async () => {
    localStorage.setItem("fm_lang", "bn");
    mocked.list.mockResolvedValue([TRANSPORTER_CONV]);
    renderWithProviders(<MessagesRoutes />, { route: "/messages" });
    // Twice: the display name AND the role label under it.
    await waitFor(() => expect(screen.getAllByText(/পরিবহনকারী/)).toHaveLength(2));
    expect(screen.queryByText("Transporter")).not.toBeInTheDocument();
  });

  it("shows 'পরিবহনকারী' — not 'Transporter' — in the thread header (Bangla mode)", async () => {
    localStorage.setItem("fm_lang", "bn");
    mocked.get.mockResolvedValue(TRANSPORTER_CONV);
    mocked.getMessages.mockResolvedValue([]);
    mocked.markRead.mockResolvedValue({ marked_read: 0 });
    renderWithProviders(<MessagesRoutes />, { route: "/messages/6" });
    // Twice: the display name AND the role label under it.
    await waitFor(() => expect(screen.getAllByText(/পরিবহনকারী/)).toHaveLength(2));
    expect(screen.queryByText("Transporter")).not.toBeInTheDocument();
  });

  it("shows the Bangla error, not raw English, for a non-participant 403 (Bangla mode)", async () => {
    localStorage.setItem("fm_lang", "bn");
    const forbidden = { response: { status: 403, data: { detail: "Not a participant in this conversation" } } };
    mocked.list.mockResolvedValue([]);
    mocked.get.mockRejectedValue(forbidden);
    mocked.getMessages.mockRejectedValue(forbidden);
    renderWithProviders(<MessagesRoutes />, { route: "/messages/7" });
    await waitFor(() => expect(screen.getByText("আপনি এই কথোপকথনের অংশ নন")).toBeInTheDocument());
    expect(screen.queryByText("Not a participant in this conversation")).not.toBeInTheDocument();
  });
});

describe("MessagesPage v7.41: delete own message", () => {
  it("confirms, deletes, and shows the placeholder", async () => {
    mocked.get.mockResolvedValue(CONV);
    const mine = { id: 5, sender_id: 2, sender_name: "Dhaka Fresh Mart", body: "wrong price sorry", created_at: "2026-11-17T10:00:00", read_at: null };
    mocked.getMessages
      .mockResolvedValueOnce([mine])
      .mockResolvedValue([{ ...mine, body: "", deleted: true }]);
    mocked.markRead.mockResolvedValue({ marked_read: 0 });
    mocked.deleteMessage.mockResolvedValue({ ...mine, body: "", deleted: true });
    renderWithProviders(<MessagesRoutes />, { route: "/messages/7" });
    await waitFor(() => expect(screen.getByText("wrong price sorry")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Delete message" }));
    expect(screen.getByText("Delete this message?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocked.deleteMessage).toHaveBeenCalledWith(7, 5));
    await waitFor(() => expect(screen.getByText("This message was deleted")).toBeInTheDocument());
    expect(screen.queryByText("wrong price sorry")).not.toBeInTheDocument();
  });
});
