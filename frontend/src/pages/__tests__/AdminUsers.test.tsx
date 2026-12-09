import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { AdminUsersPage } from "../AdminUsers";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return { ...actual, adminApi: { users: vi.fn(), verifyUser: vi.fn() } };
});

import { adminApi } from "../../services/api";

const USERS = [
  { id: 1, name: "Rahim Uddin", email: "farmer@farmmarket.demo", role: "farmer", district: "Gazipur", is_verified: true, created_at: "2026-11-18T10:00:00" },
  { id: 2, name: "Dhaka Fresh Mart", email: "buyer@farmmarket.demo", role: "buyer", district: "Dhaka", is_verified: true, created_at: "2026-11-18T10:00:00" },
  { id: 3, name: "Transporter", email: "transporter@farmmarket.demo", role: "transporter", district: "Dhaka", is_verified: false, created_at: "2026-11-18T10:00:00" },
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "bn");
  vi.clearAllMocks();
  (adminApi.users as Mock).mockResolvedValue({ items: USERS, total: 3 });
});

describe("Admin Users table (v7.16 SQA D7)", () => {
  it("shows the role header and role values in Bangla, never raw English", async () => {
    renderWithProviders(<AdminUsersPage />);
    await waitFor(() => expect(screen.getByText("Rahim Uddin")).toBeInTheDocument());
    // Scope to the table: the same Bangla role labels also appear in the
    // role-filter dropdown options.
    const table = within(screen.getByRole("table"));
    // Header: "ভূমিকা", not the v7.15 report's "আপনার ভূমিকা বেছে নিন".
    expect(table.getByText("ভূমিকা")).toBeInTheDocument();
    expect(table.queryByText("আপনার ভূমিকা বেছে নিন")).not.toBeInTheDocument();
    // Values: Bangla labels, not raw codes.
    expect(table.getByText("কৃষক")).toBeInTheDocument();
    expect(table.getByText("ক্রেতা")).toBeInTheDocument();
    // v7.24: the transporter row's NAME cell also renders "পরিবহনকারী"
    // now (stored name "Transporter" -> Bangla role label), so the label
    // appears twice in the row — name cell + role cell.
    expect(table.getAllByText("পরিবহনকারী")).toHaveLength(2);
    expect(table.queryByText("Transporter")).not.toBeInTheDocument();
    expect(table.queryByText("farmer")).not.toBeInTheDocument();
    expect(table.queryByText("buyer")).not.toBeInTheDocument();
    expect(table.queryByText("transporter")).not.toBeInTheDocument();
    // Districts in Bangla too (ঢাকা appears in two rows).
    expect(table.getByText("গাজীপুর")).toBeInTheDocument();
    expect(table.getAllByText("ঢাকা")).toHaveLength(2);
    expect(table.queryByText("Gazipur")).not.toBeInTheDocument();
    expect(table.queryByText("Dhaka")).not.toBeInTheDocument();
  });

  it("shows the seller badge only for farmers — buyers/transporters get '—' (v7.23)", async () => {
    // is_verified is the admin-set SELLER badge. The buyer is verified
    // in the fixture data and the transporter is not — but neither is a
    // seller, so the column must not call either of them "যাচাই হয়নি".
    renderWithProviders(<AdminUsersPage />);
    await waitFor(() => expect(screen.getByText("Rahim Uddin")).toBeInTheDocument());
    const table = within(screen.getByRole("table"));
    expect(table.getByText("যাচাইকৃত")).toBeInTheDocument();
    expect(table.queryByText("যাচাই হয়নি")).not.toBeInTheDocument();
    expect(table.getAllByText("—")).toHaveLength(2); // buyer + transporter
    // Only the farmer has a verify toggle.
    expect(table.getAllByRole("button")).toHaveLength(1);
  });

  it("shows 'যাচাই হয়নি' only for an unverified farmer", async () => {
    (adminApi.users as Mock).mockResolvedValue({
      items: [
        ...USERS,
        { id: 4, name: "Karima Begum", email: "karima@farmmarket.demo", role: "farmer", district: "Bogura", is_verified: false, created_at: "2026-11-18T10:00:00" },
      ],
      total: 4,
    });
    renderWithProviders(<AdminUsersPage />);
    await waitFor(() => expect(screen.getByText("Karima Begum")).toBeInTheDocument());
    const table = within(screen.getByRole("table"));
    expect(table.getAllByText("যাচাই হয়নি")).toHaveLength(1);
  });
});
