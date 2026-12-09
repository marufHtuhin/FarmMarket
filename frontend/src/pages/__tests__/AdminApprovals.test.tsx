import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { AdminApprovalsPage } from "../AdminApprovals";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    adminApi: { moderationProducts: vi.fn(), moderateProduct: vi.fn() },
  };
});

import { adminApi } from "../../services/api";

const PENDING = [
  {
    id: 201,
    name: "আলু",
    farmer_id: 3,
    farmer_name: "কৃষক রহিম",
    farmer_email: "farmer@farmmarket.demo",
    farmer_verified: true,
    quantity: 50,
    unit: "kg",
    price_per_unit: 30,
    district: "Dhaka",
    description: "তাজা আলু",
    image_url: null,
    category_name: "সবজি",
    status: "pending",
    moderation_note: null,
    created_at: "2026-12-08T10:00:00",
  },
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "bn");
  vi.clearAllMocks();
  (adminApi.moderationProducts as Mock).mockResolvedValue({ items: PENDING, total: 1 });
  (adminApi.moderateProduct as Mock).mockImplementation((id: number, data: { status: string; note?: string }) =>
    Promise.resolve({ ...PENDING[0], id, status: data.status, moderation_note: data.note ?? null }),
  );
});

describe("AdminApprovals (v7.31)", () => {
  it("lists pending posts with the farmer name and a Bangla pending badge", async () => {
    renderWithProviders(<AdminApprovalsPage />);
    await waitFor(() => expect(screen.getByText("আলু")).toBeInTheDocument());
    expect(screen.getByText(/কৃষক রহিম/)).toBeInTheDocument();
    expect(screen.getByText("অপেক্ষমাণ")).toBeInTheDocument();
    expect(screen.queryByText("pending")).not.toBeInTheDocument();
    expect(adminApi.moderationProducts).toHaveBeenCalledWith("pending");
  });

  it("approving a pending post calls the moderation API with status available", async () => {
    renderWithProviders(<AdminApprovalsPage />);
    await waitFor(() => expect(screen.getByText("আলু")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /অনুমোদন করুন/ }));
    await waitFor(() =>
      expect(adminApi.moderateProduct).toHaveBeenCalledWith(201, { status: "available", note: undefined }),
    );
  });

  it("rejecting opens a feedback modal, and the reject call carries the written reason", async () => {
    renderWithProviders(<AdminApprovalsPage />);
    await waitFor(() => expect(screen.getByText("আলু")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /প্রত্যাখ্যান/ }));
    const dialog = await waitFor(() => screen.getByRole("dialog"));
    // The confirm button stays disabled until a reason is written.
    const confirm = within(dialog).getByRole("button", { name: /প্রত্যাখ্যান/ });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/কারণ লিখুন/), { target: { value: "ছবিতে দাম ভুল" } });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(adminApi.moderateProduct).toHaveBeenCalledWith(201, { status: "rejected", note: "ছবিতে দাম ভুল" }),
    );
  });

  it("shows the empty queue message when nothing is pending", async () => {
    (adminApi.moderationProducts as Mock).mockResolvedValue({ items: [], total: 0 });
    renderWithProviders(<AdminApprovalsPage />);
    await waitFor(() => expect(screen.getByText("অনুমোদনের অপেক্ষায় কোনো পোস্ট নেই।")).toBeInTheDocument());
  });
});
