import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { AssistantPage, mergeAssistantMessages } from "../Assistant";
import { AssistantFloat } from "../../components/assistant/AssistantFloat";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    assistantApi: {
      chat: vi.fn(),
      chatImage: vi.fn(),
      test: vi.fn(),
      conversations: vi.fn(),
      conversation: vi.fn(),
    },
    advisorApi: { advice: vi.fn(), languages: vi.fn() },
    authApi: { login: vi.fn(), register: vi.fn(), logout: vi.fn(), me: vi.fn() },
    streamAssistantChat: vi.fn(),
  };
});

import { assistantApi, authApi, streamAssistantChat } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";

const CHAT_IMAGE_REPLY = "The leaf shows early blight. Remove affected leaves and spray a copper fungicide.";

function attachImageFile() {
  const file = new File(["fake-image-bytes"], "leaf.jpg", { type: "image/jpeg" });
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
  return file;
}

const BN_REPLY = "পাতায় দাগ দেখা যাচ্ছে। আক্রান্ত পাতা সরিয়ে ফেলুন।";
const BANGLISH_REPLY = "Dhan katar somoy hoye geche, ekhon katte paren.";

interface FakeVoice {
  lang: string;
  name: string;
}

class FakeUtterance {
  text: string;
  lang = "";
  voice: FakeVoice | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

/** Install a fake speechSynthesis whose voice list comes from the given
 *  getter (so a test can change it and fire "voiceschanged"). Returns the
 *  speak/cancel spies and a `fire` helper for synthetic events. */
function installSpeechSynthesis(getVoicesImpl: () => FakeVoice[]) {
  const speak = vi.fn();
  const cancel = vi.fn();
  const listeners = new Map<string, Array<() => void>>();
  const synth = {
    speak,
    cancel,
    getVoices: vi.fn(getVoicesImpl),
    addEventListener: vi.fn((type: string, fn: () => void) => {
      const arr = listeners.get(type) ?? [];
      arr.push(fn);
      listeners.set(type, arr);
    }),
    removeEventListener: vi.fn(),
  };
  (window as unknown as Record<string, unknown>).speechSynthesis = synth;
  (window as unknown as Record<string, unknown>).SpeechSynthesisUtterance = FakeUtterance;
  const fire = (type: string) => listeners.get(type)?.forEach((fn) => fn());
  return { speak, cancel, synth, fire };
}

/** Render the page and send a photo question so one assistant reply with
 *  the given text appears. */
async function sendImageAndWaitForReply(reply: string) {
  vi.mocked(assistantApi.chatImage).mockResolvedValueOnce({
    reply,
    mode: "gemini",
    conversation_id: 7,
    sources: [],
  });
  renderWithProviders(<AssistantPage />, { route: "/assistant" });
  attachImageFile();
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => {
    expect(screen.getByText(reply)).toBeInTheDocument();
  });
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  // jsdom has no scrollIntoView — the page scrolls to the newest message.
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(assistantApi.conversations).mockResolvedValue([]);
  // Never-resolving by default: the local message list stays untouched
  // unless a test opts into the refetch-merge behaviour.
  vi.mocked(assistantApi.conversation).mockImplementation(() => new Promise(() => {}));
  // jsdom has no createObjectURL — stub it so photo previews work in tests.
  URL.createObjectURL = vi.fn(() => "blob:fake-preview");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.clearAllMocks();
  delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  delete (window as unknown as Record<string, unknown>).speechSynthesis;
  delete (window as unknown as Record<string, unknown>).SpeechSynthesisUtterance;
});

