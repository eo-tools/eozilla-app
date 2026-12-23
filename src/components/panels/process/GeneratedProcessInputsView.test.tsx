import { MantineProvider } from "@mantine/core";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProcessInputs } from "@/service";
import { getFieldFromProcessDescriptionInputs } from "@/utils/field";
import GeneratedProcessInputsView from "./GeneratedProcessInputsView";

// Run with vite.config.ts for browser interactions.
describe.skipIf(typeof document === "undefined")("process input tabs", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  async function selectTab(title: string) {
    const tab = [
      ...container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ].find((button) => button.textContent === title)!;
    await act(async () => tab.click());
    expect(tab.getAttribute("aria-selected")).toBe("true");
  }

  it("switches between string formats with identical defaults and keeps each draft", async () => {
    const field = getFieldFromProcessDescriptionInputs({
      id: "same-type",
      version: "1.0.0",
      outputs: {},
      inputs: {
        value: {
          schema: {
            oneOf: [
              {
                title: "Text",
                type: "string",
                "x-ui-placeholder": "Enter text",
              },
              {
                title: "Date",
                type: "string",
                format: "date",
                "x-ui-placeholder": "Choose date",
              },
              {
                title: "Date-time",
                type: "string",
                format: "date-time",
                "x-ui-placeholder": "Choose date-time",
              },
            ],
          },
        },
      },
    });
    const onSetInput = vi.fn();

    function ProcessForm() {
      const [inputs, setInputs] = useState<ProcessInputs>({ value: "" });
      return (
        <GeneratedProcessInputsView
          processInputs={inputs}
          inputsField={field}
          showInlineErrors={true}
          setProcessInput={(name, value) => {
            onSetInput(name, value);
            setInputs({ ...inputs, [name]: value });
          }}
        />
      );
    }

    await act(async () =>
      root.render(
        <MantineProvider env="test">
          <ProcessForm />
        </MantineProvider>,
      ),
    );

    await selectTab("Date");
    expect(container.querySelector("[role=tabpanel]")?.textContent).toContain(
      "Choose date",
    );
    await selectTab("Date-time");
    expect(container.querySelector("[role=tabpanel]")?.textContent).toContain(
      "Choose date-time",
    );
    expect(onSetInput).not.toHaveBeenCalled();

    await selectTab("Text");
    const input = container.querySelector<HTMLInputElement>(
      'input[placeholder="Enter text"]',
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, "text draft");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onSetInput).toHaveBeenLastCalledWith("value", "text draft");

    await selectTab("Date");
    expect(onSetInput).toHaveBeenLastCalledWith("value", "");
    await selectTab("Text");
    expect(
      container.querySelector<HTMLInputElement>(
        'input[placeholder="Enter text"]',
      )?.value,
    ).toBe("text draft");
    expect(onSetInput).toHaveBeenLastCalledWith("value", "text draft");
  });

  it("keeps the selected anyOf tab when its value comes back as a new object", async () => {
    const field = getFieldFromProcessDescriptionInputs({
      id: "object-options",
      version: "1.0.0",
      outputs: {},
      inputs: {
        value: {
          schema: {
            anyOf: [
              { title: "First", type: "object", default: { name: "first" } },
              { title: "Second", type: "object", default: { name: "second" } },
              { title: "Switch", type: "boolean" },
            ],
          },
        },
      },
    });
    const setProcessInput = vi.fn();
    async function render(inputs: ProcessInputs) {
      await act(async () =>
        root.render(
          <MantineProvider env="test">
            <GeneratedProcessInputsView
              processInputs={inputs}
              showInlineErrors={true}
              inputsField={field}
              setProcessInput={setProcessInput}
            />
          </MantineProvider>,
        ),
      );
    }

    await render({ value: { name: "saved first" } });
    await selectTab("Second");
    expect(setProcessInput).toHaveBeenLastCalledWith("value", {
      name: "second",
    });

    await render({ value: { name: "second" } });
    expect(container.querySelector('[aria-selected="true"]')?.textContent).toBe(
      "Second",
    );

    await render({ value: true });
    expect(container.querySelector('[aria-selected="true"]')?.textContent).toBe(
      "Switch",
    );
    await selectTab("First");
    expect(setProcessInput).toHaveBeenLastCalledWith("value", {
      name: "saved first",
    });
  });
});
