import { describe, expect, it } from "vitest";
import { newBn, newEn } from "../i18n/dictionary";
import { displayUserName, roleLabel } from "./roles";

const tBn = ((key: string) => (newBn as Record<string, string>)[key] ?? key) as (key: string) => string;
const tEn = ((key: string) => (newEn as Record<string, string>)[key] ?? key) as (key: string) => string;

describe("roleLabel (v7.16 SQA D7/N6)", () => {
  it("maps role codes to Bangla labels in Bangla mode", () => {
    expect(roleLabel(tBn, "farmer")).toBe("কৃষক");
    expect(roleLabel(tBn, "buyer")).toBe("ক্রেতা");
    expect(roleLabel(tBn, "transporter")).toBe("পরিবহনকারী");
    expect(roleLabel(tBn, "admin")).toBe("অ্যাডমিন");
  });

  it("maps role codes to capitalized English labels in English mode", () => {
    expect(roleLabel(tEn, "farmer")).toBe("Farmer");
    expect(roleLabel(tEn, "buyer")).toBe("Buyer");
    expect(roleLabel(tEn, "transporter")).toBe("Transporter");
    expect(roleLabel(tEn, "admin")).toBe("Admin");
  });

  it("passes unknown codes through unchanged, never inventing a label", () => {
    expect(roleLabel(tBn, "superuser")).toBe("superuser");
    expect(roleLabel(tBn, null)).toBe("");
    expect(roleLabel(tBn, undefined)).toBe("");
  });
});

describe("displayUserName (v7.23)", () => {
  it("renders the Bangla role label when the stored name IS the role word", () => {
    expect(displayUserName("Transporter", "transporter", tBn)).toBe("পরিবহনকারী");
    expect(displayUserName("Admin", "admin", tBn)).toBe("অ্যাডমিন");
    expect(displayUserName("Farmer", "farmer", tBn)).toBe("কৃষক");
    // English mode keeps the English role word.
    expect(displayUserName("Transporter", "transporter", tEn)).toBe("Transporter");
  });

  it("passes real names through untouched", () => {
    expect(displayUserName("Rahim Uddin", "farmer", tBn)).toBe("Rahim Uddin");
    expect(displayUserName("Dhaka Fresh Mart", "buyer", tBn)).toBe("Dhaka Fresh Mart");
  });

  it("is case-insensitive and trims whitespace", () => {
    expect(displayUserName(" transporter ", "transporter", tBn)).toBe("পরিবহনকারী");
  });

  it("returns empty for a missing name", () => {
    expect(displayUserName(null, "transporter", tBn)).toBe("");
    expect(displayUserName(undefined, "transporter", tBn)).toBe("");
  });

  it("localizes a bare role-word name even when no role is passed (v7.24)", () => {
    // Audit-log actors and other bare-name surfaces carry no role —
    // a stored name that IS a role word must still not leak Latin.
    expect(displayUserName("Transporter", null, tBn)).toBe("পরিবহনকারী");
    expect(displayUserName("Admin", undefined, tBn)).toBe("অ্যাডমিন");
    expect(displayUserName("Transporter", null, tEn)).toBe("Transporter");
    // Real names without a role still pass through untouched.
    expect(displayUserName("Rahim Uddin", null, tBn)).toBe("Rahim Uddin");
  });
});
