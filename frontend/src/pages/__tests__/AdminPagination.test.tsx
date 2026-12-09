import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { AdminUsersPage } from "../AdminUsers";
import { AdminCategoriesPage } from "../AdminCategories";
import { AdminAuditLogsPage } from "../AdminData";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    adminApi: { ...actual.adminApi, users: vi.fn(), verifyUser: vi.fn(), auditLogs: vi.fn() },
    categoriesApi: { list: vi.fn(), create: vi.fn(), rename: vi.fn(), remove: vi.fn() },
  };
});

import { adminApi, categoriesApi } from "../../services/api";

/** v7.33 (Maruf, 8 Dec): "Admin er Users, Category and Audit log e
 *  pagination kore daw" — all three admin lists paginate 10/page with
 *  a visible range/total + Prev / page x-y / Next bar in Bangla
 *  digits. */

const makeUsers = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `User ${i + 1}`,
    email: `u${i + 1}@x.t`,
    role: "buyer",
    district: "Dhaka",
    is_verified: false,
    created_at: "2026-12-01T10:00:00",
  }));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "bn");
  vi.clearAllMocks();
});

describe("Admin Users pagination (v7.33)", () => {
  it("requests 10/page, shows range + page x/y in Bangla digits, Next/Prev move pages", async () => {
    const all = makeUsers(25);
    (adminApi.users as Mock).mockImplementation(
      ({ page = 1, page_size = 10 }: { page?: number; page_size?: number }) =>
        Promise.resolve({
          items: all.slice((page - 1) * page_size, page * page_size),
          total: all.length,
          page,
          page_size,
        })
    );
    renderWithProviders(<AdminUsersPage />);
    expect(await screen.findByText("User 1")).toBeInTheDocument();
    expect(screen.getByText("User 10")).toBeInTheDocument();
    expect(screen.queryByText("User 11")).not.toBeInTheDocument();
    expect(adminApi.users).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, page_size: 10 })
    );
    expect(screen.getByText(/দেখানো হচ্ছে ১–১০, মোট ২৫টি/)).toBeInTheDocument();
    expect(screen.getByText(/পৃষ্ঠা ১ \/ ৩/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "আগের" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "পরের" }));
    expect(await screen.findByText("User 11")).toBeInTheDocument();
    expect(screen.queryByText("User 1")).not.toBeInTheDocument();
    expect(screen.getByText(/পৃষ্ঠা ২ \/ ৩/)).toBeInTheDocument();

    // Searching resets to page 1.
    fireEvent.change(screen.getByPlaceholderText("নাম বা ইমেইল দিয়ে খুঁজুন…"), {
      target: { value: "User 2" },
    });
    await waitFor(() =>
      expect(adminApi.users).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "User 2", page: 1, page_size: 10 })
      )
    );
  });
});

describe("Admin Categories pagination (v7.33)", () => {
  const cats = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: i + 1,
      name: i < 4 ? ["সবজি", "ফল", "শস্য", "অন্যান্য"][i] : `ক্যাটাগরি ${i + 1}`,
      product_count: 0,
    }));

  it("shows 10 per page and Next reveals the rest", async () => {
    (categoriesApi.list as Mock).mockResolvedValue(cats(14));
    renderWithProviders(<AdminCategoriesPage />);
    expect(await screen.findByText("সবজি")).toBeInTheDocument();
    expect(screen.getByText("ক্যাটাগরি 10")).toBeInTheDocument();
    expect(screen.queryByText("ক্যাটাগরি 11")).not.toBeInTheDocument();
    expect(screen.getByText(/দেখানো হচ্ছে ১–১০, মোট ১৪টি/)).toBeInTheDocument();
    expect(screen.getByText(/পৃষ্ঠা ১ \/ ২/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "পরের" }));
    expect(await screen.findByText("ক্যাটাগরি 11")).toBeInTheDocument();
    expect(screen.getByText("ক্যাটাগরি 14")).toBeInTheDocument();
    expect(screen.queryByText("সবজি")).not.toBeInTheDocument();
  });

  it("deleting the last item of the last page clamps back a page", async () => {
    let data = cats(11);
    (categoriesApi.list as Mock).mockImplementation(() => Promise.resolve(data));
    (categoriesApi.remove as Mock).mockImplementation((id: number) => {
      data = data.filter((c) => c.id !== id);
      return Promise.resolve({ message: "ok" });
    });
    renderWithProviders(<AdminCategoriesPage />);
    expect(await screen.findByText("সবজি")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "পরের" }));
    expect(await screen.findByText("ক্যাটাগরি 11")).toBeInTheDocument();
    expect(screen.getByText(/পৃষ্ঠা ২ \/ ২/)).toBeInTheDocument();

    // Delete the only row on page 2 (trash button in that row).
    const row = screen.getByText("ক্যাটাগরি 11").closest("li")!;
    const buttons = row.querySelectorAll("button");
    fireEvent.click(buttons[buttons.length - 1]);
    // The modal's confirm button carries the text; row trash buttons
    // only carry it as a title.
    const confirm = (await screen.findAllByRole("button", { name: "মুছুন" })).find(
      (b) => b.textContent?.includes("মুছুন")
    )!;
    fireEvent.click(confirm);

    // Back on page 1 with rows visible — not stranded on an empty page.
    expect(await screen.findByText("সবজি")).toBeInTheDocument();
    expect(screen.getByText(/পৃষ্ঠা ১ \/ ১/)).toBeInTheDocument();
  });
});

describe("Admin Audit Log pagination (v7.33)", () => {
  it("requests page/page_size from the server and moves pages", async () => {
    const all = Array.from({ length: 23 }, (_, i) => ({
      id: 23 - i,
      action: "login_success",
      actor_name: `Actor ${23 - i}`,
      actor_role: "farmer",
      details: `row ${23 - i}`,
      created_at: "2026-12-05T10:00:00",
    }));
    (adminApi.auditLogs as Mock).mockImplementation(
      ({ page = 1, page_size = 10 }: { page?: number; page_size?: number }) =>
        Promise.resolve({
          items: all.slice((page - 1) * page_size, page * page_size),
          total: all.length,
          page,
          page_size,
        })
    );
    renderWithProviders(<AdminAuditLogsPage />);
    expect(await screen.findByText("Actor 23")).toBeInTheDocument();
    expect(screen.queryByText("Actor 13")).not.toBeInTheDocument();
    expect(adminApi.auditLogs).toHaveBeenCalledWith({ page: 1, page_size: 10 });
    expect(screen.getByText(/দেখানো হচ্ছে ১–১০, মোট ২৩টি/)).toBeInTheDocument();
    expect(screen.getByText(/পৃষ্ঠা ১ \/ ৩/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "পরের" }));
    expect(await screen.findByText("Actor 13")).toBeInTheDocument();
    expect(adminApi.auditLogs).toHaveBeenLastCalledWith({ page: 2, page_size: 10 });
    expect(screen.getByText(/দেখানো হচ্ছে ১১–২০, মোট ২৩টি/)).toBeInTheDocument();
  });
});