describe("AssistantPage image upload", () => {
  it("renders the attach-photo button next to the chat input", () => {
    renderWithProviders(<AssistantPage />, { route: "/assistant" });
    expect(screen.getByRole("button", { name: "Attach a photo" })).toBeInTheDocument();
    expect(screen.getByLabelText("Type your question…")).toBeInTheDocument();
  });

  it("shows a thumbnail preview with a remove button after picking an image", () => {
    renderWithProviders(<AssistantPage />, { route: "/assistant" });
    attachImageFile();

    const preview = document.querySelector('img[src="blob:fake-preview"]');
    expect(preview).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove photo" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    expect(document.querySelector('img[src="blob:fake-preview"]')).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fake-preview");
  });

  it("sends the photo via chatImage and shows the photo + reply, adopting the returned conversation id", async () => {
    vi.mocked(assistantApi.chatImage).mockResolvedValueOnce({
      reply: CHAT_IMAGE_REPLY,
      mode: "gemini",
      conversation_id: 7,
      sources: [],
    });
    // The conversation refetch after adopting the id returns the same
    // thread — the photo thumbnail must survive the merge.
    vi.mocked(assistantApi.conversation).mockResolvedValueOnce({
      id: "7",
      messages: [
        { role: "user", content: "What disease is this?" },
        { role: "assistant", content: CHAT_IMAGE_REPLY },
      ],
    });
    renderWithProviders(<AssistantPage />, { route: "/assistant" });

    attachImageFile();
    fireEvent.change(screen.getByLabelText("Type your question…"), {
      target: { value: "What disease is this?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(assistantApi.chatImage).toHaveBeenCalledTimes(1);
    });
    const call = vi.mocked(assistantApi.chatImage).mock.calls[0][0];
    expect(call.image).toBeInstanceOf(File);
    expect(call.image.name).toBe("leaf.jpg");
    expect(call.message).toBe("What disease is this?");
    expect(call.language).toBe("en");
    expect(call.conversation_id).toBeUndefined();

    await waitFor(() => {
      expect(screen.getByText(CHAT_IMAGE_REPLY)).toBeInTheDocument();
    });
    // Photo still shown in the user bubble after the conversation refetch.
    await waitFor(() => {
      expect(assistantApi.conversation).toHaveBeenCalledWith("7");
    });
    expect(document.querySelector('img[src="blob:fake-preview"]')).toBeInTheDocument();
    // Input + preview cleared on success.
    expect(screen.getByLabelText("Type your question…")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Remove photo" })).not.toBeInTheDocument();
  });

  it("shows the server error and keeps the input + photo for retry when chatImage fails", async () => {
    vi.mocked(assistantApi.chatImage).mockRejectedValueOnce({
      response: { data: { detail: "No Gemini key configured" }, status: 503 },
      message: "Request failed with status code 503",
    });
    renderWithProviders(<AssistantPage />, { route: "/assistant" });

    attachImageFile();
    fireEvent.change(screen.getByLabelText("Type your question…"), {
      target: { value: "What disease is this?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(screen.getByText(/No Gemini key configured/)).toBeInTheDocument();
    });
    expect(screen.getByText(/Could not get an answer/)).toBeInTheDocument();
    // Retry state preserved.
    expect(screen.getByLabelText("Type your question…")).toHaveValue("What disease is this?");
    expect(document.querySelector('img[src="blob:fake-preview"]')).toBeInTheDocument();
  });
});

describe("AssistantPage voice", () => {
  it("hides the mic button when SpeechRecognition is unsupported", () => {
    renderWithProviders(<AssistantPage />, { route: "/assistant" });
    expect(screen.queryByRole("button", { name: "Speak" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Listening…" })).not.toBeInTheDocument();
  });

  it("shows the mic when supported and puts the transcript into the input", async () => {
    const instances: Array<{
      lang: string;
      onresult: ((e: { results: Array<Array<{ transcript: string }>> }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    }> = [];
    class FakeRecognition {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult: ((e: { results: Array<Array<{ transcript: string }>> }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        instances.push(this);
      }
    }
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;

    renderWithProviders(<AssistantPage />, { route: "/assistant" });
    const mic = screen.getByRole("button", { name: "Speak" });
    fireEvent.click(mic);

    expect(instances).toHaveLength(1);
    expect(instances[0].lang).toBe("en-US");
    expect(screen.getByRole("button", { name: "Listening…" })).toBeInTheDocument();

    act(() => {
      instances[0].onresult?.({ results: [[{ transcript: "tomato price" }]] });
    });
    expect(screen.getByLabelText("Type your question…")).toHaveValue("tomato price");

    act(() => {
      instances[0].onend?.();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Speak" })).toBeInTheDocument();
    });
  });

  it("hides speaker buttons when speechSynthesis is unavailable", async () => {
    vi.mocked(assistantApi.chatImage).mockResolvedValueOnce({
      reply: CHAT_IMAGE_REPLY,
      mode: "gemini",
      conversation_id: 7,
      sources: [],
    });
    renderWithProviders(<AssistantPage />, { route: "/assistant" });
    attachImageFile();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(screen.getByText(CHAT_IMAGE_REPLY)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Read aloud" })).not.toBeInTheDocument();
  });

  it("reads an assistant reply aloud and stops on a second click when supported", async () => {
    const enVoice = { lang: "en-US", name: "English US" };
    const { speak, cancel } = installSpeechSynthesis(() => [enVoice]);

    await sendImageAndWaitForReply(CHAT_IMAGE_REPLY);

    const readButton = screen.getByRole("button", { name: "Read aloud" });
    fireEvent.click(readButton);

    expect(speak).toHaveBeenCalledTimes(1);
    const utterance = speak.mock.calls[0][0] as FakeUtterance;
    expect(utterance.text).toBe(CHAT_IMAGE_REPLY);
    expect(utterance.voice).toBe(enVoice);
    expect(utterance.lang).toBe("en-US");
    expect(screen.getByRole("button", { name: "Stop reading" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Stop reading" }));
    expect(cancel).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Read aloud" })).toBeInTheDocument();
  });

  it("uses the Bangla voice for a Bangla reply", async () => {
    const bnVoice = { lang: "bn-BD", name: "Bangla" };
    const enVoice = { lang: "en-US", name: "English US" };
    const { speak } = installSpeechSynthesis(() => [enVoice, bnVoice]);

    await sendImageAndWaitForReply(BN_REPLY);

    fireEvent.click(screen.getByRole("button", { name: "Read aloud" }));
    expect(speak).toHaveBeenCalledTimes(1);
    const utterance = speak.mock.calls[0][0] as FakeUtterance;
    expect(utterance.text).toBe(BN_REPLY);
    expect(utterance.voice).toBe(bnVoice);
    expect(utterance.lang).toBe("bn-BD");
  });

  it("hides the speaker button for a Bangla reply when no Bangla voice exists", async () => {
    installSpeechSynthesis(() => [{ lang: "en-US", name: "English US" }]);
    await sendImageAndWaitForReply(BN_REPLY);
    expect(screen.queryByRole("button", { name: "Read aloud" })).not.toBeInTheDocument();
  });

  it("hides the speaker button for an English reply when no English voice exists", async () => {
    installSpeechSynthesis(() => [{ lang: "bn-BD", name: "Bangla" }]);
    await sendImageAndWaitForReply(CHAT_IMAGE_REPLY);
    expect(screen.queryByRole("button", { name: "Read aloud" })).not.toBeInTheDocument();
  });

  it("uses the English voice for a Banglish reply even when the chat language is Bangla", async () => {
    const bnVoice = { lang: "bn-BD", name: "Bangla" };
    const enVoice = { lang: "en-US", name: "English US" };
    const { speak } = installSpeechSynthesis(() => [bnVoice, enVoice]);

    vi.mocked(assistantApi.chatImage).mockResolvedValueOnce({
      reply: BANGLISH_REPLY,
      mode: "gemini",
      conversation_id: 7,
      sources: [],
    });
    renderWithProviders(<AssistantPage />, { route: "/assistant" });
    // Switch the chat language to Bangla via the header select (UI stays
    // English, chatLang becomes "bn") — the Latin-script reply must still
    // get the English voice.
    fireEvent.change(screen.getByLabelText("Change language"), { target: { value: "bn" } });
    attachImageFile();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(screen.getByText(BANGLISH_REPLY)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Read aloud" }));
    expect(speak).toHaveBeenCalledTimes(1);
    const utterance = speak.mock.calls[0][0] as FakeUtterance;
    expect(utterance.voice).toBe(enVoice);
    expect(utterance.lang).toBe("en-US");
  });

  it("shows the speaker button once voices arrive via voiceschanged", async () => {
    let currentVoices: FakeVoice[] = [];
    const bnVoice = { lang: "bn-BD", name: "Bangla" };
    const { fire } = installSpeechSynthesis(() => currentVoices);

    await sendImageAndWaitForReply(BN_REPLY);

    // Voices not loaded yet: no button (never a half-read reply).
    expect(screen.queryByRole("button", { name: "Read aloud" })).not.toBeInTheDocument();

    act(() => {
      currentVoices = [bnVoice];
      fire("voiceschanged");
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Read aloud" })).toBeInTheDocument();
    });
  });
});


describe("AssistantPage account isolation + selected language (v7.33)", () => {
  const FARMER = { id: 1, name: "Farmer One", email: "farmer@x.t", role: "farmer" as const };
  const BUYER = { id: 2, name: "Buyer Two", email: "buyer@x.t", role: "buyer" as const };

  function SwitchToBuyer() {
    const { login } = useAuth();
    return (
      <button type="button" onClick={() => void login(BUYER.email, "pw")}>
        switch-account
      </button>
    );
  }

  it("farmer -> buyer switch clears list/messages immediately, buyer sees only own chat", async () => {
    localStorage.setItem("fm_user", JSON.stringify(FARMER));
    localStorage.setItem("fm_assistant_conv_1", "11");
    localStorage.setItem("fm_assistant_conv_2", "22");
    vi.mocked(assistantApi.conversations).mockImplementation(async () => {
      const raw = localStorage.getItem("fm_user");
      const id = raw ? (JSON.parse(raw) as { id: number }).id : null;
      return (id === 1
        ? [{ id: 11, title: "Farmer secret chat" }]
        : [{ id: 22, title: "Buyer own chat" }]) as never;
    });
    vi.mocked(assistantApi.conversation).mockImplementation(async (id: string) =>
      id === "11"
        ? { id: "11", messages: [{ role: "user", content: "farmer private question" }] }
        : { id: "22", messages: [{ role: "user", content: "buyer own question" }] }
    );
    vi.mocked(authApi.login).mockResolvedValue({
      access_token: "buyer-access",
      refresh_token: "buyer-refresh",
      token_type: "bearer",
      user: BUYER,
    } as never);

    const { queryClient } = renderWithProviders(
      <>
        <AssistantPage />
        <SwitchToBuyer />
      </>,
      { route: "/assistant" }
    );

    await waitFor(() => {
      expect(screen.getByText("Farmer secret chat")).toBeInTheDocument();
      expect(screen.getByText("farmer private question")).toBeInTheDocument();
    });
    // Query cache is account-scoped.
    expect(queryClient.getQueryData(["assistant-conversations", 1])).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "switch-account" }));

    await waitFor(() => {
      expect(screen.queryByText("Farmer secret chat")).not.toBeInTheDocument();
      expect(screen.queryByText("farmer private question")).not.toBeInTheDocument();
      expect(screen.getByText("Buyer own chat")).toBeInTheDocument();
    });
    // v7.34: login starts a fresh active chat; own history is in the
    // list and opens only when clicked.
    expect(screen.queryByText("buyer own question")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Buyer own chat"));
    await waitFor(() => {
      expect(screen.getByText("buyer own question")).toBeInTheDocument();
    });
    expect(queryClient.getQueryData(["assistant-conversations", 2])).toBeTruthy();
  });

  it("sends the selected chat language unchanged (বাংলা + hi)", async () => {
    vi.mocked(streamAssistantChat).mockImplementation(async (_data, onToken) => {
      onToken("হ্যালো।");
      return { conversation_id: "5", sources: [], mode: "openrouter" } as never;
    });
    renderWithProviders(<AssistantPage />, { route: "/assistant" });
    fireEvent.change(screen.getByLabelText("Change language"), { target: { value: "bn" } });
    fireEvent.change(screen.getByLabelText("Type your question…"), { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => {
      expect(streamAssistantChat).toHaveBeenCalled();
    });
    const payload = vi.mocked(streamAssistantChat).mock.calls[0][0];
    expect(payload.language).toBe("bn");
    expect(payload.message).toBe("hi");
    await waitFor(() => {
      expect(screen.getByText("হ্যালো।")).toBeInTheDocument();
    });
  });
});


describe("AssistantPage v7.34 scroll, language-switch retention, logout clear", () => {
  it("merge never shrinks a longer local thread on stale refetch", () => {
    const local = [
      { role: "user" as const, content: "বাংলা প্রশ্ন" },
      { role: "assistant" as const, content: "বাংলা উত্তর" },
      { role: "user" as const, content: "English question" },
      { role: "assistant" as const, content: "English answer" },
    ];
    expect(mergeAssistantMessages(local, local.slice(0, 2))).toHaveLength(4);
    expect(mergeAssistantMessages(local.slice(0, 2), local)).toHaveLength(4);
  });

  async function mixedLanguageThread(first: "bn" | "en") {
    const bnQ = "টমেটোর দাম কত?";
    const bnA = "টমেটোর দাম জানানো হলো।";
    const enQ = "What is the tomato price?";
    const enA = "The tomato price is shown.";
    const firstPair = first === "bn"
      ? [{ role: "user", content: bnQ }, { role: "assistant", content: bnA }]
      : [{ role: "user", content: enQ }, { role: "assistant", content: enA }];
    vi.mocked(assistantApi.conversations).mockResolvedValue([{ id: 5, title: "mixed thread" }] as never);
    // Every refetch returns only the first exchange (stale snapshot).
    vi.mocked(assistantApi.conversation).mockResolvedValue({ id: "5", messages: firstPair } as never);
    vi.mocked(streamAssistantChat).mockImplementation(async (data, onToken) => {
      onToken(data.language === "bn" ? bnA : enA);
      return { conversation_id: "5", sources: [], mode: "openrouter" } as never;
    });
    const rendered = renderWithProviders(<AssistantPage />, { route: "/assistant" });
    const select = screen.getByLabelText("Change language");
    fireEvent.change(select, { target: { value: first } });
    fireEvent.change(screen.getByLabelText("Type your question…"), {
      target: { value: first === "bn" ? bnQ : enQ },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.getByText(first === "bn" ? bnA : enA)).toBeInTheDocument());

    // Switch selector only: prior Q/A must stay, same conversation.
    fireEvent.change(select, { target: { value: first === "bn" ? "en" : "bn" } });
    expect(screen.getByText(first === "bn" ? bnQ : enQ)).toBeInTheDocument();
    expect(screen.getByText(first === "bn" ? bnA : enA)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Type your question…"), {
      target: { value: first === "bn" ? enQ : bnQ },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(streamAssistantChat).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText(first === "bn" ? enA : bnA)).toBeInTheDocument());

    // Stale refetch of the same conversation must not erase either pair.
    await act(async () => {
      await rendered.queryClient.invalidateQueries({ queryKey: ["assistant-conversation"] });
    });
    for (const text of [bnQ, bnA, enQ, enA]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    return rendered;
  }

  it("Bangla -> switch English -> English keeps all 4 messages", async () => {
    await mixedLanguageThread("bn");
  });

  it("English -> switch Bangla -> Bangla keeps all 4 messages", async () => {
    await mixedLanguageThread("en");
  });

  it("streaming tokens scroll only the container and preserve older-message position", async () => {
    let emit: ((tok: string) => void) | null = null;
    let finish: (() => void) | null = null;
    vi.mocked(streamAssistantChat).mockImplementation((_data, onToken) => {
      emit = onToken;
      return new Promise((resolve) => {
        finish = () => resolve({ conversation_id: "9", sources: [], mode: "openrouter" } as never);
      });
    });
    renderWithProviders(<AssistantPage />, { route: "/assistant" });
    const box = screen.getByTestId("assistant-scroll");
    Object.defineProperty(box, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(box, "clientHeight", { configurable: true, value: 300 });
    fireEvent.change(screen.getByLabelText("Type your question…"), { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(emit).not.toBeNull());
    // User scrolls up to read older messages while tokens stream.
    box.scrollTop = 10;
    fireEvent.scroll(box);
    act(() => emit?.("partial reply"));
    await waitFor(() => expect(screen.getByText("partial reply")).toBeInTheDocument());
    expect(box.scrollTop).toBe(10);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    act(() => finish?.());
  });

  it("logout hard-clears chat; same-account relogin starts fresh active chat", async () => {
    const FARMER = { id: 1, name: "Farmer One", email: "farmer@x.t", role: "farmer" as const };
    localStorage.setItem("fm_user", JSON.stringify(FARMER));
    localStorage.setItem("fm_assistant_conv_1", "11");
    vi.mocked(assistantApi.conversations).mockResolvedValue([{ id: 11, title: "old thread" }] as never);
    vi.mocked(assistantApi.conversation).mockResolvedValue({
      id: "11",
      messages: [{ role: "user", content: "pre-logout marker" }],
    } as never);
    vi.mocked(authApi.logout).mockResolvedValue(undefined as never);
    vi.mocked(authApi.login).mockResolvedValue({
      access_token: "a", refresh_token: "r", token_type: "bearer", user: FARMER,
    } as never);
    function AuthButtons() {
      const { login, logout } = useAuth();
      return (
        <>
          <button type="button" onClick={() => void logout()}>do-logout</button>
          <button type="button" onClick={() => void login(FARMER.email, "pw")}>do-login</button>
        </>
      );
    }
    renderWithProviders(<><AssistantPage /><AuthButtons /></>, { route: "/assistant" });
    await waitFor(() => expect(screen.getByText("pre-logout marker")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "do-logout" }));
    await waitFor(() => {
      expect(screen.queryByText("pre-logout marker")).not.toBeInTheDocument();
      expect(screen.queryByText("old thread")).not.toBeInTheDocument();
    });
    expect(localStorage.getItem("fm_assistant_conv_1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "do-login" }));
    await waitFor(() => expect(screen.getByText("old thread")).toBeInTheDocument());
    // History list remains for manual reopen, active chat is fresh.
    expect(screen.queryByText("pre-logout marker")).not.toBeInTheDocument();
    expect(localStorage.getItem("fm_assistant_conv_1")).toBeNull();
  });

  it("float disappears on logout and next account opens clean", async () => {
    const FARMER = { id: 1, name: "Farmer One", email: "farmer@x.t", role: "farmer" as const };
    const BUYER = { id: 2, name: "Buyer Two", email: "buyer@x.t", role: "buyer" as const };
    localStorage.setItem("fm_user", JSON.stringify(FARMER));
    localStorage.setItem("fm_assistant_conv_1", "11");
    vi.mocked(assistantApi.conversations).mockResolvedValue([]);
    vi.mocked(assistantApi.conversation).mockResolvedValue({
      id: "11", messages: [{ role: "user", content: "float marker" }],
    } as never);
    vi.mocked(authApi.logout).mockResolvedValue(undefined as never);
    vi.mocked(authApi.login).mockResolvedValue({
      access_token: "a", refresh_token: "r", token_type: "bearer", user: BUYER,
    } as never);
    function AuthButtons() {
      const { login, logout } = useAuth();
      return (
        <>
          <button type="button" onClick={() => void logout()}>float-logout</button>
          <button type="button" onClick={() => void login(BUYER.email, "pw")}>float-login</button>
        </>
      );
    }
    renderWithProviders(<><AssistantFloat /><AuthButtons /></>, { route: "/" });
    fireEvent.click(screen.getByRole("button", { name: "Ask KrishiBondhu" }));
    await waitFor(() => expect(screen.getByText("float marker")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "float-logout" }));
    await waitFor(() => {
      expect(screen.queryByText("float marker")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Ask KrishiBondhu" })).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "float-login" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Ask KrishiBondhu" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Ask KrishiBondhu" }));
    await waitFor(() => expect(screen.queryByText("float marker")).not.toBeInTheDocument());
  });
});
