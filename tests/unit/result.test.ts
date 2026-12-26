import { describe, expect, it } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

describe("Result pattern", () => {
  it("retorna sucesso imutável via ok()", () => {
    const res = ok({ id: "123" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.id).toBe("123");
    }
    expect(Object.isFrozen(res)).toBe(true);
  });

  it("retorna erro tipado e congelado via err() e createAppError()", () => {
    const appErr = createAppError("FORBIDDEN", 403, "errors.generic", { resource: "course" });
    const res = err(appErr);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("FORBIDDEN");
      expect(res.error.httpStatus).toBe(403);
      expect(res.error.details).toEqual({ resource: "course" });
      expect(Object.isFrozen(res.error)).toBe(true);
    }
  });
});
