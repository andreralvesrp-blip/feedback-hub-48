import { describe, expect, it } from "vitest";
import { formatWhatsAppUrl } from "@/lib/utils";

describe("formatWhatsAppUrl", () => {
  it("adds Brazilian country code 55 to 11-digit mobile numbers", () => {
    expect(formatWhatsAppUrl("(11) 9 8765-4321")).toBe("https://wa.me/5511987654321");
    expect(formatWhatsAppUrl("11987654321")).toBe("https://wa.me/5511987654321");
  });

  it("does not duplicate country code 55 when already present", () => {
    expect(formatWhatsAppUrl("5511987654321")).toBe("https://wa.me/5511987654321");
  });
});