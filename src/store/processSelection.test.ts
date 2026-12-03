import { beforeEach, describe, expect, it, vi } from "vitest";

import { activateProcess, updateProcessSelection } from "./actions";
import { getAppState, initAppStore } from "./store";

vi.mock("@/state/storage", () => ({
  storage: {
    getActiveServiceProviderSelection: () => null,
    hasServiceProviderSelection: () => false,
  },
}));

const alpha = { id: "alpha", version: "1.0.0" };
const bravo = { id: "bravo", version: "1.0.0" };
const charlie = { id: "charlie", version: "1.0.0" };

describe("process selection on list refresh", () => {
  beforeEach(() => {
    initAppStore(() => {});
    updateProcessSelection([alpha, bravo, charlie]);
  });

  it("keeps the selected process when the list is reordered", () => {
    expect(getAppState().processId).toBe(alpha.id);
    activateProcess(bravo.id);

    updateProcessSelection([charlie, alpha, bravo]);

    expect(getAppState().processId).toBe(bravo.id);
  });

  it("selects the first remaining process when the selection disappears", () => {
    updateProcessSelection([charlie, bravo]);

    expect(getAppState().processId).toBe(charlie.id);
  });

  it("clears the selection when the refreshed list is empty", () => {
    updateProcessSelection([]);

    expect(getAppState().processId).toBeUndefined();
  });
});
