import { Tabs } from "@mantine/core";
import { useState } from "react";

import {
  createJsonValueForSchema,
  withCompositionDiscriminatorValue,
  type JsonValue,
} from "@/utils/json";
import { getFieldLabel } from "./fieldUtils";
import { FieldShell } from "./FieldShell";
import type { Field } from "@/utils/field";
import type { FieldRenderContext } from "./types";
import { findActiveOptionIndex } from "./selectiveCompositionUtils";

export function SelectiveCompositionField({
  ctx,
  options,
}: {
  ctx: FieldRenderContext;
  options: Field[];
}) {
  const discriminator = ctx.field.schema.discriminator;
  const [state, setState] = useState(createState);

  if (state.options !== options) {
    setState(createState());
  } else if (!Object.is(state.value, ctx.value)) {
    // Keep the selected tab if the returned value has the same content.
    const isLocalEdit =
      JSON.stringify(state.drafts[state.activeIndex]) ===
      JSON.stringify(ctx.value);
    const activeIndex = isLocalEdit
      ? state.activeIndex
      : findActiveOptionIndex(ctx.value, options, discriminator);
    const drafts = [...state.drafts];
    drafts[activeIndex] =
      ctx.value === undefined
        ? createJsonValueForSchema(options[activeIndex]!.schema)
        : ctx.value;
    setState({ ...state, value: ctx.value, activeIndex, drafts });
  }

  const { activeIndex, drafts } = state;
  function createState() {
    const activeIndex = findActiveOptionIndex(
      ctx.value,
      options,
      discriminator,
    );
    const drafts = options.map((option, index) =>
      index === activeIndex && ctx.value !== undefined
        ? ctx.value
        : createJsonValueForSchema(option.schema),
    );
    return { options, value: ctx.value, activeIndex, drafts };
  }

  function changeOption(nextIndex: number, nextValue: JsonValue) {
    const nextDrafts = [...drafts];
    nextDrafts[nextIndex] = nextValue;
    setState({ ...state, activeIndex: nextIndex, drafts: nextDrafts });
    ctx.onChange(nextValue);
  }

  return (
    <FieldShell field={ctx.field} hideLabel={ctx.hideLabel}>
      <Tabs
        value={String(activeIndex)}
        onChange={(value) => {
          const nextIndex = Number(value);
          const nextOption = options[nextIndex];
          if (ctx.disabled || value === null || !nextOption) {
            return;
          }
          const nextValue = withCompositionDiscriminatorValue(
            drafts[nextIndex]!,
            nextOption.schema,
            discriminator,
            nextIndex,
          );
          changeOption(nextIndex, nextValue);
        }}
      >
        <Tabs.List>
          {options.map((option, index) => (
            <Tabs.Tab
              key={option.name}
              value={String(index)}
              disabled={ctx.disabled}
            >
              {getFieldLabel(option)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value={String(activeIndex)}>
          {ctx.generator.renderField(
            state.options[activeIndex]!,
            drafts[activeIndex]!,
            (nextValue) => changeOption(activeIndex, nextValue),
            {
              hideLabel: true,
              hideAdvanced: ctx.hideAdvanced,
              path: [...ctx.path, String(activeIndex)],
              valuePath: ctx.valuePath,
              index: ctx.index,
              disabled: ctx.disabled,
            },
          )}
        </Tabs.Panel>
      </Tabs>
    </FieldShell>
  );
}
