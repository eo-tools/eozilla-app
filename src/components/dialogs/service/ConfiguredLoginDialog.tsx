import { useEffect, useState, type SubmitEvent } from "react";
import {
  Button,
  Group,
  Modal,
  PasswordInput,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { IconNetwork } from "@tabler/icons-react";

import type { AppServiceConfig } from "@/config/bootstrap";
import { isAuthenticationError, LoginError } from "@/service/errors";
import { closeDialog, signIn } from "@/store/actions";
import { useAppState, useDialogOpened, useLoadService } from "@/store/hooks";
import { getErrorMessage, isPopup } from "@/utils/common";

export function ConfiguredLoginDialog({
  serviceConfig,
  compact = false,
}: {
  serviceConfig: AppServiceConfig;
  compact?: boolean;
}) {
  const opened = useDialogOpened("service");
  const rejection = useAppState((state) => state.dialogData);
  const { service, error, isLoading } = useLoadService();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>();
  const connected = Boolean(service && !error);
  const { authType } = serviceConfig;
  const credentials = authType === "login" || authType === "basic";
  const secret = authType === "token" || authType === "api-key";
  const action = authType === "none" ? "Connect" : "Log in";
  const loginError = submitError ?? error ?? (opened ? rejection : undefined);
  const message =
    loginError instanceof LoginError && isAuthenticationError(loginError)
      ? "Invalid username or password"
      : loginError
        ? getErrorMessage(loginError)
        : undefined;

  useEffect(() => {
    if (opened && connected) closeDialog();
  }, [opened, connected]);

  useEffect(() => {
    if (error) console.error(error);
  }, [error]);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setSubmitError(undefined);
    const inputs = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await signIn("configured", { ...inputs, ...serviceConfig });
    } catch (err) {
      setSubmitError(err);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isPopup()) return "Please return to the main window...";

  return (
    <Modal
      title={
        <Group>
          <IconNetwork size={20} stroke={1} aria-hidden />
          <Text fw={600}>{action}</Text>
        </Group>
      }
      opened={opened && !connected}
      centered
      withCloseButton={!compact}
      closeOnEscape={!compact}
      closeOnClickOutside={!compact}
      onClose={() => {
        setSubmitError(undefined);
        closeDialog();
      }}
    >
      <form onSubmit={handleSubmit}>
        <Stack>
          {credentials && (
            <>
              <TextInput
                label="Username"
                name="username"
                autoComplete="username"
                required
              />
              <PasswordInput
                label="Password"
                name="password"
                autoComplete="current-password"
                required
              />
            </>
          )}
          {secret && (
            <PasswordInput
              label={authType === "token" ? "Access token" : "API key"}
              name={authType === "token" ? "accessToken" : "apiKey"}
              autoComplete="off"
              required
            />
          )}
          {message && (
            <Text c="red" role="alert">
              {message}
            </Text>
          )}
          <Group justify="flex-end">
            <Button type="submit" loading={isSubmitting || isLoading}>
              {action}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
