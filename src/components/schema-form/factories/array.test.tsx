import type { ComponentProps, ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { ArrayField } from "../ArrayField";
import { MapField } from "../MapField";
import {
  getFieldFromProcessDescriptionInputs,
  getFieldFromSchema,
} from "@/utils/field";
import type { ArraySchema, JsonSchema } from "@/utils/json";
import { DefaultSchemaFormGenerator } from "../generator";
import { arrayFieldFactory } from "./array";
import { createDefaultFieldFactoryRegistry } from "./defaultRegistry";
import type { FieldRenderContext } from "../types";

type ArrayFieldElement = ReactElement<ComponentProps<typeof ArrayField>>;
type MapFieldElement = ReactElement<ComponentProps<typeof MapField>>;

const bboxSchema = {
  type: "array",
  items: { type: "number" },
  minItems: 4,
  maxItems: 4,
} satisfies ArraySchema;
const bboxHints = [
  { "x-ui-widget": "map" },
  { format: "bbox" },
  { "x-ui-map": {} },
  { format: "bbox", "x-ui-widget": "editor", "x-ui-map": {} },
];

describe("arrayFieldFactory", () => {
  it("scores non-nullable array fields", () => {
    const field = getFieldFromSchema("tags", {
      type: "array",
      items: { type: "string" },
    } as JsonSchema);

    expect(arrayFieldFactory.getScore(field)).toBe(10);
  });

  it.each(bboxHints)("scores bbox map arrays with %j", (hint) => {
    const field = getFieldFromSchema("bbox", {
      ...bboxSchema,
      ...hint,
    });

    expect(arrayFieldFactory.getScore(field)).toBe(20);
  });

  it.each(bboxHints)("renders bbox process inputs as maps with %j", (hint) => {
    const inputs = getFieldFromProcessDescriptionInputs({
      id: "show_bbox",
      version: "1.0.0",
      inputs: { bbox: { schema: { ...bboxSchema, ...hint } } },
      outputs: {},
    });
    const generator = new DefaultSchemaFormGenerator(
      createDefaultFieldFactoryRegistry(),
    );
    const element = generator.renderField(
      inputs.properties.bbox,
      [7, 48, 8, 49],
      vi.fn(),
    ) as MapFieldElement;

    expect(element.type).toBe(MapField);
    expect(element.props.valueType).toBe("bbox");
    expect(element.props.value).toEqual([7, 48, 8, 49]);
  });

  it.each([
    { items: { type: "string" } },
    { minItems: 3 },
    { maxItems: 5 },
  ] satisfies Partial<ArraySchema>[])(
    "scores bbox formats with %j as regular arrays",
    (schema) => {
      const field = getFieldFromSchema("bbox", {
        ...bboxSchema,
        format: "bbox",
        ...schema,
      });

      expect(arrayFieldFactory.getScore(field)).toBe(10);
    },
  );

  it("uses an explicit array editor with format bbox", () => {
    const field = getFieldFromSchema("bbox", {
      ...bboxSchema,
      format: "bbox",
      "x-ui-widget": "editor",
    });

    const element = arrayFieldFactory.render(
      createContext({ field, onChange: vi.fn() }),
    ) as ArrayFieldElement;

    expect(arrayFieldFactory.getScore(field)).toBe(10);
    expect(element.type).toBe(ArrayField);
    expect(element.props.mode).toBe("editor");
  });

  it("renders simple primitive arrays as separator-based input fields", () => {
    const field = getFieldFromSchema("tags", {
      type: "array",
      items: { type: "string" },
    } as JsonSchema);

    const element = arrayFieldFactory.render(
      createContext({
        field,
        value: ["one", "two"],
        onChange: vi.fn(),
      }),
    ) as ArrayFieldElement;

    expect(element.type).toBe(ArrayField);
    expect(element.props.mode).toBe("input");
    expect(element.props.separator).toBe(", ");
  });

  it("renders custom separators from schema metadata", () => {
    const field = getFieldFromSchema("tags", {
      type: "array",
      items: { type: "string" },
      "x-ui-separator": "; ",
    } as JsonSchema);

    const element = arrayFieldFactory.render(
      createContext({
        field,
        value: ["one", "two"],
        onChange: vi.fn(),
      }),
    ) as ArrayFieldElement;

    expect(element.props.separator).toBe("; ");
  });

  it("does not score enum arrays without an explicit editor widget", () => {
    const field = getFieldFromSchema("colors", {
      type: "array",
      items: {
        type: "string",
        enum: ["red", "green"],
      },
    } as JsonSchema);

    expect(arrayFieldFactory.getScore(field)).toBe(0);
  });

  it("renders date arrays as separator-based input fields", () => {
    const field = getFieldFromSchema("date_range", {
      type: "array",
      minItems: 2,
      maxItems: 2,
      items: {
        type: "string",
        format: "date",
      },
    } as JsonSchema);

    const element = arrayFieldFactory.render(
      createContext({
        field,
        value: ["2026-01-01", "2026-01-31"],
        onChange: vi.fn(),
      }),
    ) as ArrayFieldElement;

    expect(element.props.mode).toBe("input");
  });

  it("renders date-time arrays as separator-based input fields", () => {
    const field = getFieldFromSchema("datetime_range", {
      type: "array",
      minItems: 2,
      maxItems: 2,
      items: {
        type: "string",
        format: "date-time",
      },
    } as JsonSchema);

    const element = arrayFieldFactory.render(
      createContext({
        field,
        value: ["2026-01-01T10:00:00", "2026-01-01T12:00:00"],
        onChange: vi.fn(),
      }),
    ) as ArrayFieldElement;

    expect(element.props.mode).toBe("input");
  });

  it("does not render date-time item arrays as editors without an explicit editor widget", () => {
    const field = getFieldFromSchema("datetime_array", {
      type: "array",
      items: {
        type: "string",
        format: "date-time",
      },
    } as JsonSchema);

    const element = arrayFieldFactory.render(
      createContext({
        field,
        value: ["2026-01-01T10:00:00"],
        onChange: vi.fn(),
      }),
    ) as ArrayFieldElement;

    expect(element.props.mode).toBe("input");
  });

  it("does not score object arrays without an explicit editor widget", () => {
    const field = getFieldFromSchema("objects", {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
        },
      },
    } as JsonSchema);

    expect(arrayFieldFactory.getScore(field)).toBe(0);
  });

  it("renders arrays with an explicit editor widget as editors", () => {
    const field = getFieldFromSchema("colors", {
      type: "array",
      "x-ui": {
        widget: "editor",
      },
      items: {
        type: "string",
        enum: ["red", "green"],
      },
    } as JsonSchema);

    const element = arrayFieldFactory.render(
      createContext({
        field,
        value: ["red"],
        onChange: vi.fn(),
      }),
    ) as ArrayFieldElement;

    expect(element.props.mode).toBe("editor");
  });
});

function createContext(
  overrides: Partial<FieldRenderContext> &
    Pick<FieldRenderContext, "field" | "onChange">,
): FieldRenderContext {
  return {
    field: overrides.field,
    value: overrides.value,
    onChange: overrides.onChange,
    path: ["test"],
    valuePath: ["test"],
    disabled: false,
    hideLabel: overrides.hideLabel,
    generator: {
      renderField: () => {
        throw new Error("not used");
      },
    },
  };
}
