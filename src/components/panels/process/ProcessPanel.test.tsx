import { MantineProvider } from "@mantine/core";
import "@mantine/core/styles.css";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { RemoteStateProvider } from "remotestate";
import { SWRConfig } from "swr";
import { describe, expect, it, vi } from "vitest";

import { TestingService } from "@/service/services/testing";

// Run with vite.config.ts for browser interactions.
describe.skipIf(typeof document === "undefined")(
  "ProcessPanel validation",
  () => {
    it("validates fields as they are edited and shows all errors on Run", async () => {
      const [
        { page },
        { createFallbackAppRemoteStateClient },
        { initAppStore, setAppState },
        { default: ProcessPanel },
      ] = await Promise.all([
        import("vitest/browser"),
        import("@/store/remotestate"),
        import("@/store/store"),
        import("./ProcessPanel"),
      ]);
      const service = new TestingService();
      vi.spyOn(service, "getProcess").mockImplementation(async (id) => ({
        id,
        title: id,
        version: "1.0.0",
        inputs: {
          message: {
            title: "Message",
            minOccurs: 1,
            schema: { type: "string", minLength: 3 },
          },
          subject: {
            title: "Subject",
            minOccurs: 1,
            schema: { type: "string", minLength: 5, maxLength: 8 },
          },
          count: {
            title: "Count",
            schema: { type: "integer", minimum: 1, default: 2 },
          },
          tags: {
            schema: {
              type: "array",
              "x-ui-widget": "editor",
              items: { type: "string", minLength: 2 },
            },
          },
        },
        outputs: {},
      }));
      const executeProcess = vi.spyOn(service, "executeProcess");
      initAppStore(() => {});
      setAppState({ service, processId: "first-process" });

      const container = document.createElement("div");
      document.body.append(container);
      const root = createRoot(container);
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

      try {
        await act(async () =>
          root.render(
            <SWRConfig value={{ provider: () => new Map() }}>
              <RemoteStateProvider
                fallback={createFallbackAppRemoteStateClient}
              >
                <MantineProvider env="test">
                  <ProcessPanel />
                </MantineProvider>
              </RemoteStateProvider>
            </SWRConfig>,
          ),
        );

        const input = page.getByRole("textbox", { name: "Message" });
        const subject = page.getByRole("textbox", { name: "Subject" });
        const run = page.getByRole("button", { name: "Execute process" });
        const error = page.getByText("Must be at least 3 characters.", {
          exact: true,
        });
        const subjectError = page.getByText("Must be at least 5 characters.");

        await expect.element(input).toHaveValue("");
        await act(async () => input.click());
        await expect.element(error).not.toBeInTheDocument();
        await expect.element(subjectError).not.toBeInTheDocument();
        await act(async () => input.fill("a"));
        await expect.element(error).toBeVisible();
        await expect.element(subjectError).not.toBeInTheDocument();
        await act(async () => input.fill("abc"));
        await expect.element(error).not.toBeInTheDocument();
        await act(async () => input.fill(""));
        await expect.element(error).toBeVisible();
        await expect.element(subjectError).not.toBeInTheDocument();

        const count = page.getByLabelText("Count");
        const countError = page.getByText("Count must be at least 1");
        await act(async () => count.fill("0"));
        await expect.element(countError).toBeVisible();
        await expect.element(subjectError).not.toBeInTheDocument();
        await act(async () => count.fill("1"));
        await expect.element(countError).not.toBeInTheDocument();

        const click = (name: string) =>
          act(async () => page.getByRole("button", { name }).click());
        const tags = page.getByRole("textbox", { name: "", exact: true });
        await click("Add item");
        await click("Add item");
        await act(async () => tags.nth(0).fill("a"));
        await click("Move item 1 down");
        await expect.element(tags.nth(0)).not.toHaveAttribute("aria-invalid");
        await expect
          .element(tags.nth(1))
          .toHaveAttribute("aria-invalid", "true");
        await click("Remove item 2");
        await expect.element(tags.nth(0)).not.toHaveAttribute("aria-invalid");

        await act(async () => run.click());
        await expect.element(error).toBeVisible();
        await expect.element(subjectError).toBeVisible();
        await expect
          .element(tags.nth(0))
          .toHaveAttribute("aria-invalid", "true");
        expect(executeProcess).not.toHaveBeenCalled();

        await act(async () => input.fill("abc"));
        await expect.element(error).not.toBeInTheDocument();
        await expect.element(subjectError).toBeVisible();
        const tooLong = page.getByText("Must be at most 8 characters.");
        await act(async () => subject.fill("Hello world"));
        await expect.element(tooLong).toBeVisible();
        await act(async () => subject.fill("Hello"));
        await expect.element(tooLong).not.toBeInTheDocument();
        await expect.element(subjectError).not.toBeInTheDocument();
        await act(async () => input.fill(""));
        await expect.element(error).toBeVisible();

        const processOptions = page.getByRole("button", {
          name: "Process options",
        });
        await act(async () => {
          await processOptions.hover();
          // Let the menu's hover delay elapse before interacting with it.
          await new Promise((resolve) => setTimeout(resolve, 120));
        });
        await act(async () =>
          page.getByRole("menuitem", { name: "Reset to defaults" }).click(),
        );
        await expect.element(error).not.toBeInTheDocument();
        await expect.element(subjectError).not.toBeInTheDocument();
        await act(async () => subject.fill("Hi"));
        await expect.element(subjectError).toBeVisible();
        await expect.element(error).not.toBeInTheDocument();
        await act(async () => run.click());
        await expect.element(error).toBeVisible();
        await expect.element(subjectError).toBeVisible();

        await act(async () => setAppState({ processId: "second-process" }));
        await expect.element(input).toHaveValue("");
        await expect.element(error).not.toBeInTheDocument();
        await act(async () => setAppState({ processId: "first-process" }));
        await expect.element(input).toHaveValue("");
        await expect.element(error).not.toBeInTheDocument();
      } finally {
        await act(async () => root.unmount());
        container.remove();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
      }
    });
  },
);
