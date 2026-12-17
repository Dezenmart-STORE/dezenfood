import { describe, expect, it } from "vitest";
import { getErrorMessage } from "../../utils/errors";

const apiError = (message: string) => ({ status: 422, data: { status: "fail", message } });

describe("getErrorMessage for API validation errors", () => {
  it("asks for a delivery service when the quote is missing", () => {
    expect(getErrorMessage(apiError('Validation failed: "body.quoteId" is not allowed to be empty'))).toBe(
      "Please choose a delivery service to continue.",
    );
  });

  it("asks for an address when the delivery address is invalid", () => {
    expect(getErrorMessage(apiError('Validation failed: "body.deliveryAddress.phone" is required'))).toBe(
      "Please add or select a delivery address to continue.",
    );
  });

  it("never shows a raw field path", () => {
    const msg = getErrorMessage(apiError('Validation failed: "body.items[0].quantity" must be a number'));
    expect(msg).toBe("Some details are missing or invalid. Check the form and try again.");
    expect(msg).not.toMatch(/body\./);
  });

  it("keeps ordinary backend messages", () => {
    expect(getErrorMessage(apiError("This vendor is closed right now."))).toContain("vendor is closed");
  });
});
