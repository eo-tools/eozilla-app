import { Badge, Button, Group, Paper, Stack, Text, Title } from "@mantine/core";

import { JsonCode } from "@/components/common/JsonCode";
import styles from "@/components/common/styles";
import type { Service } from "@/service";
import { isObject } from "@/utils/common";

export interface ServiceSignedInViewProps {
  service: Service;
  onContinue: () => void;
  onSignOut?: () => void;
}

export function ServiceSignedInView({
  service,
  onContinue,
  onSignOut,
}: ServiceSignedInViewProps) {
  return (
    <Stack h="100%" w="100%" gap="md">
      <Stack flex={1} gap="md" style={{ overflow: "auto" }}>
        <Paper withBorder radius="md" p="md">
          <Stack gap="xs">
            <Text size="sm" fw={700} tt="uppercase" c="dimmed">
              Server
            </Text>
            <Title order={4}>{service.meta.title || service.providerId}</Title>
            {service.meta.description ? (
              <Text size="sm" c="dimmed">
                {service.meta.description}
              </Text>
            ) : (
              <Text size="sm" c="dimmed">
                No server description available.
              </Text>
            )}

            <Stack gap={4} mt="xs">
              <Text size="sm" fw={600}>
                Capabilities
              </Text>
              {renderCapabilities(service.meta.capabilities)}
            </Stack>
          </Stack>
        </Paper>

        <Text>{`Hello ${service.user.displayName || service.user.email}!`}</Text>
        <Text>
          <Text component="span">
            {"You have been successfully signed into the "}
          </Text>
          <Text component="span" {...styles.text.id3}>
            {service.providerId}
          </Text>
          <Text component="span">{" service."}</Text>
        </Text>
      </Stack>

      <Group justify="flex-end" w="100%">
        {onSignOut ? (
          <Button onClick={onSignOut} variant="default">
            Sign out
          </Button>
        ) : null}
        <Button onClick={onContinue}>Done</Button>
      </Group>
    </Stack>
  );
}

function renderCapabilities(capabilities: unknown) {
  if (Array.isArray(capabilities) && capabilities.length > 0) {
    return (
      <Group gap="xs">
        {capabilities.map((capability) => (
          <Badge key={capabilityLabel(capability)} variant="light">
            {capabilityLabel(capability)}
          </Badge>
        ))}
      </Group>
    );
  }

  if (isObject(capabilities) && Object.keys(capabilities).length > 0) {
    return <JsonCode value={capabilities} />;
  }

  if (typeof capabilities === "string" && capabilities.trim()) {
    return <Text>{capabilities}</Text>;
  }

  return (
    <Text size="sm" c="dimmed">
      No capabilities declared.
    </Text>
  );
}

function capabilityLabel(capability: unknown): string {
  if (typeof capability === "string") {
    return capability;
  }
  if (typeof capability === "number" || typeof capability === "boolean") {
    return String(capability);
  }
  if (isObject(capability)) {
    return JSON.stringify(capability);
  }
  return "unknown";
}
